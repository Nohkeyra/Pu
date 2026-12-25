import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';
import orderRoutes from './orderRoutes.js';
import { signAdminJwt } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import * as firebaseAdminModule from '../firebaseAdmin.js';

const originalEnv = { ...process.env };
let server: Server;
let baseUrl: string;
let adminToken: string;
let seq = 0;

const event = { userId: 'customer_1', eventDate: '2027-01-12', time: '12:30', email: 'customer@example.invalid', invoiceNo: 'RW260001' };
const orders = () => getFirestore().collection('orders');
const add = async (data: Record<string, unknown>) => {
  const id = `cancel_test_${++seq}_${Date.now()}`;
  await orders().doc(id).set({ ...event, ...data });
  return id;
};
const read = async (id: string) => (await orders().doc(id).get()).data() as Record<string, unknown>;
const post = (path: string, body: unknown, token: string, method = 'POST') => fetch(`${baseUrl}${path}`, {
  method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
});
const ask = (orderId: string) => post('/api/orders/cancel', { orderId, lang: 'bm' }, 'customer');
const answer = (orderId: string, body: unknown) => post(`/api/admin/orders/${orderId}/status`, body, adminToken, 'PATCH');

beforeEach(async () => {
  process.env = { ...originalEnv, ADMIN_JWT_SECRET: 'test-cancel-jwt-secret', ADMIN_EMAILS: 'admin@wawasan.test' };
  vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('customer_1');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-10T09:00:00+08:00'));
  adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });
  const app = express();
  app.use(express.json());
  app.use('/api', orderRoutes);
  await new Promise<void>((resolve) => { server = app.listen(0, () => resolve()); });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterEach(async () => {
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
  vi.useRealTimers();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('a customer asks to cancel', () => {
  it.each(['pending', 'approved', 'billed'])('only records the request on a %s order, and remembers the status', async (status) => {
    const id = await add({ status });
    expect((await ask(id)).status).toBe(200);
    expect(await read(id)).toMatchObject({ status: 'cancel_requested', statusBeforeCancel: status });
  });

  it('refuses inside the last 10 hours and tells the customer to phone', async () => {
    const id = await add({ status: 'approved' });
    vi.setSystemTime(new Date('2027-01-12T02:31:00+08:00'));
    const response = await ask(id);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'CANCEL_TOO_LATE', error: expect.stringContaining('10') });
    expect((await read(id)).status).toBe('approved');
  });

  it('refuses once the food is on its way', async () => {
    const id = await add({ status: 'approved', deliveryStage: 'on_the_way' });
    const response = await ask(id);
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe('CANCEL_ON_THE_WAY');
  });

  it("never touches another customer's order", async () => {
    const id = await add({ status: 'approved', userId: 'someone_else' });
    expect((await ask(id)).status).toBe(403);
    expect((await read(id)).status).toBe('approved');
  });
});

describe('the admin answers', () => {
  it.each(['pending', 'approved', 'billed'])('keeping the order puts it back to %s, with no new invoice', async (status) => {
    const id = await add({ status, ...(status === 'billed' ? { billedAt: '2027-01-02T00:00:00.000Z' } : {}) });
    await ask(id);
    const response = await answer(id, { status: 'approved' });
    expect(response.status).toBe(200);
    expect((await response.json()).status).toBe(status);
    const saved = await read(id);
    expect(saved.status).toBe(status);
    expect(saved.statusBeforeCancel ?? null).toBeNull();
    expect(saved.invoiceNo).toBe('RW260001');
    expect(saved.invoiceDeliveryStatus).toBeUndefined();
  });

  it('cancels with the charge the admin typed, and keeps the invoice number', async () => {
    const id = await add({ status: 'cancel_requested', statusBeforeCancel: 'approved' });
    expect((await answer(id, { status: 'cancelled', cancellationCharge: 150.5 })).status).toBe(200);
    expect(await read(id)).toMatchObject({ status: 'cancelled', cancellationCharge: 150.5, invoiceNo: 'RW260001' });
  });

  it('cancels without a charge', async () => {
    const id = await add({ status: 'approved' });
    expect((await answer(id, { status: 'cancelled' })).status).toBe(200);
    const saved = await read(id);
    expect(saved.status).toBe('cancelled');
    expect(saved.cancellationCharge).toBeUndefined();
  });

  it.each([
    ['a negative charge', { status: 'cancelled', cancellationCharge: -1 }],
    ['a charge in text', { status: 'cancelled', cancellationCharge: '150' }],
    ['a charge on an order that goes on', { status: 'approved', cancellationCharge: 150 }],
  ])('refuses %s', async (_name, body) => {
    const id = await add({ status: 'cancel_requested', statusBeforeCancel: 'approved' });
    expect((await answer(id, body)).status).toBe(400);
    expect((await read(id)).status).toBe('cancel_requested');
  });
});
