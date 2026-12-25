import { randomUUID } from 'node:crypto';
import { getFirestore, sendNotificationToTopic, sendDataToTopic, type OrderData } from '../firebaseAdmin.js';
import { customerWantsStatusUpdate, resolveCustomerFcmToken, saveStatusMessage, sendOrderStatusPush } from '../emailService.js';
import { syncGoogleCalendarEvent } from '../calendarService.js';
import { firestoreQuota } from './firestoreQuota.js';

const COLLECTION = 'booking_outbox';
const kinds = ['calendar', 'admin_push', 'customer_push'] as const;
type Kind = typeof kinds[number];
const MAX_ATTEMPTS = 5;
const LEASE_MS = 5 * 60_000;

/** Call inside the same order transaction, after reads. The order version fences old jobs. */
export function enqueueCalendarRevision(tx: FirebaseFirestore.Transaction, orderId: string, previousVersion?: number): number {
  const version = (Number.isSafeInteger(previousVersion) && previousVersion! >= 0 ? previousVersion! : 0) + 1;
  tx.set(getFirestore().collection(COLLECTION).doc(`${orderId}_calendar_v${version}`), {
    orderId, kind: 'calendar', version, status: 'pending', attempts: 0, nextAttemptAt: Date.now(), createdAt: new Date().toISOString(),
  });
  return version;
}

export function enqueueBookingEffects(tx: FirebaseFirestore.Transaction, orderId: string) {
  const db = getFirestore();
  for (const kind of kinds) {
    tx.set(db.collection(COLLECTION).doc(`${orderId}_${kind}`), {
      orderId, kind, ...(kind === 'calendar' ? { version: 0 } : {}), status: 'pending', attempts: 0, nextAttemptAt: Date.now(), createdAt: new Date().toISOString(),
    });
  }
}

async function deliver(kind: Kind, order: OrderData & { id: string }): Promise<string> {
  if (kind === 'calendar') {
    const result = await syncGoogleCalendarEvent(order.id, order);
    if (!result.success) throw new Error(result.error || 'Calendar sync failed');
    return 'synced';
  }
  if (kind === 'admin_push') {
    // Anyone holding the app's public Firebase config can subscribe to a topic, so a
    // topic push carries no customer name or contact (audit M13). The app shows the rest.
    const sent = await sendNotificationToTopic(
      'new_orders', '🍽️ Tempahan Baharu Diterima!',
      `${order.quantity} pax untuk ${order.eventDate}. Rujukan: ${order.quoteNo || order.invoiceNo}. Buka app untuk butiran.`,
      { type: 'new_order', orderId: order.id, invoiceNo: String(order.quoteNo || order.invoiceNo || '') }
    );
    if (!sent) throw new Error('Admin push not confirmed by provider');
    // A shown notification does not wake the app in the background; this silent one does,
    // so the Respond widget lists the new order within seconds. Best effort only.
    void sendDataToTopic('new_orders', { type: 'widget_refresh', orderId: order.id })
      .catch(err => console.error('[Push] Widget refresh failed:', err));
    return 'provider_accepted';
  }
  // The existing customer push helper returns false for both absent token and failed send.
  // Keep that distinction honest: retry within the budget, then expose failure/absence for review.
  if (order.status && order.status !== 'pending') return 'superseded';
  const customerOrder = { ...order, invoiceNo: order.quoteNo || order.invoiceNo };
  await saveStatusMessage(customerOrder, 'pending');
  // A web-only customer has no app to push to: that is not a failure to report.
  if (!(await resolveCustomerFcmToken(order))) return 'skipped_no_token';
  // The customer turned order updates off on their Profile (audit H6).
  if (!(await customerWantsStatusUpdate(order, 'pending'))) return 'skipped_by_customer';
  if (!(await sendOrderStatusPush(customerOrder, 'pending')))
    throw new Error('Customer push not confirmed (token unavailable or send failed)');
  return 'provider_accepted';
}

export async function processBookingEffects(
  now = Date.now(),
  execute = deliver,
): Promise<number> {
  const db = getFirestore();
  const due = await firestoreQuota.run(() => db.collection(COLLECTION).where('nextAttemptAt', '<=', now).limit(12).get());
  let processed = 0;
  for (const item of due.docs) {
    const token = randomUUID();
    const claimed = await db.runTransaction(async tx => {
      const row = (await tx.get(item.ref)).data();
      if (!row || !['pending', 'processing'].includes(row.status) || typeof row.nextAttemptAt !== 'number' || row.nextAttemptAt > now) return null;
      if (row.attempts >= MAX_ATTEMPTS) {
        tx.update(item.ref, { status: 'failed', nextAttemptAt: Number.MAX_SAFE_INTEGER, lastError: 'Attempt budget exhausted', leaseToken: null });
        return null;
      }
      tx.update(item.ref, { status: 'processing', attempts: row.attempts + 1, nextAttemptAt: now + LEASE_MS, leaseToken: token });
      return { orderId: String(row.orderId), kind: row.kind as Kind, attempts: Number(row.attempts) + 1, version: Number(row.version || 0) };
    });
    if (!claimed) continue;
    let outcome: string | undefined;
    let failure: string | undefined;
    try {
      const order = (await db.collection('orders').doc(claimed.orderId).get()).data() as OrderData | undefined;
      outcome = !order || order.deletedByAdmin ||
        (claimed.kind === 'calendar' && Number(order.calendarSyncVersion || 0) !== claimed.version)
        ? 'superseded' : await execute(claimed.kind, { ...order, id: claimed.orderId });
    } catch (error) {
      failure = error instanceof Error ? error.message.slice(0, 250) : 'Provider operation failed';
    }
    await db.runTransaction(async tx => {
      const row = (await tx.get(item.ref)).data();
      if (row?.leaseToken !== token || row.status !== 'processing') return;
      // A provider call that overlapped a newer version may have written last.
      // Re-arm the newest completed/in-flight job so it reconciles the remote state.
      let latestRef: FirebaseFirestore.DocumentReference | undefined;
      let latest: FirebaseFirestore.DocumentData | undefined;
      if (claimed.kind === 'calendar' && outcome !== 'superseded') {
        const order = (await tx.get(db.collection('orders').doc(claimed.orderId))).data();
        const version = Number(order?.calendarSyncVersion || 0);
        if (version > claimed.version) {
          latestRef = db.collection(COLLECTION).doc(`${claimed.orderId}_calendar_v${version}`);
          latest = (await tx.get(latestRef)).data();
        }
      }
      if (latestRef && latest?.status === 'completed') {
        tx.update(latestRef, { status: 'pending', attempts: 0, nextAttemptAt: Date.now(), leaseToken: null });
      } else if (latestRef && latest?.status === 'processing') {
        tx.update(latestRef, { reconcileRequested: true });
      }
      const replay = row.reconcileRequested === true;
      const terminal = !replay && (!failure || claimed.attempts >= MAX_ATTEMPTS);
      tx.update(item.ref, {
        status: replay ? 'pending' : failure ? (terminal ? 'failed' : 'pending') : 'completed',
        reconcileRequested: false,
        ...(replay ? { attempts: 0 } : {}),
        outcome: outcome || null, lastError: failure || null, leaseToken: null,
        nextAttemptAt: terminal ? Number.MAX_SAFE_INTEGER : replay ? Date.now() : Date.now() + Math.min(30 * 60_000, 60_000 * 2 ** (claimed.attempts - 1)),
        updatedAt: new Date().toISOString(),
      });
    });
    processed++;
  }
  return processed;
}

export function startBookingOutboxWorker(): () => void {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void processBookingEffects().catch(error => console.error('[BookingOutbox] Worker failed:', error)).finally(() => { busy = false; });
  }, 60_000);
  timer.unref?.();
  return () => clearInterval(timer);
}

/** Explicit admin reconciliation only. Never resets completed or actively leased work. */
export async function retryFailedBookingEffect(jobId: string, actor: string, reason: string) {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(jobId) || !actor || !reason.trim() || reason.length > 500) return false;
  const db = getFirestore(), ref = db.collection(COLLECTION).doc(jobId);
  return db.runTransaction(async tx => {
    const row = (await tx.get(ref)).data();
    if (row?.status !== 'failed') return false;
    const order = (await tx.get(db.collection('orders').doc(String(row.orderId)))).data();
    if (!order || order.deletedByAdmin ||
        (row.kind === 'calendar' && Number(order.calendarSyncVersion || 0) !== Number(row.version || 0)) ||
        (row.kind === 'customer_push' && order.status !== 'pending')) return false;
    tx.update(ref, { status: 'pending', attempts: 0, leaseToken: null, nextAttemptAt: Date.now(),
      retryActor: actor, retryReason: reason.trim(), retryRequestedAt: new Date().toISOString(),
      manualRetryCount: Number(row.manualRetryCount || 0) + 1 });
    return true;
  });
}
