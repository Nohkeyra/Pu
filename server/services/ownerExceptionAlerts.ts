import { createHash, randomUUID } from 'node:crypto';
import { getMessaging } from 'firebase-admin/messaging';
import { getAdminApp, getFirestore, hasAdminCredentials } from '../firebaseAdmin.js';
import { firestoreQuota } from './firestoreQuota.js';

const COOLDOWN_MS = 6 * 60 * 60_000;
const signals = [
  ['invoice_outbox', 'uncertain', 'invoice_uncertain'],
  ['invoice_outbox', 'failed', 'invoice_failed'],
  ['booking_outbox', 'failed', 'booking_failed'],
] as const;

async function notifyOwner(uid: string): Promise<boolean> {
  if (!hasAdminCredentials()) return false;
  const user = (await getFirestore().collection('users').doc(uid).get()).data();
  const token = typeof user?.fcmToken === 'string' ? user.fcmToken.trim() : '';
  if (!token) return false;
  await getMessaging(getAdminApp()).send({
    token,
    notification: { title: 'Wawasan: semakan diperlukan', body: 'Terdapat tugas yang memerlukan semakan. Buka diagnostik sistem sebelum mencuba semula.' },
    data: { type: 'operational_exception', action: 'diagnostics' },
    android: { notification: { channelId: 'order_status' } },
  });
  return true;
}

/** Opt-in only, one configured owner UID; never broadcast to shared admin topics. */
export async function checkOwnerExceptions(
  uid = process.env.OPERATIONS_OWNER_UID?.trim() || '',
  now = Date.now(),
  send = notifyOwner,
): Promise<'disabled' | 'clear' | 'suppressed' | 'accepted' | 'unconfirmed'> {
  if (!uid || uid.length > 128 || uid.includes('/')) return 'disabled';
  const db = getFirestore();
  const active = await firestoreQuota.run(async () => {
    const result = await Promise.all(signals.map(async ([collection, status, label]) => {
      // A retryable invoice failure is not a terminal exception; inspect a bounded sample.
      const snap = await db.collection(collection).where('status', '==', status).limit(100).get();
      return snap.docs.some(doc => collection !== 'invoice_outbox' || status !== 'failed' || doc.data().isPermanent === true) ? label : '';
    }));
    return result.filter(Boolean).join(',');
  });
  const ref = db.collection('meta').doc('owner_exception_' + createHash('sha256').update(uid).digest('hex'));
  const claim = randomUUID();
  const decision = await db.runTransaction(async tx => {
    const prior = (await tx.get(ref)).data();
    if (!active) {
      if (prior?.signature) tx.set(ref, { signature: '', outcome: 'clear', lastAttemptAt: prior.lastAttemptAt || 0 });
      return 'clear' as const;
    }
    if (prior?.signature === active && prior.outcome === 'accepted') return 'suppressed' as const;
    if (now - Number(prior?.lastAttemptAt || 0) < COOLDOWN_MS && prior) return 'suppressed' as const;
    tx.set(ref, { signature: active, lastAttemptAt: now, outcome: 'attempting', claim });
    return 'send' as const;
  });
  if (decision !== 'send') return decision;
  let accepted = false;
  try { accepted = await send(uid); } catch { /* ambiguous provider outcome is not retried immediately */ }
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).data()?.claim === claim)
      tx.update(ref, { outcome: accepted ? 'accepted' : 'unconfirmed' });
  });
  return accepted ? 'accepted' : 'unconfirmed';
}

export function startOwnerExceptionWorker(): () => void {
  if (!process.env.OPERATIONS_OWNER_UID?.trim()) return () => {};
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void checkOwnerExceptions().catch(() => console.error('[Operations] Exception scan failed')).finally(() => { busy = false; });
  }, 15 * 60_000);
  timer.unref?.();
  return () => clearInterval(timer);
}
