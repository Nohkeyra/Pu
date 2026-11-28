import { describe, it, expect, vi } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { enqueueBookingEffects, enqueueCalendarRevision, processBookingEffects } from './bookingOutbox.js';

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
