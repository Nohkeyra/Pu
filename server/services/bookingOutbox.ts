import { randomUUID } from 'node:crypto';
import { getFirestore, sendNotificationToTopic, type OrderData } from '../firebaseAdmin.js';
import { sendOrderStatusPush } from '../emailService.js';
import { syncGoogleCalendarEvent } from '../calendarService.js';
import { firestoreQuota } from './firestoreQuota.js';

const COLLECTION = 'booking_outbox';
const kinds = ['calendar', 'admin_push', 'customer_push'] as const;
type Kind = typeof kinds[number];
const MAX_ATTEMPTS = 5;
const LEASE_MS = 5 * 60_000;

export function enqueueBookingEffects(tx: FirebaseFirestore.Transaction, orderId: string) {
  const db = getFirestore();
  for (const kind of kinds) {
    tx.set(db.collection(COLLECTION).doc(`${orderId}_${kind}`), {
      orderId, kind, status: 'pending', attempts: 0, nextAttemptAt: Date.now(), createdAt: new Date().toISOString(),
    });
  }
}

async function deliver(kind: Kind, order: OrderData & { id: string }): Promise<string> {
  if (kind === 'calendar') {
    const result = await syncGoogleCalendarEvent(order.id);
    if (!result.success) throw new Error(result.error || 'Calendar sync failed');
    return 'synced';
  }
  if (kind === 'admin_push') {
    const sent = await sendNotificationToTopic(
      'new_orders', '🍽️ Tempahan Baharu Diterima!',
      `Tempahan daripada ${order.name || 'Pelanggan'} (${order.quantity} pax) untuk ${order.eventDate}. No. Invois: ${order.quoteNo || order.invoiceNo}`,
      { type: 'new_order', orderId: order.id, invoiceNo: String(order.quoteNo || order.invoiceNo || ''), customerName: String(order.name || '') }
    );
    if (!sent) throw new Error('Admin push not confirmed by provider');
    return 'provider_accepted';
  }
  // The existing customer push helper returns false for both absent token and failed send.
  // Keep that distinction honest: retry within the budget, then expose failure/absence for review.
  if (order.status && order.status !== 'pending') return 'superseded';
  if (!(await sendOrderStatusPush({ ...order, invoiceNo: order.quoteNo || order.invoiceNo }, 'pending')))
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
      return { orderId: String(row.orderId), kind: row.kind as Kind, attempts: Number(row.attempts) + 1 };
    });
    if (!claimed) continue;
    let outcome: string | undefined;
    let failure: string | undefined;
    try {
      const order = (await db.collection('orders').doc(claimed.orderId).get()).data() as OrderData | undefined;
      outcome = !order || order.deletedByAdmin ? 'superseded' : await execute(claimed.kind, { ...order, id: claimed.orderId });
    } catch (error) {
      failure = error instanceof Error ? error.message.slice(0, 250) : 'Provider operation failed';
    }
    await db.runTransaction(async tx => {
      const row = (await tx.get(item.ref)).data();
      if (row?.leaseToken !== token || row.status !== 'processing') return;
      const terminal = !failure || claimed.attempts >= MAX_ATTEMPTS;
      tx.update(item.ref, {
        status: failure ? (terminal ? 'failed' : 'pending') : 'completed',
        outcome: outcome || null, lastError: failure || null, leaseToken: null,
        nextAttemptAt: terminal ? Number.MAX_SAFE_INTEGER : Date.now() + Math.min(30 * 60_000, 60_000 * 2 ** (claimed.attempts - 1)),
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
