import { FieldValue } from 'firebase-admin/firestore';
import {
  allocateOfficialInvoiceNumbers,
  getFirestore,
} from '../firebaseAdmin.js';
import {
  CURRENT_INVOICE_LAYOUT,
  prepareInvoiceOrders,
  validateInvoiceGroup,
  type InvoiceBatch,
} from '../../src/lib/invoiceBatch.js';
import { planInvoicePages } from '../../src/services/invoiceBatchPdf.js';
import { hasIndividualInvoice } from '../../src/lib/billingMode.js';
import { OFFICIAL_INVOICE_EXAMPLE, OFFICIAL_INVOICE_NO, formatOfficialInvoiceNo, malaysiaYear } from '../../src/lib/invoiceNumber.js';
import { generatePersistedConsolidatedInvoicePdf, getBankDetails } from './serverPdfService.js';
import { prepareIssuedDocument, writeIssuedDocument } from './invoiceDocuments.js';
export class ConsolidatedInvoiceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function consolidatedOrderIds(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > 100 ||
    value.some((id) => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id))
  )
    throw new ConsolidatedInvoiceError('Select 1-100 valid order IDs.');
  return [...new Set(value as string[])].sort();
}
const SAVED_INVOICE_NO = /^(?:RW\d{6}|RW [A-Z0-9_-]{1,90})$/;
/**
 * Gives the account a consolidated invoice number. Opening the invoice page again
 * reuses the account's own unused reservation from this year (the lowest one), so
 * opening and closing the page does not use up RW numbers.
 */
export async function reserveConsolidatedNumber(actor: string): Promise<string> {
  const db = getFirestore();
  return db.runTransaction(async tx => {
    const yearPrefix = formatOfficialInvoiceNo(malaysiaYear(), 1).slice(0, 4);
    const reserved = await tx.get(db.collection('consolidated_invoices').where('state', '==', 'reserved'));
    const unused = reserved.docs
      .filter(doc => doc.data()?.actor === actor && OFFICIAL_INVOICE_NO.test(doc.id) && doc.id.startsWith(yearPrefix))
      .map(doc => doc.id)
      .sort();
    if (unused.length) return unused[0];
    const [invoiceNo] = await allocateOfficialInvoiceNumbers(tx, 1, [], 'invoice-batch');
    tx.set(db.collection('consolidated_invoices').doc(invoiceNo), {
      invoiceNo, state: 'reserved', actor, createdAt: FieldValue.serverTimestamp(),
    });
    return invoiceNo;
  });
}
export interface BatchSettings {
  includeNotes?: boolean;
  lang?: string;
  billingAddress?: string;
}
export async function readInvoiceBatch(invoiceNo: string): Promise<Record<string, any>> {
  if (!SAVED_INVOICE_NO.test(invoiceNo))
    throw new ConsolidatedInvoiceError('Invalid invoice number.');
  const data = (
    await getFirestore().collection('consolidated_invoices').doc(invoiceNo).get()
  ).data();
  if (data?.state !== 'committed')
    throw new ConsolidatedInvoiceError('Saved invoice not found.', 404);
  if (data.layoutVersion !== CURRENT_INVOICE_LAYOUT)
    throw new ConsolidatedInvoiceError('Obsolete pre-launch test batch. Clear test records before issuing new invoices.', 409);
  return data;
}
const INVOICEABLE_STATUSES = ['billed', 'approved', 'in_transit', 'delivered', 'completed'];

/**
 * Checks the selected orders and builds the batch exactly as it is saved. Shared by the
 * commit and the preview, so the preview PDF comes from the same data and page plan.
 */
function buildConsolidatedBatch(
  rawOrders: Record<string, any>[],
  invoiceNo: string,
  settings: BatchSettings
): { batch: Omit<InvoiceBatch, 'pages'>; plan: ReturnType<typeof planInvoicePages> } {
  if (rawOrders.some((order) => order.deletedByAdmin))
    throw new ConsolidatedInvoiceError('One or more selected orders are unavailable.', 409);
  if (rawOrders.some((order) => order.invoiceBatchNo || order.consolidatedInvoiceNo))
    throw new ConsolidatedInvoiceError(
      'An order already belongs to a saved invoice. Reopen it instead.',
      409
    );
  // One order, one invoice: an order already invoiced on its own stays on that invoice.
  const invoiced = rawOrders.find((order) => hasIndividualInvoice(order));
  if (invoiced)
    throw new ConsolidatedInvoiceError(
      `Order ${invoiced.id} already has its own invoice ${invoiced.officialInvoiceNo || invoiced.invoiceNo}.`,
      409
    );
  if (rawOrders.some((order) => !INVOICEABLE_STATUSES.includes(String(order.status))))
    throw new ConsolidatedInvoiceError('Only confirmed orders with final prices can be invoiced.');
  try {
    const recipient = validateInvoiceGroup(rawOrders, settings.billingAddress);
    const orders = prepareInvoiceOrders(rawOrders);
    const batch = {
      invoiceNo,
      orders,
      recipient,
      includeNotes: settings.includeNotes === true,
      lang: (settings.lang === 'en' ? 'en' : 'bm') as 'en' | 'bm',
      issuedAt: new Date().toISOString(),
      layoutVersion: CURRENT_INVOICE_LAYOUT,
    };
    return { batch, plan: planInvoicePages(orders, batch) };
  } catch (error) {
    throw new ConsolidatedInvoiceError(
      error instanceof Error ? error.message : 'Invalid invoice selection.'
    );
  }
}

class PreviewRollback extends Error {}

/**
 * The numbers a commit would give pages 2+ right now: runs the real allocator in a
 * transaction that is always rolled back, so nothing is reserved or written.
 */
async function predictPageNumbers(count: number, excluded: string[]): Promise<string[]> {
  if (count < 1) return [];
  let predicted: string[] = [];
  try {
    await getFirestore().runTransaction(async (tx) => {
      predicted = await allocateOfficialInvoiceNumbers(tx, count, excluded, 'invoice-batch');
      throw new PreviewRollback();
    });
  } catch (error) {
    if (!(error instanceof PreviewRollback)) throw error;
  }
  return predicted;
}

/**
 * Renders the consolidated invoice for a selection without saving anything: no Firestore
 * writes, no numbers allocated, orders untouched. Uses the same checks, page plan and
 * renderer as the commit. Page 1 shows the reserved number; later pages show the numbers
 * the allocator would give them now (they can move if another invoice is issued first).
 */
export async function previewConsolidatedInvoice(
  rawIds: unknown,
  rawNumber: unknown,
  actor: string,
  settings: BatchSettings = {}
): Promise<{ pdf: Buffer; invoiceNo: string; pages: number }> {
  const orderIds = consolidatedOrderIds(rawIds),
    invoiceNo = typeof rawNumber === 'string' ? rawNumber.trim().toUpperCase() : '';
  if (!OFFICIAL_INVOICE_NO.test(invoiceNo))
    throw new ConsolidatedInvoiceError(`Reserve a new invoice number (e.g. ${OFFICIAL_INVOICE_EXAMPLE}) before previewing.`, 409);
  const db = getFirestore();
  const reservation = (await db.collection('consolidated_invoices').doc(invoiceNo).get()).data();
  if (reservation?.state !== 'reserved')
    throw new ConsolidatedInvoiceError('Reserve a valid consolidated invoice number before previewing.', 409);
  if (reservation.actor !== actor)
    throw new ConsolidatedInvoiceError('This number is reserved by another account.', 409);
  const snaps = await db.getAll(...orderIds.map((id) => db.collection('orders').doc(id)));
  if (snaps.some((snap) => !snap.exists))
    throw new ConsolidatedInvoiceError('One or more selected orders are unavailable.', 409);
  const rawOrders = snaps.map((snap) => ({ ...snap.data(), id: snap.id }) as Record<string, any>);
  const { batch, plan } = buildConsolidatedBatch(rawOrders, invoiceNo, settings);
  const extra = await predictPageNumbers(plan.length - 1, [invoiceNo]);
  const pages = plan.map((page, i) => ({ ...page, invoiceNo: [invoiceNo, ...extra][i] }));
  const pdf = await generatePersistedConsolidatedInvoicePdf({ ...batch, pages });
  return { pdf, invoiceNo, pages: pages.length };
}

/** Snapshot and serials commit together. A retry returns the original pages unchanged. */
export async function commitConsolidatedInvoice(
  rawIds: unknown,
  rawNumber: unknown,
  actor: string,
  settings: BatchSettings = {}
) {
  const orderIds = consolidatedOrderIds(rawIds),
    invoiceNo = typeof rawNumber === 'string' ? rawNumber.trim().toUpperCase() : '';
  if (!SAVED_INVOICE_NO.test(invoiceNo))
    throw new ConsolidatedInvoiceError('A valid RW invoice number is required.');
  const db = getFirestore(),
    ref = db.collection('consolidated_invoices').doc(invoiceNo),
    registry = db.collection('invoice_numbers').doc(invoiceNo);
  return db.runTransaction(async (tx) => {
    const [existing, allocated] = await Promise.all([tx.get(ref), tx.get(registry)]);
    const previous = existing.data();
    if (previous?.state === 'committed') {
      if (previous.layoutVersion !== CURRENT_INVOICE_LAYOUT)
        throw new ConsolidatedInvoiceError('Obsolete pre-launch test batch. Clear test records before issuing new invoices.', 409);
      if (JSON.stringify(previous.orderIds) !== JSON.stringify(orderIds))
        throw new ConsolidatedInvoiceError('This invoice belongs to a different selection.', 409);
      return previous as InvoiceBatch & { orderIds: string[] };
    }
    // Only a current server-issued reservation can issue a new official invoice.
    if (!OFFICIAL_INVOICE_NO.test(invoiceNo))
      throw new ConsolidatedInvoiceError(`Reserve a new invoice number (e.g. ${OFFICIAL_INVOICE_EXAMPLE}) before confirming.`, 409);
    if (previous?.state !== 'reserved' || allocated.data()?.purpose !== 'invoice-batch')
      throw new ConsolidatedInvoiceError('Reserve a valid consolidated invoice number before confirming.', 409);
    if (previous.actor !== actor)
      throw new ConsolidatedInvoiceError('This number is reserved by another account.', 409);
    const refs = orderIds.map((id) => db.collection('orders').doc(id)),
      snaps = await Promise.all(refs.map((orderRef) => tx.get(orderRef)));
    if (snaps.some((snap) => !snap.exists))
      throw new ConsolidatedInvoiceError('One or more selected orders are unavailable.', 409);
    for (const field of ['invoiceNo', 'officialInvoiceNo', 'consolidatedInvoiceNo', 'invoiceBatchNo'])
      if (!(await tx.get(db.collection('orders').where(field, '==', invoiceNo).limit(1))).empty)
        throw new ConsolidatedInvoiceError('This invoice number belongs to an existing invoice.', 409);
    const rawOrders = snaps.map((snap) => ({ ...snap.data(), id: snap.id }) as Record<string, any>);
    const { batch, plan } = buildConsolidatedBatch(rawOrders, invoiceNo, settings);
    // All remaining reads happen in this allocator, before any transaction writes.
    const extra =
      plan.length > 1
        ? await allocateOfficialInvoiceNumbers(tx, plan.length - 1, [invoiceNo], 'invoice-batch')
        : [];
    const numbers = [invoiceNo, ...extra],
      pages = plan.map((page, i) => ({ ...page, invoiceNo: numbers[i] }));
    const saved = {
      ...batch,
      pages,
      orderIds,
      actor,
      state: 'committed',
      committedAt: FieldValue.serverTimestamp(),
    };
    const evidence = prepareIssuedDocument(await generatePersistedConsolidatedInvoicePdf(saved), {
      kind: 'consolidated', invoiceNo, orderIds, actor, issuedAt: batch.issuedAt, layoutVersion: batch.layoutVersion,
      bank: getBankDetails(), currency: 'MYR', totalCents: pages.reduce((sum, page) => sum + page.totalCents, 0),
      pages,
    });
    writeIssuedDocument(tx, evidence);
    const issued = { ...saved, documentId: evidence.id };
    tx.set(ref, issued);
    numbers.forEach((number) =>
      tx.set(
        db.collection('invoice_numbers').doc(number),
        { purpose: 'invoice-batch', batchNo: invoiceNo, createdAt: FieldValue.serverTimestamp() },
        { merge: true }
      )
    );
    refs.forEach((orderRef) =>
      tx.update(orderRef, {
        invoiceBatchNo: invoiceNo,
        consolidatedInvoiceNo: pages.find((page) => page.orderIds.includes(orderRef.id))!.invoiceNo,
        billingMode: 'consolidated',
        // The payment reminder counts its 30 days from the invoice, not from the earlier pricing.
        invoiceIssuedAt: batch.issuedAt,
        updatedAt: FieldValue.serverTimestamp(),
      })
    );
    return issued;
  });
}
