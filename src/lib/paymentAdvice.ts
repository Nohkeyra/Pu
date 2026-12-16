/**
 * Rules for corporate Payment Advice / Remittance Advice emails (owner decision 2026-12-16).
 *
 * An advice email marks an order paid automatically only when every guard holds:
 *  - the sender's domain is on the configured allow-list (PAYMENT_ADVICE_ALLOWED_DOMAINS);
 *  - the email names an RW number that is the invoice actually issued for that order
 *    (its own number, or the consolidated page number it sits on);
 *  - the order is in an invoiced status and not deleted.
 * Anything else is recorded for review and changes no order.
 */
import { issuedInvoiceNumber } from './invoiceBatch';

export type PaymentAdviceStatus = 'received' | 'matched' | 'needs_review' | 'reviewed';
export type PaymentAdviceReviewReason = 'sender_not_allowed' | 'no_invoice_number' | 'no_matching_order';
export type OrderPaymentStatus = 'unpaid' | 'paid';
export type PaymentVerifiedBy = 'admin' | 'payment_advice';

/** At most this many RW numbers are looked up for one email. */
export const MAX_ADVICE_INVOICE_NUMBERS = 10;

const PAID_ELIGIBLE_STATUSES = new Set(['billed', 'in_transit', 'delivered', 'completed']);
const RW_IN_TEXT = /\bRW\s?(\d{6})\b/gi;

/** Distinct RW numbers (RWyyxxxx) named in an email, in the order they appear. */
export function extractInvoiceNumbers(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(RW_IN_TEXT)) {
    found.add(`RW${match[1]}`);
    if (found.size >= MAX_ADVICE_INVOICE_NUMBERS) break;
  }
  return [...found];
}

/** The domain of the address in a From header ("Name <a@b.com>" or "a@b.com"), lower-cased. */
export function senderDomain(from: string): string {
  const bracketed = /<([^<>]+)>\s*$/.exec(from);
  const address = (bracketed ? bracketed[1] : from).trim();
  const at = address.lastIndexOf('@');
  if (at < 1 || at === address.length - 1) return '';
  const domain = address.slice(at + 1).toLowerCase();
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? domain : '';
}

/** Comma-separated domains from configuration, normalised; empty means no sender is trusted. */
export function parseAllowedDomains(value: string | undefined): string[] {
  return (value || '')
    .split(',')
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
    .filter((domain) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain));
}

/** True when the sender's domain is an allowed domain or a subdomain of one. */
export function isAllowedSender(from: string, allowedDomains: readonly string[]): boolean {
  const domain = senderDomain(from);
  if (!domain) return false;
  return allowedDomains.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}

interface AdviceOrder {
  status?: unknown;
  deletedByAdmin?: unknown;
  paymentStatus?: unknown;
  invoiceNo?: unknown;
  officialInvoiceNo?: unknown;
  invoiceBatchNo?: unknown;
  consolidatedInvoiceNo?: unknown;
  totalAmount?: unknown;
  billedAt?: unknown;
}

/**
 * The RW number from `invoiceNumbers` this order should be marked paid for, or '' when the
 * order must not change: not invoiced, deleted, already paid, or the email does not name
 * the invoice actually issued for it.
 */
export function adviceInvoiceForOrder(order: AdviceOrder, invoiceNumbers: readonly string[]): string {
  if (order.deletedByAdmin) return '';
  if (order.paymentStatus === 'paid') return '';
  if (!PAID_ELIGIBLE_STATUSES.has(String(order.status || ''))) return '';
  const issued = issuedInvoiceNumber(order).toUpperCase();
  return issued && invoiceNumbers.includes(issued) ? issued : '';
}

/** Only this status can be marked paid or unpaid by hand. */
export function canRecordOrderPayment(status: unknown): boolean {
  return PAID_ELIGIBLE_STATUSES.has(String(status || ''));
}

export function isUnreviewedAdvice(status: unknown): boolean {
  return status === 'received' || status === 'needs_review';
}
