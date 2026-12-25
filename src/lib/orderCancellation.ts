import { getOrderEventDate } from './orderTimestamp.js';
import { otwEventMinute } from './otwSession.js';
import { VALID_STATUS_TRANSITIONS } from './orderStatus.js';
import { getDeliveryStage } from './riderTracking.js';

/** A customer may ask to cancel in the app until this long before the event; after that they phone (owner, 2026-12-25). */
export const CANCEL_REQUEST_HOURS = 10;

export type CancelRequestBlock = 'status' | 'on_the_way' | 'too_late';

type CancellableOrder = {
  status?: unknown; deliveryStage?: unknown; eventDate?: unknown; date?: unknown; dateTime?: unknown; time?: unknown;
};

/** When the event starts, in milliseconds. An order without a readable time starts with its day. */
function eventStart(order: CancellableOrder): number | null {
  const day = getOrderEventDate(order as Parameters<typeof getOrderEventDate>[0]);
  if (!day) return null;
  return Date.parse(`${day}T00:00:00+08:00`) + (otwEventMinute(order.time) ?? 0) * 60_000;
}

/** Why the customer cannot ask to cancel in the app, or null when they can. Shared by the server and the form. */
export function cancelRequestBlock(order: CancellableOrder, now = Date.now()): CancelRequestBlock | null {
  const status = String(order.status || 'pending').toLowerCase().trim();
  if (status === 'cancel_requested' || !VALID_STATUS_TRANSITIONS[status]?.includes('cancel_requested')) return 'status';
  if (getDeliveryStage(order)) return 'on_the_way';
  const start = eventStart(order);
  return start !== null && start - now < CANCEL_REQUEST_HOURS * 3_600_000 ? 'too_late' : null;
}

/**
 * The status an order goes back to when the restaurant keeps it after a cancellation request.
 * Requests made before `statusBeforeCancel` was stored are read from their own dates.
 */
export function statusAfterDeclinedCancel(order: {
  statusBeforeCancel?: unknown; billedAt?: unknown; approvedAt?: unknown;
}): 'pending' | 'approved' | 'billed' {
  const before = order.statusBeforeCancel;
  if (before === 'pending' || before === 'approved' || before === 'billed') return before;
  if (order.billedAt) return 'billed';
  return order.approvedAt ? 'approved' : 'pending';
}

/** A cancellation charge in ringgit with at most two decimals; no charge is simply left out. */
export function isCancellationCharge(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1_000_000
    && Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

/**
 * What the admin typed as the charge, in ringgit; null when it is not an amount.
 * "1,500.00" is one thousand five hundred. Any other comma is a mistake, never a decimal point.
 */
export function parseCancellationCharge(text: string): number | null {
  const plain = text.trim().replace(/^\d{1,3}(,\d{3})+(?=\.|$)/, (thousands) => thousands.replace(/,/g, ''));
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return null;
  const value = Number(plain);
  return isCancellationCharge(value) ? value : null;
}
