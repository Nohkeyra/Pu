import { FieldValue } from 'firebase-admin/firestore';
import { getFirestore, type OrderData } from '../firebaseAdmin.js';
import { enqueueCalendarRevision } from './bookingOutbox.js';

export interface OrderRefusal { error: string; httpStatus: number; code?: string }
export interface OrderChange {
  updates: Partial<OrderData>;
  /** The Google Calendar event must follow this change. */
  syncCalendar?: boolean;
}

/**
 * The only way a customer changes an order. Ownership, and that the restaurant has not removed the
 * order, hold in the same transaction as the write. `decide` adds the rule of the one action.
 */
export async function changeOwnOrder(
  orderId: string,
  callerUid: string,
  action: string,
  decide: (order: OrderData) => OrderRefusal | OrderChange,
  { allowRemoved = false }: { allowRemoved?: boolean } = {},
): Promise<OrderRefusal | { order: OrderData; updates: Partial<OrderData> }> {
  const db = getFirestore();
  const ref = db.collection('orders').doc(orderId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { error: 'Order not found', httpStatus: 404 };
    const order = snap.data() as OrderData;
    if ((order.userId || order.uid || null) !== callerUid)
      return { error: `Not authorized to ${action} this order`, httpStatus: 403 };
    if (order.deletedByAdmin && !allowRemoved) {
      return {
        error: order.lang === 'bm' ? 'Restoran telah membuang tempahan ini.' : 'The restaurant has removed this order.',
        code: 'ORDER_REMOVED',
        httpStatus: 409,
      };
    }
    const decision = decide(order);
    if ('error' in decision) return decision;
    const updates: Partial<OrderData> = { ...decision.updates, updatedAt: FieldValue.serverTimestamp() };
    if (decision.syncCalendar)
      updates.calendarSyncVersion = enqueueCalendarRevision(tx, orderId, order.calendarSyncVersion);
    tx.update(ref, updates);
    return { order, updates };
  });
}
