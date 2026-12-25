import { canRecordOrderPayment } from './paymentAdvice';
import { hasIssuedInvoice } from './invoiceBatch';

/** Days after billing before the admin is offered a reminder for an unpaid invoice. */
export const PAYMENT_REMINDER_DAYS = 30;
const DAY_MS = 86_400_000;

export interface ReminderOrder {
  status?: unknown; deletedByAdmin?: unknown; paymentStatus?: unknown; billedAt?: unknown; approvedAt?: unknown;
  invoiceIssuedAt?: unknown; invoiceNo?: unknown; officialInvoiceNo?: unknown; invoiceBatchNo?: unknown;
  consolidatedInvoiceNo?: unknown; totalAmount?: unknown;
}

/** An issued invoice that still waits for its payment, whatever its age. */
export function isOrderUnpaid(order: ReminderOrder): boolean {
  return !order.deletedByAdmin && order.paymentStatus !== 'paid' &&
    canRecordOrderPayment(order) && hasIssuedInvoice(order) && Number(order.totalAmount) > 0;
}

/**
 * When the invoice was issued. A consolidated invoice carries its own date, because its
 * orders were priced earlier; older ones fall back to the date the order was billed.
 */
export function invoiceIssuedMs(order: ReminderOrder): number {
  for (const value of [order.invoiceIssuedAt, order.billedAt, order.approvedAt]) {
    const ms = typeof value === 'string' ? Date.parse(value) : NaN;
    if (Number.isFinite(ms)) return ms;
  }
  return NaN;
}

export function daysSince(ms: number, now = Date.now()): number {
  return Number.isFinite(ms) ? Math.floor((now - ms) / DAY_MS) : 0;
}

/** Days an unpaid invoice has waited, or 0 while no reminder is due. An unknown date is never due. */
export function reminderDueDays(order: ReminderOrder, now = Date.now()): number {
  if (!isOrderUnpaid(order)) return 0;
  const days = daysSince(invoiceIssuedMs(order), now);
  return days >= PAYMENT_REMINDER_DAYS ? days : 0;
}

const DAILY_LIMIT_DAYS = 1;
const QUIET_DAYS = 7;

/** When the last reminder went out, or NaN. One that failed never reached anyone. */
export function lastReminderMs(order: { paymentReminderStatus?: unknown; paymentReminderAt?: unknown }): number {
  if (order.paymentReminderStatus === 'failed' || typeof order.paymentReminderAt !== 'string') return NaN;
  return Date.parse(order.paymentReminderAt);
}

const remindedWithin = (order: Parameters<typeof lastReminderMs>[0], days: number, now: number) =>
  now - lastReminderMs(order) < days * DAY_MS;

/** The admin may send a reminder now. The server refuses a second one on the same day. */
export function canSendReminder(order: ReminderOrder & Parameters<typeof lastReminderMs>[0], now = Date.now()): boolean {
  return reminderDueDays(order, now) > 0 && !remindedWithin(order, DAILY_LIMIT_DAYS, now);
}

/** Listed as waiting for the admin; quiet for a week after a reminder, so the client has time to pay. */
export function needsPaymentReminder(order: ReminderOrder & Parameters<typeof lastReminderMs>[0], now = Date.now()): boolean {
  return reminderDueDays(order, now) > 0 && !remindedWithin(order, QUIET_DAYS, now);
}
