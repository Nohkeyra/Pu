import { isOrderUnpaid, type ReminderOrder } from './paymentReminder';
import { getOrderStatus } from './orderStatus';

type RemovableOrder = Omit<ReminderOrder, 'status'> & { status?: string; deletedByUser?: unknown };

const OVER = new Set(['cancelled', 'rejected', 'delivered', 'completed']);

/** A customer may hide an invoice once it is paid, or an order the restaurant removed. */
export function canHideOwnOrder(order: RemovableOrder): boolean {
  return Boolean(order.deletedByAdmin) || order.paymentStatus === 'paid';
}

/** Hidden by the customer. An unpaid invoice shows again, also when it was hidden before this rule. */
export function isHiddenFromCustomer(order: RemovableOrder): boolean {
  return Boolean(order.deletedByUser) && !isOrderUnpaid(order);
}

/** Removed while the customer still expected it. Tidying a paid or finished order is no news to them. */
export function isRemovedByRestaurant(order: RemovableOrder): boolean {
  return Boolean(order.deletedByAdmin) && order.paymentStatus !== 'paid' &&
    !OVER.has(getOrderStatus(order.status, 'en').key);
}
