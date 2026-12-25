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
interface StoredMessage {
  id: string;
  orderId: string;
  status: string;
  at: string;
  bm: Text;
  en: Text;
}
export type InboxLang = 'bm' | 'en';
export interface InboxMessage extends Text {
  id: string;
  orderId: string;
  status: string;
  at: string;
  unread: boolean;
}

/** Saves one message; the same id twice is one message, so a retried job never repeats it. */
export async function addInboxMessage(uid: string, message: Omit<StoredMessage, 'at'>, now = new Date()): Promise<void> {
  if (!uid || uid.includes('/')) return;
  const db = getFirestore();
  const ref = db.collection(COLLECTION).doc(uid);
  await db.runTransaction(async (tx) => {
    const stored = (await tx.get(ref)).data();
    const messages: StoredMessage[] = Array.isArray(stored?.messages) ? stored.messages : [];
    if (messages.some((entry) => entry.id === message.id)) return;
    tx.set(ref, { messages: [{ ...message, at: now.toISOString() }, ...messages].slice(0, MAX_MESSAGES) }, { merge: true });
  });
}

/** Newest first, in the language the app is showing now. */
export async function readInbox(uid: string, lang: InboxLang): Promise<{ messages: InboxMessage[]; unread: number }> {
  const stored = (await firestoreQuota.run(() => getFirestore().collection(COLLECTION).doc(uid).get())).data();
  const readAt = typeof stored?.readAt === 'string' ? stored.readAt : '';
  const messages = (Array.isArray(stored?.messages) ? stored.messages as StoredMessage[] : []).map((entry) => ({
    id: entry.id, orderId: entry.orderId, status: entry.status, at: entry.at, ...entry[lang], unread: entry.at > readAt,
  }));
  return { messages, unread: messages.filter((entry) => entry.unread).length };
}

export async function markInboxRead(uid: string, now = new Date()): Promise<void> {
  await getFirestore().collection(COLLECTION).doc(uid).set({ readAt: now.toISOString() }, { merge: true });
}
