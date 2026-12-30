import { createHash, randomUUID } from 'node:crypto';
import { getMessaging } from 'firebase-admin/messaging';
import { getAdminApp, getFirestore, hasAdminCredentials, resolveAdminAlertUids } from '../firebaseAdmin.js';
import { firestoreQuota } from './firestoreQuota.js';

const COOLDOWN_MS = 6 * 60 * 60_000;
const signals = [
  ['invoice_outbox', 'uncertain', 'invoice_uncertain'],
  ['invoice_outbox', 'failed', 'invoice_failed'],
  ['booking_outbox', 'failed', 'booking_failed'],
] as const;

const REVIEW = { title: 'Wawasan: semakan diperlukan', body: 'Terdapat tugas yang memerlukan semakan. Buka diagnostik sistem sebelum mencuba semula.' };

/** To one admin's own phone, never a shared topic. */
export async function notifyOwner(uid: string, message = REVIEW): Promise<boolean> {
  if (!hasAdminCredentials()) return false;
  const user = (await getFirestore().collection('users').doc(uid).get()).data();
  const token = typeof user?.fcmToken === 'string' ? user.fcmToken.trim() : '';
  if (!token) return false;
  await getMessaging(getAdminApp()).send({
    token,
    notification: message,
    data: { type: 'operational_exception', action: 'diagnostics' },
    android: { notification: { channelId: 'order_status' } },
  });
  return true;
}

/** One owner UID at a time; never broadcast to shared admin topics. */
export async function checkOwnerExceptions(
  uid = process.env.OPERATIONS_OWNER_UID?.trim() || '',
  now = Date.now(),
  send: (uid: string) => Promise<boolean> = notifyOwner,
): Promise<'disabled' | 'clear' | 'suppressed' | 'accepted' | 'unconfirmed'> {
  if (!uid || uid.length > 128 || uid.includes('/')) return 'disabled';
  const db = getFirestore();
  // The signature names the failed jobs themselves, so a new failure alerts again
  // even when an older one with the same label is still open.
  const active = await firestoreQuota.run(async () => {
    const result = await Promise.all(signals.map(async ([collection, status, label]) => {
      // A retryable invoice failure is not a terminal exception; inspect a bounded sample.
      const snap = await db.collection(collection).where('status', '==', status).limit(100).get();
      return snap.docs
        // Failures that already reached the admins by name are not repeated in general words.
        .filter(doc => collection !== 'invoice_outbox' || (!doc.data().adminAlertedAt && (status !== 'failed' || doc.data().isPermanent === true)))
        .map(doc => `${label}:${doc.id}`);
    }));
    const ids = result.flat().sort();
    return ids.length ? createHash('sha256').update(ids.join('\n')).digest('hex') : '';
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

/** OPERATIONS_OWNER_UID when set; otherwise the verified accounts of ADMIN_EMAILS. */
export async function ownerAlertRecipients(resolveAdmins = resolveAdminAlertUids): Promise<string[]> {
  const configured = process.env.OPERATIONS_OWNER_UID?.trim();
  if (configured) return [configured];
  return resolveAdmins();
}

export function startOwnerExceptionWorker(): () => void {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void (async () => {
      for (const uid of await ownerAlertRecipients()) await checkOwnerExceptions(uid);
    })().catch(() => console.error('[Operations] Exception scan failed')).finally(() => { busy = false; });
  }, 15 * 60_000);
  timer.unref?.();
  return () => clearInterval(timer);
}
