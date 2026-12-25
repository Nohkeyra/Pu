import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
const mail = vi.hoisted(() => ({ send: vi.fn(async (message: any) => ({ messageId: 'local-test-only', to: message.to })) }));
vi.mock('../emailService.js', () => ({ createBrevoTransporter: () => ({ sendMail: mail.send }) }));
import { getFirestore } from '../firebaseAdmin';
import { signAdminJwt } from '../adminAuth';
import invoiceRoutes from '../routes/invoiceRoutes';
import { commitConsolidatedInvoice, reserveConsolidatedNumber } from './consolidatedInvoices';
import { invoiceEmailTemplate } from './invoiceEmailTemplate';
import { invoiceQueue } from './invoiceQueue';

const db = getFirestore();
const orders = db.collection('orders');
let server: Server, base: string;
const original = { secret: process.env.ADMIN_JWT_SECRET, emails: process.env.ADMIN_EMAILS };
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const fixture = (id: string) => ({
  id, to: 'Agensi Ujian', name: 'Contoh', billingAddress: 'Aras 1, Putrajaya', email: 'contoh@example.com',
  date: '2026-11-01', quantity: 25, meals: ['lunch'], prices: { lunch: 10.1 }, totalAmount: 252.5,
  status: 'billed', menu: 'Nasi dan ayam', invoiceNo: 'RW269001', billedAt: daysAgo(34), invoiceDeliveryStatus: 'delivered',
});
const post = (path: string, body: unknown) => fetch(`${base}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signAdminJwt({ uid: 'reminder-admin' })}` },
  body: JSON.stringify(body),
});
const prepare = (body: Record<string, unknown>) =>
  post('/admin/invoice-email-preview', { email: 'kewangan@example.com', cc: 'contoh@example.com', lang: 'bm', submissionMode: 'payment_reminder', ...body });
const prepared = async (body: Record<string, unknown>) => {
  const response = await prepare(body);
  expect(response.status).toBe(200);
  return (await response.json()).preview;
};

beforeAll(async () => {
  invoiceQueue.service.stopBackgroundWorker();
  process.env.ADMIN_JWT_SECRET = 'isolated-reminder-test';
  process.env.ADMIN_EMAILS = 'admin@wawasan.test';
  const app = express();
  app.use(express.json());
  app.use('/api', invoiceRoutes);
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});
afterAll(async () => {
  invoiceQueue.service.stopBackgroundWorker();
  if (original.secret === undefined) delete process.env.ADMIN_JWT_SECRET; else process.env.ADMIN_JWT_SECRET = original.secret;
  if (original.emails === undefined) delete process.env.ADMIN_EMAILS; else process.env.ADMIN_EMAILS = original.emails;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
beforeEach(() => { mail.send.mockClear(); });

describe('Payment reminder', () => {
  it('tells a client who has paid to ignore it, once, in both languages', () => {
    for (const [lang, line] of [
      ['bm', 'Abaikan e-mel ini jika bayaran telah dibuat.'], ['en', 'Please ignore this email if payment has been made.'],
    ] as const) {
      const mail = invoiceEmailTemplate({ company: 'Agensi Ujian', invoiceNumbers: ['RW269001'], total: 252.5, lang, submissionMode: 'payment_reminder', issuedOn: '24/11/2026' });
      for (const body of [mail.text, mail.html]) {
        expect(body).toContain(line);
        expect(body.match(/abaikan e-mel ini|ignore this email/gi)).toHaveLength(1);
        expect(body).toContain('WhatsApp ke 017 315 7721');
      }
    }
  });

  it('prepares the email, sends nothing until the admin does, and keeps the invoice delivery as it was', async () => {
    const ref = orders.doc('reminder_flow');
    await ref.set(fixture(ref.id));
    const preview = await prepared({ orderId: ref.id });
    expect(preview).toMatchObject({ email: 'kewangan@example.com', cc: 'contoh@example.com', submissionMode: 'payment_reminder' });
    expect(preview.subject).toContain('Ingatan bayaran: Invois RW269001');
    expect(preview.text).toContain('Jumlah belum dibayar: RM 252.50');
    await invoiceQueue.service.processQueue();
    expect(mail.send).not.toHaveBeenCalled();

    expect((await post('/send-invoice', { previewId: preview.id })).status).toBe(202);
    expect((await ref.get()).data()).toMatchObject({ paymentReminderStatus: 'queued', invoiceDeliveryStatus: 'delivered' });
    await invoiceQueue.service.processQueue();
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send.mock.calls[0][0]).toMatchObject({ to: 'kewangan@example.com', cc: 'contoh@example.com', subject: preview.subject });
    const after = (await ref.get()).data()!;
    expect(after).toMatchObject({ paymentReminderStatus: 'delivered', invoiceDeliveryStatus: 'delivered' });
    expect(Date.parse(after.paymentReminderAt)).toBeGreaterThan(Date.now() - 60_000);
    // The same client is not mailed twice on one day.
    expect((await prepare({ orderId: ref.id })).status).toBe(409);
  }, 30_000);

  it('is refused before 30 days, and for a paid or cancelled order', async () => {
    const ref = orders.doc('reminder_refused');
    for (const [changes, status] of [
      [{ billedAt: daysAgo(29) }, 409], [{ paymentStatus: 'paid' }, 409], [{ billedAt: null }, 409], [{ status: 'cancelled' }, 400],
    ] as const) {
      await ref.set({ ...fixture(ref.id), ...changes });
      expect((await prepare({ orderId: ref.id })).status, JSON.stringify(changes)).toBe(status);
    }
  }, 30_000);

  it('does not go out when the payment arrives after it was prepared', async () => {
    const ref = orders.doc('reminder_paid_before_send');
    await ref.set(fixture(ref.id));
    const preview = await prepared({ orderId: ref.id });
    await ref.update({ paymentStatus: 'paid' });
    expect((await post('/send-invoice', { previewId: preview.id })).status).toBe(409);
    await invoiceQueue.service.processQueue();
    expect(mail.send).not.toHaveBeenCalled();
    expect((await ref.get()).data()).not.toHaveProperty('paymentReminderStatus');
  }, 30_000);

  it('does not go out when the payment arrives while it waits in the queue', async () => {
    const ref = orders.doc('reminder_paid_in_queue');
    await ref.set(fixture(ref.id));
    const preview = await prepared({ orderId: ref.id });
    expect((await post('/send-invoice', { previewId: preview.id })).status).toBe(202);
    await ref.update({ paymentStatus: 'paid' });
    await invoiceQueue.service.processQueue();
    expect(mail.send).not.toHaveBeenCalled();
    expect((await ref.get()).data()).toMatchObject({ paymentReminderStatus: 'failed', invoiceDeliveryStatus: 'delivered', paymentStatus: 'paid' });
  }, 30_000);

  it('can be sent again the same day only when the first one failed', async () => {
    const ref = orders.doc('reminder_failed');
    await ref.set(fixture(ref.id));
    const first = await prepared({ orderId: ref.id });
    const second = await prepared({ orderId: ref.id });
    mail.send.mockRejectedValueOnce(Object.assign(new Error('550 5.1.1 mailbox unavailable'), { responseCode: 550, command: 'RCPT TO' }));
    expect((await post('/send-invoice', { previewId: first.id })).status).toBe(202);
    expect((await post('/send-invoice', { previewId: second.id })).status).toBe(409);
    await invoiceQueue.service.processQueue();
    expect((await ref.get()).data()).toMatchObject({ paymentReminderStatus: 'failed', invoiceDeliveryStatus: 'delivered' });
    expect((await prepare({ orderId: ref.id })).status).toBe(200);
  }, 30_000);

  it('names only the unpaid part of a consolidated invoice, counted from the day it was issued', async () => {
    const ids = ['reminder_batch_a', 'reminder_batch_b'];
    for (const id of ids) await orders.doc(id).set({ ...fixture(id), invoiceNo: 'QT 1', billedAt: null, approvedAt: daysAgo(60), status: 'approved' });
    const number = await reserveConsolidatedNumber('reminder-admin');
    await commitConsolidatedInvoice(ids, number, 'reminder-admin');
    expect((await orders.doc(ids[0]).get()).data()?.invoiceIssuedAt).toBeTruthy();
    // Priced 60 days ago, but the invoice itself is new.
    expect((await prepare({ orderId: ids[0] })).status).toBe(409);
    await db.collection('consolidated_invoices').doc(number).update({ issuedAt: daysAgo(31) });
    await orders.doc(ids[0]).update({ paymentStatus: 'paid' });
    const preview = await prepared({ orderId: ids[0] });
    expect(preview.invoiceNumbers).toEqual([number]);
    expect(preview.text).toContain('Jumlah belum dibayar: RM 252.50');
    expect((await post('/send-invoice', { previewId: preview.id })).status).toBe(202);
    expect((await orders.doc(ids[0]).get()).data()).not.toHaveProperty('paymentReminderStatus');
    expect((await orders.doc(ids[1]).get()).data()?.paymentReminderStatus).toBe('queued');
  }, 30_000);
});
