import { describe, it, expect, vi } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { enqueueBookingEffects, enqueueCalendarRevision, processBookingEffects, retryFailedBookingEffect } from './bookingOutbox.js';

describe('booking outbox', () => {
  it('atomically records three effects, claims once, and retains failed work', async () => {
    const db = getFirestore();
    const order = db.collection('orders').doc('outbox_test_booking');
    await db.runTransaction(async tx => {
      tx.set(order, { status: 'pending', name: 'Test' });
      enqueueBookingEffects(tx, order.id);
    });
    const jobs = db.collection('booking_outbox');
    for (const kind of ['calendar', 'admin_push', 'customer_push']) {
      expect((await jobs.doc(`${order.id}_${kind}`).get()).data()?.status).toBe('pending');
    }
    const executor = vi.fn(async (kind: string) => {
      if (kind === 'calendar') throw new Error('temporary outage');
      return 'provider_accepted';
    });
    await processBookingEffects(Date.now() + 1000, executor);
    expect(executor).toHaveBeenCalledTimes(3);
    expect((await jobs.doc(`${order.id}_calendar`).get()).data()).toMatchObject({ status: 'pending', attempts: 1 });
    expect((await jobs.doc(`${order.id}_admin_push`).get()).data()).toMatchObject({ status: 'completed', outcome: 'provider_accepted' });
    await processBookingEffects(Date.now() + 1000, executor);
    expect(executor).toHaveBeenCalledTimes(3);
  });
});

it('supersedes stale calendar jobs and retries only the latest persisted revision', async () => {
  const db = getFirestore();
  const order = db.collection('orders').doc('versioned_calendar_booking');
  await db.runTransaction(async tx => {
    const v = enqueueCalendarRevision(tx, order.id);
    tx.set(order, { status: 'approved', calendarSyncVersion: v });
  });
  await db.runTransaction(async tx => {
    const v = enqueueCalendarRevision(tx, order.id, 1);
    tx.update(order, { status: 'cancelled', calendarSyncVersion: v });
  });
  const executor = vi.fn(async () => 'synced');
  await processBookingEffects(Date.now() + 1000, executor);
  expect(executor).toHaveBeenCalledTimes(1);
  expect(executor).toHaveBeenCalledWith('calendar', expect.objectContaining({ status: 'cancelled', calendarSyncVersion: 2 }));
  expect((await db.collection('booking_outbox').doc(order.id + '_calendar_v1').get()).data()?.outcome).toBe('superseded');
});

it('allows an audited retry only for a failed current revision', async () => {
  const db = getFirestore();
  const ref = db.collection('orders').doc('retry_calendar_order');
  await ref.set({ status: 'approved', calendarSyncVersion: 2 });
  const job = db.collection('booking_outbox').doc('retry_calendar_job');
  await job.set({ orderId: ref.id, kind: 'calendar', version: 1, status: 'failed' });
  expect(await retryFailedBookingEffect(job.id, 'admin', 'checked provider')).toBe(false);
  await job.update({ version: 2 });
  expect(await retryFailedBookingEffect(job.id, 'admin', 'checked provider')).toBe(true);
  expect((await job.get()).data()).toMatchObject({ status: 'pending', attempts: 0, retryActor: 'admin', manualRetryCount: 1 });
  expect(await retryFailedBookingEffect(job.id, 'admin', 'again')).toBe(false);
  await job.delete();
});

it('completes a customer push as skipped when the customer has no app, instead of failing it', async () => {
  const db = getFirestore();
  const order = db.collection('orders').doc('outbox_web_only_customer');
  await order.set({ status: 'pending', name: 'Pelanggan Web' });
  const job = db.collection('booking_outbox').doc(`${order.id}_customer_push`);
  await job.set({ orderId: order.id, kind: 'customer_push', status: 'pending', attempts: 0, nextAttemptAt: 0 });
  await processBookingEffects(Date.now() + 1000);
  expect((await job.get()).data()).toMatchObject({ status: 'completed', outcome: 'skipped_no_token', lastError: null });
});
