import { hasIssuedInvoice, invoiceMatchText } from './invoiceBatch.js';

/**
 * How an order is invoiced once its prices are confirmed.
 * - individual: billing issues one RW invoice for this order.
 * - consolidated: billing records the prices only; the order gets its RW number
 *   from a consolidated invoice page when that invoice is saved.
 */
export type BillingMode = 'individual' | 'consolidated';

export const BILLING_MODES: readonly BillingMode[] = ['individual', 'consolidated'];

interface BillingRecord {
  billingMode?: unknown;
  invoiceDocumentId?: unknown;
  invoiceBatchNo?: unknown;
  consolidatedInvoiceNo?: unknown;
  invoiceNo?: unknown;
  officialInvoiceNo?: unknown;
  totalAmount?: unknown;
  status?: unknown;
  billedAt?: unknown;
  to?: unknown;
  company?: unknown;
}

export function isBillingMode(value: unknown): value is BillingMode {
  return value === 'individual' || value === 'consolidated';
}

export function orderBillingMode(order: BillingRecord): BillingMode {
  return order.billingMode === 'consolidated' ? 'consolidated' : 'individual';
}

/** True once this order has its own issued RW invoice (not a consolidated page). */
export function hasIndividualInvoice(order: BillingRecord): boolean {
  if (order.invoiceBatchNo || order.consolidatedInvoiceNo) return false;
  return Boolean(order.invoiceDocumentId) || hasIssuedInvoice(order);
}

/** True while a priced order waits for its consolidated invoice. */
export function isAwaitingConsolidation(order: BillingRecord): boolean {
  return orderBillingMode(order) === 'consolidated' && !order.invoiceBatchNo && !hasIndividualInvoice(order);
}

/** Key used for the per-client default billing mode (same normalisation as invoice grouping). */
export function clientBillingKey(order: BillingRecord): string {
  return invoiceMatchText(order.to || order.company);
}
