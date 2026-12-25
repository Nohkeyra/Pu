import { getFirestore } from '../firebaseAdmin.js';
import { ConsolidatedInvoiceError } from './consolidatedInvoices.js';
import { invoiceAmountCents, issuedInvoiceNumber } from '../../src/lib/invoiceBatch.js';
import {
  daysSince, invoiceIssuedMs, isOrderUnpaid, lastReminderMs, PAYMENT_REMINDER_DAYS, type ReminderOrder,
} from '../../src/lib/paymentReminder.js';

/** One reminder a day at most, so a second press on another phone cannot mail the client twice. */
const REPEAT_MS = 24 * 60 * 60_000;

export interface OutstandingInvoice {
  orderIds: string[];
  invoiceNumbers: string[];
  totalCents: number;
  issuedMs: number;
  /** When the last reminder was queued or sent, or 0. A reminder that failed does not count. */
  remindedMs: number;
  /** Changes when a payment, a price or the set of unpaid orders changes. */
  key: string;
}

/**
 * What is still unpaid on an invoice, read from the live orders. Reads only: inside a
 * transaction, call it before any write. Throws when there is nothing to remind about.
 */
export async function readOutstandingInvoice(
  source: { orderId?: string; batchNo?: string },
  tx?: FirebaseFirestore.Transaction,
  now = Date.now()
): Promise<OutstandingInvoice> {
  const db = getFirestore();
  const orders = db.collection('orders');
  let rows: Array<ReminderOrder & { id: string }>;
  let issuedMs = NaN;
  if (source.batchNo) {
    const query = orders.where('invoiceBatchNo', '==', source.batchNo).limit(100);
    const batchRef = db.collection('consolidated_invoices').doc(source.batchNo);
    const [snap, batch] = tx
      ? await Promise.all([tx.get(query), tx.get(batchRef)])
      : await Promise.all([query.get(), batchRef.get()]);
    rows = snap.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
    issuedMs = Date.parse(String(batch.data()?.issuedAt || ''));
  } else {
    const ref = orders.doc(String(source.orderId || ''));
    const snap = tx ? await tx.get(ref) : await ref.get();
    rows = snap.exists ? [{ ...snap.data(), id: snap.id }] : [];
  }
  const unpaid = rows.filter(isOrderUnpaid).sort((a, b) => a.id.localeCompare(b.id));
  if (!unpaid.length)
    throw new ConsolidatedInvoiceError('Invois ini tidak lagi menunggu bayaran / This invoice is no longer waiting for payment.', 409);
  if (!Number.isFinite(issuedMs)) issuedMs = invoiceIssuedMs(unpaid[0]);
  if (!(daysSince(issuedMs, now) >= PAYMENT_REMINDER_DAYS))
    throw new ConsolidatedInvoiceError(
      `Ingatan boleh dihantar ${PAYMENT_REMINDER_DAYS} hari selepas invois dikeluarkan / A reminder can go out ${PAYMENT_REMINDER_DAYS} days after the invoice.`,
      409
    );
  const cents = unpaid.map((order) => invoiceAmountCents(order as { totalAmount?: number }));
  return {
    orderIds: unpaid.map((order) => order.id),
    invoiceNumbers: [...new Set(unpaid.map(issuedInvoiceNumber))].sort(),
    totalCents: cents.reduce((sum, value) => sum + value, 0),
    issuedMs,
    remindedMs: Math.max(...unpaid.map((order) => lastReminderMs(order) || 0)),
    key: unpaid.map((order, index) => `${order.id}:${cents[index]}`).join('|'),
  };
}

export function refuseRepeatReminder(invoice: OutstandingInvoice, now = Date.now()): void {
  if (now - invoice.remindedMs < REPEAT_MS)
    throw new ConsolidatedInvoiceError('Ingatan untuk invois ini sudah dihantar hari ini / A reminder for this invoice already went out today.', 409);
}

/** Why a prepared reminder must not go out any more, or null when it still matches the orders. */
export async function reminderProblem(
  preview: Record<string, any> | undefined,
  tx: FirebaseFirestore.Transaction,
  checkRepeat = false
): Promise<string | null> {
  if (!preview) return 'Reminder preview not found.';
  try {
    const invoice = await readOutstandingInvoice(preview, tx);
    if (checkRepeat) refuseRepeatReminder(invoice);
    return invoice.key === preview.reminderKey
      ? null
      : 'Bayaran atau harga sudah berubah. Sediakan ingatan sekali lagi / The payment or price changed. Prepare the reminder again.';
  } catch (error) {
    if (error instanceof ConsolidatedInvoiceError) return error.message;
    throw error;
  }
}

/** The invoice queue's outcome fields, under the reminder's own names. */
export function reminderOutcome(fields: Record<string, unknown>): Record<string, unknown> {
  const status = fields.invoiceDeliveryStatus;
  return {
    paymentReminderStatus: status,
    paymentReminderError: fields.invoiceDeliveryError ?? null,
    ...(status === 'queued' || status === 'delivered' ? { paymentReminderAt: new Date().toISOString() } : {}),
  };
}
