/**
 * Rules for corporate Payment Advice / Remittance Advice emails (owner decision 2026-12-16).
 *
 * An advice email marks an order paid automatically only when every guard holds:
 *  - the sender's domain is on the configured allow-list (PAYMENT_ADVICE_ALLOWED_DOMAINS);
 *  - the email's own text (quoted earlier emails removed) reads as a payment or remittance advice;
 *  - it names an RW number that is the invoice actually issued for that order
 *    (its own number, or the consolidated page number it sits on);
 *  - it states the amount of that invoice (or the total of every invoice it names);
 *  - the order is in an invoiced status and not deleted.
 * Anything else is recorded for review and changes no order.
 */
import { issuedInvoiceNumber } from './invoiceBatch';

export type PaymentAdviceStatus = 'received' | 'matched' | 'needs_review' | 'reviewed';
export type PaymentAdviceReviewReason =
  | 'sender_not_allowed'
  | 'no_invoice_number'
  | 'no_matching_order'
  | 'not_payment_advice'
  | 'amount_mismatch'
  | 'partly_matched';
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

const QUOTE_START = [
  /^\s*On\b.{0,200}\bwrote:\s*$/i,
  /^\s*Pada\b.{0,200}\bmenulis:\s*$/i,
  /^\s*-{2,}\s*(Original Message|Forwarded message|Mesej Asal)\s*-{2,}/i,
  /^\s*_{10,}\s*$/,
];

/**
 * The sender's own words: quoted earlier emails are cut off, so a reply that quotes our own
 * invoice email cannot mark that invoice paid.
 */
export function stripQuotedReply(text: string): string {
  const lines = text.split(/\r?\n/);
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (QUOTE_START.some((pattern) => pattern.test(line))) break;
    // Outlook header block of the quoted email: "From: ..." followed by "Sent:" or "Date:".
    if (/^\s*From:\s/i.test(line) && lines.slice(i + 1, i + 4).some((next) => /^\s*(Sent|Date|Dihantar|Tarikh):\s/i.test(next))) break;
    if (/^\s*>/.test(line)) continue;
    kept.push(line);
  }
  return kept.join('\n');
}

const ADVICE_WORDING = /\b(payment advi[cs]e|remittance(?: advi[cs]e)?|advi[cs]e of payment|payment notification|notification of payment|payment voucher|notis bayaran|notis pembayaran|makluman (?:bayaran|pembayaran)|nasihat (?:bayaran|pembayaran)|pemberitahuan (?:bayaran|pembayaran))\b/i;

/** True when the email presents itself as a payment or remittance advice. */
export function hasPaymentAdviceWording(text: string): boolean {
  return ADVICE_WORDING.test(text);
}

const AMOUNT_IN_TEXT = /(?:\b(?:RM|MYR)\s?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?))|(?<![\d.,])((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})(?![\d.,]*\d)/gi;

/** Amounts written in the email, in sen: "RM 1,200", "MYR1200.50" or a plain "1,200.50". */
export function extractAdviceAmounts(text: string): number[] {
  const found = new Set<number>();
  for (const match of text.matchAll(AMOUNT_IN_TEXT)) {
    const value = Number((match[1] || match[2] || '').replace(/,/g, ''));
    if (Number.isFinite(value) && value > 0) found.add(Math.round(value * 100));
    if (found.size >= 200) break;
  }
  return [...found];
}

/** An order's invoice amount in sen, or 0 when it has none. */
export function orderTotalSen(order: { totalAmount?: unknown }): number {
  const total = Number(order.totalAmount);
  return Number.isFinite(total) && total > 0 ? Math.round(total * 100) : 0;
}

/**
 * The invoices whose amount the email states. A single payment for every invoice named
 * (their sum) verifies them all; otherwise each invoice needs its own amount in the text.
 */
export function invoicesWithMatchingAmount(totalsSen: ReadonlyMap<string, number>, amountsSen: readonly number[]): string[] {
  const entries = [...totalsSen].filter(([, total]) => total > 0);
  if (entries.length === 0 || entries.length !== totalsSen.size) {
    return entries.filter(([, total]) => amountsSen.includes(total)).map(([invoiceNo]) => invoiceNo);
  }
  const sum = entries.reduce((total, [, value]) => total + value, 0);
  if (amountsSen.includes(sum)) return entries.map(([invoiceNo]) => invoiceNo);
  return entries.filter(([, total]) => amountsSen.includes(total)).map(([invoiceNo]) => invoiceNo);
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
  if (order.paymentStatus === 'paid') return '';
  return adviceIssuedInvoice(order, invoiceNumbers);
}

/**
 * The issued RW number this order is billed under, when the email names it, paid or not.
 * Used to add up what each named invoice is worth.
 */
export function adviceIssuedInvoice(order: AdviceOrder, invoiceNumbers: readonly string[]): string {
  if (order.deletedByAdmin) return '';
  if (!canRecordOrderPayment(order)) return '';
  const issued = issuedInvoiceNumber(order).toUpperCase();
  return issued && invoiceNumbers.includes(issued) ? issued : '';
}

/**
 * Only an invoiced order can be marked paid or unpaid. An order on a saved consolidated
 * invoice keeps its "approved" status, so it counts once it belongs to that batch.
 */
export function canRecordOrderPayment(order: { status?: unknown; invoiceBatchNo?: unknown }): boolean {
  const status = String(order.status || '');
  if (PAID_ELIGIBLE_STATUSES.has(status)) return true;
  return status === 'approved' && typeof order.invoiceBatchNo === 'string' && order.invoiceBatchNo.trim() !== '';
}

export function isUnreviewedAdvice(status: unknown): boolean {
  return status === 'received' || status === 'needs_review';
}
