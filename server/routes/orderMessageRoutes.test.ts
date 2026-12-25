import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';

const send = vi.hoisted(() => vi.fn<(message: Record<string, any>) => Promise<string>>(async () => 'message-id'));
const session = vi.hoisted(() => ({ uid: null as string | null }));
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ send }) }));
vi.mock('../firebaseAdmin.js', async (original) => ({
  ...(await original<typeof import('../firebaseAdmin.js')>()),
  hasAdminCredentials: () => true,
  getAdminApp: () => ({}),
  verifyFirebaseIdToken: async () => null,
  verifyCustomerIdToken: async () => session.uid,
}));

import inboxRoutes from './inboxRoutes.js';
import orderMessageRoutes from './orderMessageRoutes.js';
import { signAdminJwt } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import { saveStatusMessage } from '../emailService.js';
import { deleteCustomerData } from '../services/accountDeletion.js';
import { ORDER_MESSAGE_MAX_LENGTH } from '../../src/lib/orderMessages.js';

const TEXT = '  Boleh kami hantar <b>jam 11</b> pagi?\nTerima kasih & maaf 🙏 ';
let server: Server;
let baseUrl: string;
let admin: Record<string, string>;
let orders = 0;
const adminToken = (uid: string) => ({ Authorization: `Bearer ${signAdminJwt({ uid, email: 'admin@example.invalid' })}` });

const post = (orderId: string, body: object, headers: Record<string, string> = admin) =>
  fetch(`${baseUrl}/api/admin/orders/${orderId}/messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
const read = async (orderId: string) => (await fetch(`${baseUrl}/api/admin/orders/${orderId}/messages`, { headers: admin })).json();
const inboxOf = async (uid: string, lang = 'bm') => {
  session.uid = uid;
  return (await fetch(`${baseUrl}/api/inbox?lang=${lang}`)).json();
};
/** One order of its own customer, who has a phone unless [device] is null. */
async function book(extra: object = {}, device: object | null = { fcmToken: 'customer-device-token' }) {
  const id = `message_order_${++orders}`;
  const uid = `message_customer_${orders}`;
  const order = { userId: uid, name: 'Siti Contoh', to: 'Syarikat Contoh', invoiceNo: 'QT 2026-00001', status: 'approved', lang: 'bm', ...extra };
  await getFirestore().collection('orders').doc(id).set(order);
  if (device) await getFirestore().collection('users').doc(uid).set(device);
  return { id, uid, order };
}

beforeAll(async () => {
  vi.stubEnv('ADMIN_EMAILS', 'admin@example.invalid');
  admin = adminToken('admin-test');
  const app = express();
  app.use(express.json());
  app.use('/api', inboxRoutes);
  app.use('/api', orderMessageRoutes);
  await new Promise<void>((resolve) => { server = app.listen(0, () => resolve()); });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
beforeEach(() => { send.mockClear(); session.uid = null; });

it('is closed to everyone but an admin', async () => {
  const { id, uid } = await book();
  for (const headers of [{}, { Authorization: 'Bearer customer-token' }] as Record<string, string>[]) {
    expect((await post(id, { text: TEXT, idempotencyKey: 'key-closed' }, headers)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/admin/orders/${id}/messages`, { headers })).status).toBe(401);
  }
  expect((await inboxOf(uid)).messages).toEqual([]);
  expect(send).not.toHaveBeenCalled();
});

it('puts the words exactly as typed on the phone and in the inbox, in every language', async () => {
  const { id, uid, order } = await book();
  const response = await post(id, { text: TEXT, idempotencyKey: 'key-exact' });
  expect(response.status).toBe(200);
  expect((await response.json()).message).toMatchObject({ text: TEXT, notification: 'sent' });

  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toMatchObject({
    token: 'customer-device-token',
    notification: { title: 'Mesej daripada restoran', body: TEXT },
    // Apps from before this feature know this type, so they show it and open the order.
    data: { type: 'order_status', status: 'message', orderId: id },
  });

  const bm = await inboxOf(uid);
  expect(bm.unread).toBe(1);
  expect(bm.messages[0]).toMatchObject({ orderId: id, status: 'message', title: 'Mesej daripada restoran', body: TEXT, orderNo: 'QT 2026-00001', unread: true });
  expect((await inboxOf(uid, 'en')).messages[0]).toMatchObject({ title: 'Message from the restaurant', body: TEXT });

  expect(await read(id)).toMatchObject({
    recipient: { name: 'Siti Contoh', company: 'Syarikat Contoh', hasAppAccount: true },
    messages: [{ text: TEXT, notification: 'sent' }],
  });
  expect((await getFirestore().collection('orders').doc(id).get()).data()).toEqual(order);
});

it('hands PakHub the words as data, which it draws itself', async () => {
  const { id } = await book({ lang: 'en' }, { fcmToken: 'pakhub-device-token', fcmApp: 'pakhub' });
  await post(id, { text: TEXT, idempotencyKey: 'key-pakhub' });
  expect(send.mock.calls[0][0].notification).toBeUndefined();
  expect(send.mock.calls[0][0].data).toMatchObject({ title: 'Message from the restaurant', body: TEXT, status: 'message' });
});

it('sends once when the same message arrives again, also at the same moment', async () => {
  const { id, uid } = await book();
  const body = { text: TEXT, idempotencyKey: 'key-twice' };
  const answers = await Promise.all([post(id, body), post(id, body)]);
  expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
  const again = await post(id, body);
  expect((await again.json()).message.notification).toBe('sent');
  expect(send).toHaveBeenCalledTimes(1);
  expect((await inboxOf(uid)).messages).toHaveLength(1);
  expect((await read(id)).messages).toHaveLength(1);

  const other = await post(id, { ...body, text: 'Lain' });
  expect(other.status).toBe(409);
  expect((await other.json()).code).toBe('KEY_REUSED');

  // The same words may be sent again on purpose.
  expect((await post(id, { ...body, idempotencyKey: 'key-on-purpose' })).status).toBe(200);
  expect((await read(id)).messages).toHaveLength(2);
});

it('says when the message is only in the inbox', async () => {
  const quiet = await book({}, null);
  expect((await (await post(quiet.id, { text: 'Salam', idempotencyKey: 'key-quiet' })).json()).message.notification).toBe('saved');
  expect(send).not.toHaveBeenCalled();

  const gone = await book();
  send.mockRejectedValueOnce(Object.assign(new Error('gone'), { code: 'messaging/registration-token-not-registered' }));
  expect((await (await post(gone.id, { text: 'Salam', idempotencyKey: 'key-gone' })).json()).message.notification).toBe('saved');
  expect((await inboxOf(gone.uid)).messages).toHaveLength(1);
  expect((await read(gone.id)).messages[0].notification).toBe('saved');
});

it('refuses an order without an app account, a deleted account and a deleted order', async () => {
  const guest = await book({ userId: null });
  const left = await book();
  await deleteCustomerData(left.uid, async () => {});
  for (const { id } of [guest, left]) {
    const answer = await post(id, { text: 'Salam', idempotencyKey: 'key-refused' });
    expect(answer.status).toBe(409);
    expect((await answer.json()).code).toBe('NO_APP_ACCOUNT');
    expect(await read(id)).toMatchObject({ recipient: { hasAppAccount: false }, messages: [] });
  }
  const removed = await book({ deletedByAdmin: true });
  expect((await post(removed.id, { text: 'Salam', idempotencyKey: 'key-refused' })).status).toBe(404);
  expect((await post('no_such_order', { text: 'Salam', idempotencyKey: 'key-refused' })).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});

it('never takes the recipient from the request', async () => {
  const { id, uid } = await book();
  const stranger = await book();
  await post(id, { text: 'Salam', idempotencyKey: 'key-recipient', uid: stranger.uid, userId: stranger.uid, email: 'x@example.invalid' });
  expect((await inboxOf(stranger.uid)).messages).toEqual([]);
  expect((await inboxOf(uid)).messages).toHaveLength(1);
});

it.each([
  ['nothing', {}], ['spaces', { text: ' \n ' }], ['an object', { text: { $ne: 1 } }],
  ['too much', { text: 'a'.repeat(ORDER_MESSAGE_MAX_LENGTH + 1) }], ['no key', { text: 'Salam', idempotencyKey: undefined }],
])('refuses %s', async (_name, body) => {
  const { id } = await book();
  expect((await post(id, { idempotencyKey: 'key-invalid', ...body })).status).toBe(400);
});

it('forgets the messages with the account, and later news does not bring the inbox back', async () => {
  const { id, uid } = await book();
  await post(id, { text: 'Salam', idempotencyKey: 'key-forget' });
  await deleteCustomerData(uid, async () => {});
  expect((await read(id)).messages).toEqual([]);
  await saveStatusMessage({ id, userId: uid, lang: 'bm' }, 'delivered');
  expect((await getFirestore().collection('customer_inbox').doc(uid).get()).exists).toBe(false);
});

it('never writes the words to the log', async () => {
  const logs = (['log', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  const { id } = await book();
  send.mockRejectedValueOnce(new Error('RAHSIA-DALAM-RALAT'));
  await post(id, { text: 'RAHSIA-PELANGGAN', idempotencyKey: 'key-log-1' });
  await post(id, { text: 'RAHSIA-PELANGGAN', idempotencyKey: 'key-log-2' });
  const written = JSON.stringify(logs.map((log) => log.mock.calls.map((call) => call.map(String))));
  logs.forEach((log) => log.mockRestore());
  expect(written).toContain('StatusNotify');
  expect(written).not.toContain('RAHSIA');
});

it('stops an account that sends too many', async () => {
  const { id } = await book();
  const headers = adminToken('admin-busy');
  for (let index = 0; index < 30; index++) await post(id, {}, headers);
  const answer = await post(id, { text: 'Salam', idempotencyKey: 'key-many' }, headers);
  expect(answer.status).toBe(429);
  expect((await answer.json()).code).toBe('TOO_MANY_MESSAGES');
});
