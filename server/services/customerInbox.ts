import { getFirestore } from '../firebaseAdmin.js';
import { firestoreQuota } from './firestoreQuota.js';

/**
 * The customer's inbox in the app: the same news as the emails and notifications, kept
 * where it can be read again (owner, 2026-12-25: "supaya mesej ini sampai dalam app juga").
 * Shared by Pu and PakHub through /api/inbox.
 *
 * One document per customer holds the latest messages, so opening the inbox costs one read
 * and it can never grow without limit. Only the server reads or writes it.
 */
const COLLECTION = 'customer_inbox';
const MAX_MESSAGES = 50;

type Text = { title: string; body: string };
export interface StoredMessage {
  id: string;
  orderId: string;
  /** The order's news, or `message` for words that the restaurant typed itself. */
  status: string;
  at: string;
  /** Only with `message`: the number that the customer's answer on WhatsApp names. */
  orderNo?: string;
  bm: Text;
  en: Text;
}
export type InboxLang = 'bm' | 'en';
export interface InboxMessage extends Text {
  id: string;
  orderId: string;
  status: string;
  at: string;
  orderNo?: string;
  unread: boolean;
}

export const inboxRef = (uid: string) => getFirestore().collection(COLLECTION).doc(uid);

/** Present once a customer started to delete the account; nothing may be kept for them after that. */
export const deletionMarker = (uid: string) => getFirestore().collection('account_deletions').doc(uid);

/** The inbox with one more message on top, for a transaction that writes other things with it. */
export function withInboxMessage(stored: FirebaseFirestore.DocumentData | undefined, message: StoredMessage) {
  const messages: StoredMessage[] = Array.isArray(stored?.messages) ? stored.messages : [];
  return { messages: [message, ...messages].slice(0, MAX_MESSAGES) };
}

/** Saves one message; the same id twice is one message, so a retried job never repeats it. */
export async function addInboxMessage(uid: string, message: Omit<StoredMessage, 'at'>, now = new Date()): Promise<void> {
  if (!uid || uid.includes('/')) return;
  const ref = inboxRef(uid);
  await getFirestore().runTransaction(async (tx) => {
    const stored = (await tx.get(ref)).data();
    // Orders outlive the account, and so does the news about them.
    if ((await tx.get(deletionMarker(uid))).exists) return;
    if (Array.isArray(stored?.messages) && stored.messages.some((entry: StoredMessage) => entry.id === message.id)) return;
    tx.set(ref, withInboxMessage(stored, { ...message, at: now.toISOString() }), { merge: true });
  });
}

/** Newest first, in the language the app is showing now. */
export async function readInbox(uid: string, lang: InboxLang): Promise<{ messages: InboxMessage[]; unread: number }> {
  const stored = (await firestoreQuota.run(() => inboxRef(uid).get())).data();
  const readAt = typeof stored?.readAt === 'string' ? stored.readAt : '';
  const messages = (Array.isArray(stored?.messages) ? stored.messages as StoredMessage[] : []).map((entry) => ({
    id: entry.id, orderId: entry.orderId, status: entry.status, at: entry.at, ...entry[lang],
    ...(entry.orderNo ? { orderNo: entry.orderNo } : {}), unread: entry.at > readAt,
  }));
  return { messages, unread: messages.filter((entry) => entry.unread).length };
}

export async function markInboxRead(uid: string, now = new Date()): Promise<void> {
  await inboxRef(uid).set({ readAt: now.toISOString() }, { merge: true });
}
