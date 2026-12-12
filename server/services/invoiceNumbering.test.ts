import { afterAll, beforeAll, expect, it } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import orderRoutes from '../routes/orderRoutes';
import invoiceRoutes from '../routes/invoiceRoutes';
import widgetRoutes from '../routes/widgetRoutes';
import { getFirestore } from '../firebaseAdmin';
import { signAdminJwt } from '../adminAuth';
import { invoiceQueue } from './invoiceQueue';
import { commitAdminOrderMutation } from './orderMutations';
import { hasIssuedInvoice } from '../../src/lib/invoiceBatch';
import { malaysiaYear } from '../../src/lib/invoiceNumber';

// Owner rule (2026-12-12): an RW number is given only when an invoice is issued.
// Individual billing issues one; an order held for a consolidated invoice gets its
// number from the consolidated page. One order, one invoice.

const db = getFirestore();
let server: Server;
let base: string;
const originalSecret = process.env.ADMIN_JWT_SECRET;
const originalAdminEmails = process.env.ADMIN_EMAILS;
const headers = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${signAdminJwt({ uid: 'numbering_admin' })}`,
});
const counter = async () => Number((await db.collection('meta').doc('individualInvoiceCounter').get()).data()?.count ?? 0);
const order = async (id: string) => (await db.collection('orders').doc(id).get()).data()!;
const seed = (id: string, extra: Record<string, unknown> = {}) =>
  db.collection('orders').doc(id).set({
    status: 'pending', quantity: 10, meals: ['lunch'], name: 'Numbering PIC', to: 'Numbering client',
    billingAddress: 'Numbering address', email: 'numbering@example.com', invoiceNo: `QT NUM-${id}`,
    eventDate: '2026-12-20', delivery: 'self_pickup', ...extra,
  });
const bill = (id: string, extra: Record<string, unknown> = {}) =>
  commitAdminOrderMutation(db.collection('orders').doc(id), {
    status: 'billed', prices: { lunch: 15 }, totalAmount: 150, ...extra,
  }, { actor: 'numbering_admin' });

beforeAll(async () => {
  invoiceQueue.service.stopBackgroundWorker();
  process.env.ADMIN_JWT_SECRET = 'isolated-numbering-secret';
  process.env.ADMIN_EMAILS = 'admin@wawasan.test';
  const app = express();
  app.use(express.json());
  for (const routes of [orderRoutes, invoiceRoutes, widgetRoutes]) app.use('/api', routes);
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test server address');
  base = `http://127.0.0.1:${address.port}/api`;
});
afterAll(async () => {
  invoiceQueue.service.stopBackgroundWorker();
  if (originalSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
  else process.env.ADMIN_JWT_SECRET = originalSecret;
  if (originalAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = originalAdminEmails;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

it('approving an order keeps its quotation number and uses no RW number', async () => {
  await seed('num_approve');
  const before = await counter();
  const outcome = await commitAdminOrderMutation(db.collection('orders').doc('num_approve'), { status: 'approved' });
  expect('error' in outcome).toBe(false);
  expect((await order('num_approve')).invoiceNo).toBe('QT NUM-num_approve');
  expect((await order('num_approve')).officialInvoiceNo).toBeUndefined();
  expect(await counter()).toBe(before);
});

it('billing an individual order issues one RW invoice with its document', async () => {
  await seed('num_individual', { status: 'approved' });
  const before = await counter();
  const outcome = await bill('num_individual');
  expect('error' in outcome).toBe(false);
  const saved = await order('num_individual');
  expect(saved.invoiceNo).toMatch(/^RW\d{6}$/);
  expect(saved.officialInvoiceNo).toBe(saved.invoiceNo);
  expect(saved.quoteNo).toBe('QT NUM-num_individual');
  expect(saved.invoiceDocumentId).toBeTruthy();
  expect(await counter()).toBe(before + 1);
});

it('billing an order held for consolidation records prices only: no RW, no document, no email', async () => {
  await seed('num_held');
  const before = await counter();
  expect('error' in (await bill('num_held', { billingMode: 'consolidated' }))).toBe(false);
  const saved = await order('num_held');
  expect(saved.status).toBe('billed');
  expect(saved.totalAmount).toBe(150);
  expect(saved.billingMode).toBe('consolidated');
  expect(saved.invoiceNo).toBe('QT NUM-num_held');
  expect(saved.officialInvoiceNo).toBeUndefined();
  expect(saved.invoiceDocumentId).toBeUndefined();
  expect(saved.invoiceDeliveryStatus).toBeUndefined();
  expect(hasIssuedInvoice(saved)).toBe(false);
  expect(await counter()).toBe(before);
  const queued = await commitAdminOrderMutation(db.collection('orders').doc('num_held'), { status: 'billed' }, { queueInvoice: true });
  expect('error' in queued && queued.error).toMatch(/consolidated invoice/);
});

it('a held order can still be invoiced on its own, which issues its RW invoice then', async () => {
  await seed('num_switch');
  await bill('num_switch', { billingMode: 'consolidated' });
  expect('error' in (await commitAdminOrderMutation(db.collection('orders').doc('num_switch'),
    { status: 'billed', billingMode: 'individual' }, { actor: 'numbering_admin' }))).toBe(false);
  const saved = await order('num_switch');
  expect(saved.invoiceNo).toMatch(/^RW\d{6}$/);
  expect(saved.invoiceDocumentId).toBeTruthy();
  expect(saved.billingMode).toBe('individual');
});

it('an order with its own invoice cannot be held for, or put on, a consolidated invoice', async () => {
  await seed('num_issued', { status: 'approved' });
  await bill('num_issued');
  const hold = await commitAdminOrderMutation(db.collection('orders').doc('num_issued'), { status: 'billed', billingMode: 'consolidated' });
  expect('error' in hold && hold.error).toMatch(/already has its own invoice/);

  const { nextInvoiceNo } = await (await fetch(`${base}/admin/next-invoice-number`, { headers: headers() })).json();
  const commit = await fetch(`${base}/admin/commit-consolidated-invoice`, {
    method: 'POST', headers: headers(), body: JSON.stringify({ orderIds: ['num_issued'], invoiceNo: nextInvoiceNo }),
  });
  expect(commit.status).toBe(409);
  expect((await commit.json()).error).toMatch(/already has its own invoice RW\d{6}/);
  expect((await order('num_issued')).invoiceBatchNo).toBeUndefined();
});

it('held orders get their RW numbers from the consolidated pages, one invoice per order', async () => {
  for (const id of ['num_batch_a', 'num_batch_b']) {
    await seed(id, { eventDate: id.endsWith('a') ? '2026-12-21' : '2026-12-22' });
    await bill(id, { billingMode: 'consolidated' });
  }
  const { nextInvoiceNo } = await (await fetch(`${base}/admin/next-invoice-number`, { headers: headers() })).json();
  const commit = await fetch(`${base}/admin/commit-consolidated-invoice`, {
    method: 'POST', headers: headers(), body: JSON.stringify({ orderIds: ['num_batch_a', 'num_batch_b'], invoiceNo: nextInvoiceNo }),
  });
  expect(commit.status).toBe(200);
  for (const id of ['num_batch_a', 'num_batch_b']) {
    const saved = await order(id);
    expect(saved.invoiceBatchNo).toBe(nextInvoiceNo);
    expect(saved.consolidatedInvoiceNo).toMatch(/^RW\d{6}$/);
    expect(saved.officialInvoiceNo).toBeUndefined();
    expect(hasIssuedInvoice(saved)).toBe(true);
  }
  // A saved consolidated order cannot be repriced or switched to its own invoice.
  const reprice = await bill('num_batch_a');
  expect('error' in reprice && reprice.error).toMatch(/saved consolidated invoice/);
  const individual = await commitAdminOrderMutation(db.collection('orders').doc('num_batch_a'), { status: 'billed', billingMode: 'individual' });
  expect('error' in individual && individual.error).toMatch(/saved consolidated invoice/);
});

it('the pricing widget prices a held order without issuing an invoice', async () => {
  await seed('num_widget', { billingMode: 'consolidated' });
  const before = await counter();
  const res = await fetch(`${base}/widget/set-pricing`, {
    method: 'POST', headers: headers(), body: JSON.stringify({ orderId: 'num_widget', prices: { lunch: 15 } }),
  });
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.status).toBe('held_for_consolidation');
  expect(body.invoiceNo).toBe('QT NUM-num_widget');
  const saved = await order('num_widget');
  expect(saved.status).toBe('billed');
  expect(saved.officialInvoiceNo).toBeUndefined();
  expect(saved.invoiceDocumentId).toBeUndefined();
  expect(await counter()).toBe(before);
});

it('numbers invoices RW + year + four digits and restarts the serial each year', async () => {
  const counterRef = db.collection('meta').doc('individualInvoiceCounter');
  const year = malaysiaYear();
  const yy = String(year % 100).padStart(2, '0');
  // Last year's counter is high; this year's first number starts again at 0001.
  await counterRef.set({ count: 742, year: year - 1 });
  await seed('num_year');
  await bill('num_year');
  // Restarted from 0 (numbers already used by earlier tests in this file are skipped).
  const counterAfter = (await counterRef.get()).data()!;
  expect(counterAfter.year).toBe(year);
  expect(counterAfter.count).toBeLessThan(100);
  expect((await order('num_year')).invoiceNo).toBe(`RW${yy}${String(counterAfter.count).padStart(4, '0')}`);
  // At the yearly limit the allocator stops instead of issuing a wrong number.
  await counterRef.set({ count: 9999, year });
  await seed('num_full');
  const full = await bill('num_full').catch((error: Error) => error);
  expect(String(full instanceof Error ? full.message : '')).toMatch(/exhausted/);
  expect((await order('num_full')).officialInvoiceNo).toBeUndefined();
  await counterRef.set({ count: 1, year });
});

it('stores the default billing mode per client for admins only', async () => {
  expect((await fetch(`${base}/admin/billing-settings`)).status).toBe(401);
  const put = (client: string, mode: string) => fetch(`${base}/admin/billing-settings/client`, {
    method: 'PUT', headers: headers(), body: JSON.stringify({ client, mode }),
  });
  expect((await put('Gas District Cooling (Putrajaya) Sdn Bhd', 'consolidated')).status).toBe(200);
  expect((await put('Another Client', 'consolidated')).status).toBe(200);
  expect((await put('Another Client', 'individual')).status).toBe(200);
  expect((await put('', 'consolidated')).status).toBe(400);
  expect((await put('X', 'monthly')).status).toBe(400);
  const settings = await (await fetch(`${base}/admin/billing-settings`, { headers: headers() })).json();
  expect(settings.consolidatedClients).toHaveLength(1);
  expect(settings.consolidatedClients[0]).toMatch(/gas district cooling/i);
});
