import { getOrderStatus } from './orderStatus';
import { getOrderEventDate, sortOrdersByCreatedAt, type TimestampedOrder } from './orderTimestamp';

type Booking = TimestampedOrder & { status?: string; deletedByUser?: boolean };
export function isActiveCustomerBooking(booking: Booking): boolean {
  return ['pending', 'approved', 'billed', 'in_transit', 'cancel_requested', 'unknown'].includes(getOrderStatus(booking.status, 'en').key);
}

/** Display priority only. Never changes stored status, eligibility or visibility permissions. */
export function rankCustomerBookings<T extends Booking>(bookings: readonly T[], now = new Date()): T[] {
  const today = new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const sorted = sortOrdersByCreatedAt(bookings.filter(order => !order.deletedByUser));
  const priority = (order: T) => {
    const status = getOrderStatus(order.status, 'en').key;
    if (status === 'in_transit') return 0;
    if (status === 'cancel_requested') return 1;
    if (!isActiveCustomerBooking(order)) return 4;
    const date = getOrderEventDate(order);
    return date && date >= today ? 2 : 3;
  };
  return sorted.sort((a, b) => {
    const pa = priority(a), pb = priority(b);
    if (pa !== pb) return pa - pb;
    if (pa === 2) return (getOrderEventDate(a) || '').localeCompare(getOrderEventDate(b) || '');
    return 0;
  });
}
