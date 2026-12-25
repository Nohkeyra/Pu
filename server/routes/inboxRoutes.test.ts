import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';

const session = vi.hoisted(() => ({ uid: null as string | null }));
vi.mock('../firebaseAdmin.js', async (original) => ({
  ...(await original<typeof import('../firebaseAdmin.js')>()),
  verifyCustomerIdToken: async () => session.uid,
}));

import inboxRoutes from './inboxRoutes.js';
import { getFirestore } from '../firebaseAdmin.js';
import { saveStatusMessage } from '../emailService.js';
import { addInboxMessage } from '../services/customerInbox.js';
import { deleteCustomerData } from '../services/accountDeletion.js';

let server: Server;
let baseUrl: string;
const inbox = async (lang = 'bm') => (await fetch(`${baseUrl}/api/inbox?lang=${lang}`)).json();
const text = (title: string) => ({ title, body: title });

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', inboxRoutes);
  await new Promise<void>((resolve) => { server = app.listen(0, () => resolve()); });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => { session.uid = null; });

it('is closed to anyone who is not signed in', async () => {
  expect((await fetch(`${baseUrl}/api/inbox`)).status).toBe(401);
  expect((await fetch(`${baseUrl}/api/inbox/read`, { method: 'POST' })).status).toBe(401);
});

it('keeps status news for its own customer, in the language of the app, until it is read', async () => {
  session.uid = 'inbox_a';
  const order = { id: 'order-1', userId: 'inbox_a', invoiceNo: 'QT260001', lang: 'bm' };
  await saveStatusMessage(order, 'pending');
  await saveStatusMessage(order, 'pending');
  await saveStatusMessage(order, 'approved', 'cancel_requested');
  await saveStatusMessage({ ...order, rejectionReasonCode: 'full' }, 'rejected');

  const bm = await inbox();
  expect(bm.messages.map((message: { status: string }) => message.status)).toEqual(['rejected', 'cancel_declined', 'pending']);
  expect(bm.messages[1]).toMatchObject({ orderId: 'order-1', title: 'Tempahan anda diteruskan', unread: true });
  expect(bm.unread).toBe(3);
  expect((await inbox('en')).messages[1].title).toBe('Your order is going ahead');

  expect((await fetch(`${baseUrl}/api/inbox/read`, { method: 'POST' })).status).toBe(200);
  expect((await inbox()).unread).toBe(0);

  session.uid = 'inbox_b';
  expect(await inbox()).toMatchObject({ messages: [], unread: 0 });
});

it('keeps the latest 50 messages, and nothing once the account is deleted', async () => {
  session.uid = 'inbox_c';
  for (let index = 0; index < 55; index++) {
    await addInboxMessage('inbox_c', { id: `m${index}`, orderId: 'o', status: 'approved', bm: text(`b${index}`), en: text(`e${index}`) });
  }
  const { messages } = await inbox();
  expect(messages).toHaveLength(50);
  expect(messages[0].title).toBe('b54');

  await deleteCustomerData('inbox_c', async () => {});
  expect((await getFirestore().collection('customer_inbox').doc('inbox_c').get()).exists).toBe(false);
});
