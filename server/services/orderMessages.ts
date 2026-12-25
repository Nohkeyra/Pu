import { getFirestore, type OrderData } from '../firebaseAdmin.js';
import { RESTAURANT_MESSAGE_TITLE, sendRestaurantMessagePush } from '../emailService.js';
import type { OrderMessage } from '../../src/lib/orderMessages.js';
import { deletionMarker, inboxRef, withInboxMessage } from './customerInbox.js';

/**
 * Words that an admin sends to the customer of one order (owner, 2026-12-25: "bagaimana pula kalau
 * saya ingin mesej mereka dalam app ?"). The customer reads them in the inbox and answers on WhatsApp.
 *
 * `order_messages` is the admin's record of what was sent; the customer's copy is in the inbox.
 * Nothing here touches the order itself, so its status, billing and calendar cannot change.
 */
const COLLECTION = 'order_messages';

interface StoredOrderMessage {
  orderId: string;
  /** The customer, under the name that account deletion looks for. */
  userId: string;
  text: string;
  at: string;
  sentBy: string;
  /** Missing until the notification was tried. */
  notification?: 'sent' | 'saved';
}

export class OrderMessageError extends Error {
  status: number;
  code: 'ORDER_NOT_FOUND' | 'NO_APP_ACCOUNT' | 'KEY_REUSED';
  constructor(status: number, code: OrderMessageError['code']) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

type Reader = { get(ref: FirebaseFirestore.DocumentReference): Promise<FirebaseFirestore.DocumentSnapshot> };

const publicMessage = (id: string, stored: StoredOrderMessage): OrderMessage => ({
  id, text: stored.text, at: stored.at, notification: stored.notification ?? 'unknown',
});

/** The order, and the app account that ordered it: null for an order without one, or when it was deleted. */
async function orderAndCustomer(orderId: string, reader: Reader): Promise<{ order: Partial<OrderData>; uid: string | null }> {
  const db = getFirestore();
  const order = (await reader.get(db.collection('orders').doc(orderId))).data() as Partial<OrderData> | undefined;
  if (!order || order.deletedByAdmin) throw new OrderMessageError(404, 'ORDER_NOT_FOUND');
  const uid = order.userId || order.uid || null;
  if (!uid || uid.includes('/')) return { order, uid: null };
  return { order, uid: (await reader.get(deletionMarker(uid))).exists ? null : uid };
}

export async function readOrderMessages(orderId: string) {
  const { order, uid } = await orderAndCustomer(orderId, { get: (ref) => ref.get() });
  const sent = await getFirestore().collection(COLLECTION).where('orderId', '==', orderId).get();
  return {
    recipient: { name: order.name || '', company: order.to || '', hasAppAccount: uid !== null },
    messages: sent.docs
      .map((doc) => publicMessage(doc.id, doc.data() as StoredOrderMessage))
      .sort((a, b) => b.at.localeCompare(a.at)),
  };
}

/**
 * Saves the message once and notifies once. The same key again answers with what happened the first
 * time: a repeat after a lost answer never reaches the customer twice.
 */
export async function sendOrderMessage(
  { orderId, text, key, sentBy }: { orderId: string; text: string; key: string; sentBy: string },
  now = new Date(),
): Promise<OrderMessage> {
  const db = getFirestore();
  const id = `${orderId}_${key}`;
  const ref = db.collection(COLLECTION).doc(id);
  const saved = await db.runTransaction(async (tx) => {
    const { order, uid } = await orderAndCustomer(orderId, { get: (doc) => tx.get(doc) });
    const earlier = (await tx.get(ref)).data() as StoredOrderMessage | undefined;
    if (earlier) {
      if (earlier.text !== text) throw new OrderMessageError(409, 'KEY_REUSED');
      return { isNew: false as const, message: earlier };
    }
    if (!uid) throw new OrderMessageError(409, 'NO_APP_ACCOUNT');
    const inbox = inboxRef(uid);
    const kept = (await tx.get(inbox)).data();
    const at = now.toISOString();
    const message: StoredOrderMessage = { orderId, userId: uid, text, at, sentBy };
    const orderNo = order.invoiceNo || order.quoteNo;
    tx.set(ref, message);
    tx.set(inbox, withInboxMessage(kept, {
      id, orderId, status: 'message', at, ...(orderNo ? { orderNo } : {}),
      bm: { title: RESTAURANT_MESSAGE_TITLE.bm, body: text },
      en: { title: RESTAURANT_MESSAGE_TITLE.en, body: text },
    }), { merge: true });
    return { isNew: true as const, message, order };
  });
  if (!saved.isNew) return publicMessage(id, saved.message);

  const notification = await sendRestaurantMessagePush({ ...saved.order, id: orderId }, text) ? 'sent' : 'saved';
  // Losing this note only makes the record say "unknown"; the message itself is already with the customer.
  await ref.update({ notification }).catch(() => console.error('[Order message] Result not recorded'));
  return publicMessage(id, { ...saved.message, notification });
}
