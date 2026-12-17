import { calculateOrderPricing, verifyRecordedOrderPricing, validCharge, validServiceRate } from '../../src/lib/orderCharges.js';
import { CURRENT_INVOICE_LAYOUT } from '../../src/lib/invoiceBatch.js';
import { hasIndividualInvoice, isBillingMode, orderBillingMode, type BillingMode } from '../../src/lib/billingMode.js';
import { resolveVerifiedPetronasCode } from '../../src/lib/petronasAutofill.js';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirestore, generateSequentialIndividualInvoiceNo, type OrderData } from '../firebaseAdmin.js';
import { isValidStatusTransition } from './orderValidator.js';
import { invoiceQueue } from './invoiceQueue.js';
import { prepareIndividualEvidence } from './individualInvoiceEvidence.js';
import { InvoiceTotalMismatchError } from './serverPdfService.js';
import { writeIssuedDocument } from './invoiceDocuments.js';
import { enqueueCalendarRevision } from './bookingOutbox.js';

// The admin UI updates status and billing fields only. Never spread arbitrary
// request keys into Firestore: that permits changes to ownership, deletion flags,
// creation timestamps, and other server-owned invariants.
const ADMIN_ORDER_MUTABLE_FIELDS = new Set([
  'status', 'prices', 'totalAmount', 'approvedAt', 'billedAt', 'invoiceNo', 'deliveryCharge', 'serviceChargeRate', 'serviceChargeAmount',
  'billingMode',
]);

export function validateAdminOrderUpdate(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'Order update data must be an object';
  const entries = Object.entries(data);
  if (entries.length === 0) return 'Order update data cannot be empty';
  for (const [key, value] of entries) {
    if (!ADMIN_ORDER_MUTABLE_FIELDS.has(key) || key.includes('.')) return `Unsupported order update field: ${key}`;
    if (key === 'status' && (typeof value !== 'string' || !value.trim())) return 'Invalid order status';
    if (key === 'prices' && (value === null || typeof value !== 'object' || Array.isArray(value) ||
      Object.entries(value).some(([meal, price]) => !meal.trim() || !validCharge(price)))) {
      return 'Invalid meal prices';
    }
    if ((key === 'deliveryCharge' || key === 'serviceChargeAmount') && !validCharge(value)) return 'Invalid charge amount';
    if (key === 'serviceChargeRate' && !validServiceRate(value)) return 'Invalid service charge rate';
    if (key === 'totalAmount' && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) {
      return 'Invalid total amount';
    }
    if ((key === 'approvedAt' || key === 'billedAt') &&
      (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))) return `Invalid ${key}`;
    if (key === 'billingMode' && !isBillingMode(value)) return 'Invalid billing mode';
    if (key === 'invoiceNo' && (typeof value !== 'string' || !/^(?:(?:QT|RW)\s+[\w-]+|RW\d{6})$/.test(value))) {
      return 'Invalid invoice number';
    }
  }
  const rec = data as Record<string, unknown>;
  const changesPricing = ['prices', 'totalAmount', 'deliveryCharge', 'serviceChargeRate', 'serviceChargeAmount'].some(key => key in rec);
  if (changesPricing && (rec.status !== 'billed' || rec.prices === undefined || rec.totalAmount === undefined)) {
    return 'Prices and total amount must be submitted together with billed status';
  }
  if (rec.billingMode !== undefined && rec.status !== 'billed') {
    return 'Billing mode is set together with billed status';
  }
  if (rec.invoiceNo !== undefined && rec.status !== 'billed' && rec.status !== 'approved') {
    return 'Invoice number is server-managed';
  }
  if (rec.status === 'billed') {
    if (rec.prices !== undefined) {
      const priceVals = Object.values(rec.prices as Record<string, unknown>);
      if (priceVals.length === 0 || priceVals.some((p) => typeof p !== 'number' || !Number.isFinite(p) || p <= 0)) {
        return 'Unit prices must be greater than RM 0.00 before billing an order';
      }
    }
    if (rec.totalAmount !== undefined && (typeof rec.totalAmount !== 'number' || !Number.isFinite(rec.totalAmount) || rec.totalAmount <= 0)) {
      return 'Total amount must be greater than RM 0.00 before billing an order';
    }
  }
  return null;
}

/**
 * Whether this update issues the order's own RW invoice. RW numbers are given only
 * when an invoice is issued: billing an individual order. Approval alone, and
 * billing an order held for a consolidated invoice, keep the QT number.
 */
function issuesIndividualInvoice(order: OrderData, data: Record<string, any>, mode: BillingMode): boolean {
  return data.status === 'billed' && mode === 'individual' && !order.invoiceBatchNo
    && (!order.invoiceNo || order.invoiceNo.startsWith('QT'));
}

// Re-read and validate status inside the same Firestore transaction as the write.
// Reserve a new invoice number before entering the transaction because the
// invoice generator uses its own Firestore transaction. A reservation is made
// only when this update issues an invoice, so gaps can come only from a failed
// or concurrent billing request.
export async function commitAdminOrderMutation(orderRef: FirebaseFirestore.DocumentReference, data: Record<string, any>, options: {
  requiredStatuses?: string[];
  expectedQuantity?: number;
  expectedMeals?: unknown;
  queueInvoice?: boolean;
  autoQueueInvoice?: boolean;
  actor?: string;
} = {}) {
  data = { ...data, ...(typeof data.status === 'string' ? { status: data.status.trim().toLowerCase() } : {}) };
  const validation = validateAdminOrderUpdate(data);
  if (validation) return { error: validation, httpStatus: 400 } as const;
  const db = getFirestore();
  const initial = await orderRef.get();
  if (!initial.exists) return { error: 'Order not found', httpStatus: 404 } as const;

  const initialOrder = initial.data() as OrderData;
  let reservedInvoiceNo: string | undefined;
  const initialMode: BillingMode = isBillingMode(data.billingMode) ? data.billingMode : orderBillingMode(initialOrder);
  if (issuesIndividualInvoice(initialOrder, data, initialMode)) {
    reservedInvoiceNo = await generateSequentialIndividualInvoiceNo();
  }

  return db.runTransaction(async (tx: any) => {
    const fresh = await tx.get(orderRef);
    if (!fresh.exists) return { error: 'Order not found', httpStatus: 404 } as const;
    const oldData = fresh.data() as OrderData;
    if (oldData.deletedByAdmin) return { error: 'Order is no longer available', httpStatus: 409 } as const;
    if (options.requiredStatuses && !options.requiredStatuses.includes(oldData.status || 'pending')) {
      return { error: 'Order is no longer eligible for this action', httpStatus: 409 } as const;
    }
    if ((options.expectedQuantity !== undefined && Number(oldData.quantity || oldData.guests || oldData.pax || 0) !== options.expectedQuantity)
      || (options.expectedMeals !== undefined && JSON.stringify(oldData.meals || []) !== JSON.stringify(options.expectedMeals))) {
      return { error: 'Order changed; reload before confirming pricing', httpStatus: 409 } as const;
    }
    if (data.status !== undefined &&
        (typeof data.status !== 'string' ||
          !isValidStatusTransition(oldData.status || 'pending', data.status))) {
      return {
        error: `Invalid status transition from '${oldData.status || 'pending'}' to '${data.status}'`,
        httpStatus: 400,
      } as const;
    }

    const mode: BillingMode = isBillingMode(data.billingMode) ? data.billingMode : orderBillingMode(oldData);
    const repricing = data.prices !== undefined || data.billingMode !== undefined;
    if (oldData.invoiceBatchNo && repricing) {
      return { error: 'This order is on a saved consolidated invoice; reopen that invoice instead', httpStatus: 409 } as const;
    }
    if (mode === 'consolidated' && hasIndividualInvoice(oldData)) {
      return { error: 'This order already has its own invoice and cannot be held for a consolidated invoice', httpStatus: 409 } as const;
    }
    if (mode === 'consolidated' && options.queueInvoice) {
      return { error: 'Orders held for a consolidated invoice are emailed with that invoice', httpStatus: 400 } as const;
    }
    const issuing = issuesIndividualInvoice(oldData, data, mode);
    // The reservation was made from the first read; if the order changed so that it
    // now needs (or no longer needs) a number, ask the caller to retry.
    if (issuing && !reservedInvoiceNo) {
      return { error: 'Invoice changed concurrently; retry the request', httpStatus: 409 } as const;
    }

    if (data.invoiceNo !== undefined) {
      const currentInvoice = oldData.invoiceNo;
      const expectedInvoice = currentInvoice?.replace(/^QT\s*/i, 'RW ');
      if (!currentInvoice || (data.invoiceNo !== currentInvoice && data.invoiceNo !== expectedInvoice)) {
        return { error: 'Invoice number is server-managed and cannot be replaced', httpStatus: 400 } as const;
      }
    }

    if (data.status === 'billed' && !data.prices && oldData.status !== 'billed') {
      try {
        verifyRecordedOrderPricing(oldData);
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'Invalid invoice pricing', httpStatus: 400 } as const;
      }
    }

    const updates: Partial<OrderData> = { ...data, updatedAt: FieldValue.serverTimestamp() };
    // Recompute every explicitly submitted bill from persisted quantity and meal prices.
    // Preserve existing historical records for status-only transitions.
    const chargeFields = ['deliveryCharge', 'serviceChargeRate', 'serviceChargeAmount'];
    const hasChargeChange = chargeFields.some(key => key in data);
    if (hasChargeChange && (data.status !== 'billed' || !data.prices)) return { error: 'Charges must be saved with invoice pricing', httpStatus: 400 } as const;
    if (data.status === 'billed' && data.prices) {
      try {
        const charges = calculateOrderPricing({
          ...oldData, deliveryCharge: data.deliveryCharge ?? oldData.deliveryCharge,
          serviceChargeRate: data.serviceChargeRate ?? oldData.serviceChargeRate,
        }, data.prices);
        if (data.totalAmount !== undefined && Math.round(data.totalAmount * 100) !== Math.round(charges.totalAmount * 100)) {
          return { error: 'Invoice total does not match the meal prices and charges', httpStatus: 400 } as const;
        }
        Object.assign(updates, { prices: charges.finalPrices, deliveryCharge: charges.deliveryCharge, serviceChargeRate: charges.serviceChargeRate, serviceChargeAmount: charges.serviceChargeAmount, totalAmount: charges.totalAmount });
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'Invalid invoice charges', httpStatus: 400 } as const;
      }
    }
    if (data.billingMode !== undefined) updates.billingMode = mode;
    if (issuing && reservedInvoiceNo) {
      if (oldData.invoiceNo?.startsWith('QT')) {
        updates.quoteNo = oldData.quoteNo || oldData.invoiceNo;
      }
      updates.invoiceNo = reservedInvoiceNo;
      updates.officialInvoiceNo = reservedInvoiceNo;
      updates.invoiceLayoutVersion = CURRENT_INVOICE_LAYOUT;
      const { companyCode: verifiedCode } = resolveVerifiedPetronasCode(
        String(oldData.to || oldData.company || '')
      );
      if (verifiedCode) {
        updates.companyCode = verifiedCode;
      } else if (oldData.companyCode) {
        updates.companyCode = '';
      }
    }

    if (data.status === 'approved' && !oldData.approvedAt) updates.approvedAt = new Date().toISOString();
    if (data.status === 'billed' && !oldData.billedAt) updates.billedAt = new Date().toISOString();
    // Evidence is the issued individual invoice. An order held for a consolidated
    // invoice gets its evidence when that invoice is saved.
    const switchedToIndividual = oldData.billingMode === 'consolidated' && mode === 'individual';
    let evidence: Awaited<ReturnType<typeof prepareIndividualEvidence>> = null;
    if (data.status === 'billed' && mode === 'individual' && !oldData.invoiceBatchNo
      && (oldData.status !== 'billed' || data.prices || switchedToIndividual)) {
      try {
        evidence = await prepareIndividualEvidence({ ...oldData, ...updates, id: orderRef.id }, options.actor);
      } catch (error) {
        if (error instanceof InvoiceTotalMismatchError) return { error: error.message, httpStatus: error.status } as const;
        throw error;
      }
    }
    if (evidence) Object.assign(updates, { invoiceDocumentId: evidence.document.id, invoiceDocumentFingerprint: evidence.fingerprint });
    const autoQueue = options.autoQueueInvoice && data.status === 'billed' && mode === 'individual'
      && (oldData.status !== 'billed' || switchedToIndividual) && !oldData.invoiceDocumentId && !oldData.invoiceBatchNo;
    if (options.queueInvoice || autoQueue) {
      const recipientEmail = typeof oldData.email === 'string' ? oldData.email.trim() : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
        if (options.queueInvoice) return { error: 'Order has no valid customer email', httpStatus: 400 } as const;
        updates.invoiceDeliveryStatus = 'skipped_no_email';
      } else {
      updates.invoiceDeliveryStatus = 'queued';
      await invoiceQueue.service.enqueueInTransaction(tx, {
        orderId: orderRef.id, orderForPdf: { ...oldData, ...updates, id: orderRef.id },
        invoiceNo: String(updates.invoiceNo || oldData.invoiceNo), recipientEmail,
        totalAmount: Number(updates.totalAmount ?? oldData.totalAmount ?? 0),
        companyName: oldData.to || 'Pelanggan', lang: oldData.lang === 'en' ? 'en' : 'bm',
      });
      }
    }
    if (evidence) writeIssuedDocument(tx, evidence.document);
    if (updates.status && updates.status !== oldData.status) updates.calendarSyncVersion = enqueueCalendarRevision(tx, orderRef.id, oldData.calendarSyncVersion);
    tx.update(orderRef, updates);
    return { oldData, updates };
  });
}

