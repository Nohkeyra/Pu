import { isHiddenFromCustomer, isRemovedByRestaurant } from './orderRemoval';
import { getOrderStatus } from './orderStatus';
import { malaysiaDate } from './otwSession';
import { getDeliveryStage } from './riderTracking';
import { getOrderEventDate, sortOrdersByCreatedAt, type TimestampedOrder } from './orderTimestamp';

type Booking = TimestampedOrder & { status?: string; deletedByUser?: boolean; deletedByAdmin?: boolean; deliveryStage?: unknown };
export function isActiveCustomerBooking(booking: Booking): boolean {
  if (isRemovedByRestaurant(booking)) return false;
  return ['pending', 'approved', 'billed', 'in_transit', 'cancel_requested', 'unknown'].includes(getOrderStatus(booking.status, 'en').key);
}

/** The profile lists this booking, so a link may open it there. */
export function opensInProfile(booking: Booking & { userId?: string; uid?: string }, uid: string): boolean {
  return booking.userId === uid && !isHiddenFromCustomer(booking);
}

/** Display priority only. Never changes stored status, eligibility or visibility permissions. */
export function rankCustomerBookings<T extends Booking>(bookings: readonly T[], now = new Date()): T[] {
  const today = malaysiaDate(now);
  const sorted = sortOrdersByCreatedAt(bookings.filter(order => !isHiddenFromCustomer(order)));
  const ranked = sorted.map(order => {
    const status = getOrderStatus(order.status, 'en').key;
    const date = getOrderEventDate(order);
    const upcoming = date && date >= today ? date : null;
    if (getDeliveryStage(order) === 'on_the_way' && isActiveCustomerBooking(order)) return { order, priority: 0, upcoming: null };
    if (status === 'cancel_requested' && isActiveCustomerBooking(order)) return { order, priority: 1, upcoming: null };
    if (!isActiveCustomerBooking(order)) return { order, priority: 4, upcoming: null };
    return { order, priority: upcoming ? 2 : 3, upcoming };
  });

  return ranked.sort((a, b) => a.priority - b.priority ||
    (a.upcoming && b.upcoming ? a.upcoming.localeCompare(b.upcoming) : 0)
  ).map(({ order }) => order);
}
