import { describe, it, expect, vi } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { enqueueBookingEffects, processBookingEffects } from './bookingOutbox.js';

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
