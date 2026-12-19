import { describe, expect, it, vi } from 'vitest';

const pushes = vi.hoisted(() => ({ topic: vi.fn().mockResolvedValue(true), data: vi.fn().mockResolvedValue(true) }));
vi.mock('../firebaseAdmin.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../firebaseAdmin.js')>()),
  sendNotificationToTopic: pushes.topic,
  sendDataToTopic: pushes.data,
}));

import { getFirestore } from '../firebaseAdmin.js';
import { processBookingEffects } from './bookingOutbox.js';

// Audit M13: anyone with the app's public Firebase config can subscribe to a topic.
describe('new order topic push', () => {
  it('carries no customer name, contact or email', async () => {
    const db = getFirestore();
    const order = db.collection('orders').doc('topic_privacy_order');
    await order.set({
      status: 'pending', name: 'Siti Aminah', contact: '0123456789', email: 'siti@example.com',
      quantity: 40, eventDate: '2026-12-22', quoteNo: 'QT260040',
    });
    await db.collection('booking_outbox').doc(`${order.id}_admin_push`)
      .set({ orderId: order.id, kind: 'admin_push', status: 'pending', attempts: 0, nextAttemptAt: 0 });
    await processBookingEffects(Date.now() + 1000);

    expect(pushes.topic).toHaveBeenCalledTimes(1);
    const [topic, title, body, data] = pushes.topic.mock.calls[0];
    expect(topic).toBe('new_orders');
    const everything = JSON.stringify([title, body, data]);
    expect(everything).toContain('40 pax');
    expect(everything).toContain('QT260040');
    for (const personal of ['Siti', '0123456789', 'siti@example.com']) expect(everything).not.toContain(personal);
    expect(data).toEqual({ type: 'new_order', orderId: order.id, invoiceNo: 'QT260040' });
  });
});
