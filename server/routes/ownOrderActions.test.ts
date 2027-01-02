import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';

const topic = vi.hoisted(() => vi.fn(async () => 'message-id'));
const caller = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
vi.mock('../firebaseAdmin.js', async (original) => ({
  ...(await original<typeof import('../firebaseAdmin.js')>()),
  verifyCustomerIdToken: caller,
  sendNotificationToTopic: topic,
}));

import orderRoutes from './orderRoutes.js';
import { getFirestore } from '../firebaseAdmin.js';

let server: Server;
let baseUrl: string;
let seq = 0;
const ACTIONS = ['update', 'cancel', 'delete', 'poke'] as const;
const send = (action: string, orderId: string) => fetch(`${baseUrl}/api/orders/${action}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId, notes: 'baru' }),
});
const add = async (data: Record<string, unknown>) => {
  const ref = getFirestore().collection('orders').doc(`own_action_${++seq}`);
  await ref.set({ userId: 'customer_1', status: 'pending', quantity: 20, eventDate: '2099-01-06', time: '12:00', notes: 'lama', ...data });
  return ref;
};

beforeEach(async () => {
  topic.mockClear();
  caller.mockResolvedValue('customer_1');
  const app = express();
  app.use(express.json());
  app.use('/api', orderRoutes);
  await new Promise<void>((resolve) => { server = app.listen(0, () => resolve()); });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe.each(ACTIONS)('a customer action on an order: %s', (action) => {
  it('needs a signed-in customer', async () => {
    const ref = await add({});
    caller.mockResolvedValue(null);
    expect((await send(action, ref.id)).status).toBe(403);
  });

  it("refuses someone else's order and leaves it as it was", async () => {
    const ref = await add({ userId: 'other', paymentStatus: 'paid' });
    const before = (await ref.get()).data();
    expect((await send(action, ref.id)).status).toBe(403);
    expect((await ref.get()).data()).toEqual(before);
  });

  it('knows an order saved with the older owner field', async () => {
    const ref = await add({ userId: null, uid: 'customer_1', ...(action === 'delete' ? { status: 'billed', paymentStatus: 'paid' } : {}) });
    expect((await send(action, ref.id)).status).toBe(200);
  });

  it('answers 404 for an order that is not there', async () => {
    expect((await send(action, 'own_action_missing')).status).toBe(404);
  });
});

describe('an order the restaurant removed', () => {
  it.each(['update', 'cancel', 'poke'])('takes no more: %s', async (action) => {
    const ref = await add({ deletedByAdmin: true, lang: 'bm' });
    const before = (await ref.get()).data();
    const response = await send(action, ref.id);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'ORDER_REMOVED', error: 'Restoran telah membuang tempahan ini.' });
    expect((await ref.get()).data()).toEqual(before);
    expect(topic).not.toHaveBeenCalled();
  });

  it('can still be hidden by the customer', async () => {
    const ref = await add({ deletedByAdmin: true });
    expect((await send('delete', ref.id)).status).toBe(200);
    expect((await ref.get()).data()?.deletedByUser).toBe(true);
  });
});
