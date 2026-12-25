import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';

const topic = vi.hoisted(() => vi.fn<(...message: unknown[]) => Promise<string>>(async () => 'message-id'));
vi.mock('../firebaseAdmin.js', async (original) => ({
  ...(await original<typeof import('../firebaseAdmin.js')>()),
  verifyCustomerIdToken: async () => 'customer_1',
  sendNotificationToTopic: topic,
}));

import orderRoutes from './orderRoutes.js';
import { getFirestore } from '../firebaseAdmin.js';

let server: Server;
let baseUrl: string;
const remind = (orderId: string) => fetch(`${baseUrl}/api/orders/poke`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }),
});

beforeEach(async () => {
  topic.mockClear();
  const app = express();
  app.use(express.json());
  app.use('/api', orderRoutes);
  await new Promise<void>((resolve) => { server = app.listen(0, () => resolve()); });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));

it('sends the admins one notification without personal details, then waits three hours', async () => {
  const ref = getFirestore().collection('orders').doc('reminder_1');
  await ref.set({ userId: 'customer_1', name: 'Siti Aminah', email: 'siti@example.invalid', status: 'pending', quoteNo: 'QT260040', lang: 'bm' });

  expect((await remind('reminder_1')).status).toBe(200);
  expect(topic).toHaveBeenCalledTimes(1);
  expect(topic.mock.calls[0]).toEqual(['new_orders', 'Pelanggan mengingatkan',
    'Tempahan QT260040 masih menunggu jawapan. Status: Menunggu.',
    { type: 'customer_reminder', orderId: 'reminder_1', invoiceNo: 'QT260040' }]);

  const again = await remind('reminder_1');
  expect(again.status).toBe(429);
  expect((await again.json()).code).toBe('REMINDED_ALREADY');
  expect(topic).toHaveBeenCalledTimes(1);

  await ref.update({ lastPokedAt: new Date(Date.now() - 4 * 3_600_000) });
  expect((await remind('reminder_1')).status).toBe(200);
  expect(topic).toHaveBeenCalledTimes(2);
});

it("does not remind about someone else's order", async () => {
  await getFirestore().collection('orders').doc('reminder_2').set({ userId: 'other', status: 'pending' });
  expect((await remind('reminder_2')).status).toBe(403);
  expect(topic).not.toHaveBeenCalled();
});
