import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';

type Row = Record<string, unknown>;

const state = vi.hoisted(() => {
  const collections = new Map<string, Map<string, Row>>();
  let autoId = 0;
  const table = (name: string) => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name)!;
  };
  const docRef = (name: string, id: string) => ({ kind: 'doc' as const, name, id });
  type DocRef = ReturnType<typeof docRef>;
  type QueryRef = { kind: 'query'; name: string; field: string; value: unknown };

  const snapshotOf = (ref: DocRef) => {
    const row = table(ref.name).get(ref.id);
    return { exists: row !== undefined, id: ref.id, ref, data: () => (row ? { ...row } : undefined) };
  };
  const applyUpdate = (ref: DocRef, value: Row) => {
    const current = { ...(table(ref.name).get(ref.id) || {}) };
    for (const [key, next] of Object.entries(value)) {
      if (next && typeof next === 'object' && (next as { __delete?: boolean }).__delete) delete current[key];
      else current[key] = next;
    }
    table(ref.name).set(ref.id, current);
  };

  const db = {
    collection: vi.fn((name: string) => ({
      doc: (id?: string) => docRef(name, id ?? `auto-${++autoId}`),
      where: (field: string, _op: string, value: unknown) => ({
        limit: () => ({ kind: 'query', name, field, value } satisfies QueryRef),
      }),
      orderBy: () => ({
        limit: () => ({
          get: async () => ({
            docs: [...table(name).entries()]
              .sort(([, a], [, b]) => String(b.receivedAt).localeCompare(String(a.receivedAt)))
              .map(([id]) => snapshotOf(docRef(name, id))),
          }),
        }),
      }),
    })),
    runTransaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
      const writes: Array<() => void> = [];
      const result = await callback({
        get: async (ref: DocRef | QueryRef) => {
          if (ref.kind === 'doc') return snapshotOf(ref);
          return {
            docs: [...table(ref.name).entries()]
              .filter(([, row]) => row[ref.field] === ref.value)
              .map(([id]) => snapshotOf(docRef(ref.name, id))),
          };
        },
        create: (ref: DocRef, value: Row) => writes.push(() => {
          if (table(ref.name).has(ref.id)) throw new Error('already exists');
          table(ref.name).set(ref.id, value);
        }),
        update: (ref: DocRef, value: Row) => writes.push(() => applyUpdate(ref, value)),
      });
      writes.forEach((write) => write());
      return result;
    }),
  };
  return {
    collections,
    table,
    db,
    getFirestoreMock: vi.fn(() => db),
    sendNotificationMock: vi.fn(async () => 'sent'),
    verifyAdminTokenMock: vi.fn((req: { adminPayload?: unknown }, _res: unknown, next: () => void) => {
      req.adminPayload = { uid: 'admin-uid' };
      next();
    }),
  };
});

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'server-time', delete: () => ({ __delete: true }) },
}));
vi.mock('../firebaseAdmin.js', () => ({
  getFirestore: state.getFirestoreMock,
  sendNotificationToTopic: state.sendNotificationMock,
}));
vi.mock('../adminAuth.js', () => ({ verifyAdminToken: state.verifyAdminTokenMock }));

import paymentAdviceRoutes from './paymentAdviceRoutes.js';

const SECRET = 'test-only-webhook-secret';

describe('payment advice routes', () => {
  let server: Server;
  let baseUrl = '';
  const originalSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  const originalDomains = process.env.PAYMENT_ADVICE_ALLOWED_DOMAINS;

  beforeEach(async () => {
    state.collections.clear();
    state.sendNotificationMock.mockClear();
    process.env.PAYMENT_WEBHOOK_SECRET = SECRET;
    process.env.PAYMENT_ADVICE_ALLOWED_DOMAINS = 'payer.example.test';
    const app = express();
    app.use(express.json());
    app.use('/api', paymentAdviceRoutes);
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    if (originalSecret === undefined) delete process.env.PAYMENT_WEBHOOK_SECRET;
    else process.env.PAYMENT_WEBHOOK_SECRET = originalSecret;
    if (originalDomains === undefined) delete process.env.PAYMENT_ADVICE_ALLOWED_DOMAINS;
    else process.env.PAYMENT_ADVICE_ALLOWED_DOMAINS = originalDomains;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const payload = {
    subject: 'Payment Advice',
    text: 'Payment for invoice RW260012 has been made. Amount paid: RM 1,200.00',
    from: 'Accounts Payable <ap@payer.example.test>',
    messageId: 'gmail-message-123',
    receivedAt: '2026-12-14T03:00:00.000Z',
  };
  const billedOrder = { status: 'billed', invoiceNo: 'RW260012', totalAmount: 1200, billedAt: '2026-12-01T00:00:00.000Z' };

  const postAdvice = (body: Record<string, unknown> = payload, secret = SECRET) => fetch(`${baseUrl}/api/payments/inbound-advice`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-payment-webhook-secret': secret },
    body: JSON.stringify(body),
  });
  const advice = () => [...state.table('payment_advice_inbox').values()][0];

  it('rejects requests without the configured webhook secret', async () => {
    const response = await postAdvice(payload, 'wrong-secret');
    expect(response.status).toBe(401);
    expect(state.table('payment_advice_inbox').size).toBe(0);
  });

  it('rejects incomplete email metadata', async () => {
    const response = await postAdvice({ ...payload, from: '' });
    expect(response.status).toBe(400);
  });

  it('marks the order paid when an allowed sender names its issued invoice', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    const response = await postAdvice();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ recorded: true, status: 'matched', matchedInvoices: ['RW260012'], matchedOrderIds: ['order-1'] });
    expect(state.table('orders').get('order-1')).toMatchObject({
      paymentStatus: 'paid', paidAt: payload.receivedAt, paymentVerifiedBy: 'payment_advice',
    });
    expect(advice()).toMatchObject({ status: 'matched', from: payload.from });
    expect(advice()).not.toHaveProperty('text');
    expect([...state.table('audit_logs').values()]).toEqual([
      expect.objectContaining({ action: 'payment_advice_marked_paid', orderId: 'order-1', invoiceNo: 'RW260012' }),
    ]);
    expect(state.sendNotificationMock).toHaveBeenCalledWith(
      'new_orders', expect.stringContaining('RW260012'), 'Buka app untuk semak Payment Advice.', expect.objectContaining({ type: 'payment_advice' }),
    );
  });

  it('marks every order on a consolidated invoice page', async () => {
    const onPage = { ...billedOrder, invoiceNo: '', invoiceBatchNo: 'BATCH-1', consolidatedInvoiceNo: 'RW260020' };
    state.table('orders').set('order-a', { ...onPage });
    state.table('orders').set('order-b', { ...onPage });
    const response = await postAdvice({ ...payload, text: 'Remittance for RW260020, MYR 2400.00' });
    expect(await response.json()).toMatchObject({ status: 'matched', matchedOrderIds: ['order-a', 'order-b'] });
  });

  it('never pays an invoice that is only named in a quoted earlier email', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    const reply = 'Thank you, noted.\n\nOn Mon, 1 Dec 2026 at 09:00, Restoran Wawasan <orders@example.test> wrote:\n> Payment Advice requested for invoice RW260012, RM 1,200.00';
    const response = await postAdvice({ ...payload, subject: 'Re: Invoice', text: reply });
    expect(await response.json()).toMatchObject({ status: 'needs_review', reviewReason: 'no_invoice_number', matchedOrderIds: [] });
    expect(state.table('orders').get('order-1')).not.toHaveProperty('paymentStatus');
  });

  it('asks for review when the email is not worded as a payment advice', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    const response = await postAdvice({ ...payload, subject: 'Query on RW260012', text: 'Please resend RW260012, RM 1,200.00 looks wrong.' });
    expect(await response.json()).toMatchObject({ status: 'needs_review', reviewReason: 'not_payment_advice', matchedOrderIds: [] });
    expect(state.table('orders').get('order-1')).not.toHaveProperty('paymentStatus');
  });

  it('asks for review when the stated amount is not the invoice amount', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    const response = await postAdvice({ ...payload, text: 'Payment for RW260012. Amount: RM 1,000.00' });
    expect(await response.json()).toMatchObject({ status: 'needs_review', reviewReason: 'amount_mismatch', matchedOrderIds: [] });
    expect(state.table('orders').get('order-1')).not.toHaveProperty('paymentStatus');
    const noAmount = await postAdvice({ ...payload, messageId: 'no-amount', text: 'Payment for RW260012 has been made.' });
    expect(await noAmount.json()).toMatchObject({ reviewReason: 'amount_mismatch' });
  });

  it('accepts one payment for the total of every invoice named', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    state.table('orders').set('order-2', { ...billedOrder, invoiceNo: 'RW260013', totalAmount: 300.5 });
    const response = await postAdvice({ ...payload, text: 'Payment Advice\nRW260012\nRW260013\nTotal 1,500.50' });
    expect(await response.json()).toMatchObject({ status: 'matched', matchedInvoices: ['RW260012', 'RW260013'] });
  });

  it('pays only the invoices whose amount is stated and flags the rest for review', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    state.table('orders').set('order-2', { ...billedOrder, invoiceNo: 'RW260013', totalAmount: 300 });
    const response = await postAdvice({ ...payload, text: 'Payment Advice: RW260012 RM1,200.00; RW260013 RM250.00' });
    expect(await response.json()).toMatchObject({ status: 'needs_review', reviewReason: 'partly_matched', matchedOrderIds: ['order-1'] });
    expect(state.table('orders').get('order-1')).toMatchObject({ paymentStatus: 'paid' });
    expect(state.table('orders').get('order-2')).not.toHaveProperty('paymentStatus');
    const list = await (await fetch(`${baseUrl}/api/payments/advice`)).json();
    expect(list.messages[0]).toMatchObject({ invoiceNumbers: ['RW260012', 'RW260013'], matchedInvoices: ['RW260012'] });
  });

  it('changes no order when the sender is not on the allow-list', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    const response = await postAdvice({ ...payload, from: 'someone@spoof.example.test' });
    expect(await response.json()).toMatchObject({ status: 'needs_review', reviewReason: 'sender_not_allowed', matchedOrderIds: [] });
    expect(state.table('orders').get('order-1')).not.toHaveProperty('paymentStatus');
    // The email subject can name the client, so it stays out of the topic push (audit M13).
    expect(state.sendNotificationMock).toHaveBeenCalledWith('new_orders', 'Payment Advice perlu semakan', 'Buka app untuk semak Payment Advice.', expect.any(Object));
  });

  it('trusts no sender when the allow-list is not configured', async () => {
    delete process.env.PAYMENT_ADVICE_ALLOWED_DOMAINS;
    state.table('orders').set('order-1', { ...billedOrder });
    const response = await postAdvice();
    expect(await response.json()).toMatchObject({ status: 'needs_review', reviewReason: 'sender_not_allowed' });
    expect(state.table('orders').get('order-1')).not.toHaveProperty('paymentStatus');
  });

  it('asks for review when no RW number or no issued invoice matches', async () => {
    const noNumber = await postAdvice({ ...payload, messageId: 'm-1', text: 'Payment made.' });
    expect(await noNumber.json()).toMatchObject({ status: 'needs_review', reviewReason: 'no_invoice_number' });

    state.table('orders').set('pending-order', { ...billedOrder, status: 'pending' });
    const noOrder = await postAdvice({ ...payload, messageId: 'm-2' });
    expect(await noOrder.json()).toMatchObject({ status: 'needs_review', reviewReason: 'no_matching_order' });
    expect(state.table('orders').get('pending-order')).not.toHaveProperty('paymentStatus');
  });

  it('is idempotent for a repeated Gmail message ID and pushes once', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    await postAdvice();
    const duplicate = await postAdvice();
    expect(await duplicate.json()).toMatchObject({ success: true, recorded: false, duplicate: true });
    expect(state.table('payment_advice_inbox').size).toBe(1);
    expect(state.table('audit_logs').size).toBe(1);
    expect(state.sendNotificationMock).toHaveBeenCalledTimes(1);
  });

  it('lists advice with the unreviewed count and lets an admin mark one reviewed', async () => {
    await postAdvice({ ...payload, from: 'someone@spoof.example.test' });
    const id = [...state.table('payment_advice_inbox').keys()][0];

    const list = await fetch(`${baseUrl}/api/payments/advice`);
    expect(await list.json()).toMatchObject({ unreviewedCount: 1, messages: [expect.objectContaining({ id, status: 'needs_review' })] });

    const review = await fetch(`${baseUrl}/api/payments/advice/${id}/review`, { method: 'POST' });
    expect(await review.json()).toMatchObject({ success: true, changed: true });
    expect(advice()).toMatchObject({ status: 'reviewed', reviewedBy: 'admin-uid' });

    const after = await fetch(`${baseUrl}/api/payments/advice`);
    expect(await after.json()).toMatchObject({ unreviewedCount: 0 });
  });

  it('lets an admin delete an email from the list without touching the order or paying it twice', async () => {
    state.table('orders').set('order-1', { ...billedOrder });
    await postAdvice();
    const list = await (await fetch(`${baseUrl}/api/payments/advice`)).json() as { messages: { id: string }[] };
    const { id } = list.messages[0];
    const ordersBefore = JSON.stringify([...state.table('orders')]);

    expect((await fetch(`${baseUrl}/api/payments/advice/${id}`, { method: 'DELETE' })).status).toBe(200);

    const after = await (await fetch(`${baseUrl}/api/payments/advice`)).json() as { messages: unknown[]; unreviewedCount: number };
    expect(after).toMatchObject({ messages: [], unreviewedCount: 0 });
    expect(JSON.stringify([...state.table('orders')])).toBe(ordersBefore);
    // The forwarding script sends the same Gmail message again: it stays deleted.
    expect(await (await postAdvice()).json()).toMatchObject({ duplicate: true, recorded: false });
    expect((await (await fetch(`${baseUrl}/api/payments/advice`)).json()).messages).toEqual([]);
  });

  it('answers 404 when the email to delete is not there', async () => {
    const response = await fetch(`${baseUrl}/api/payments/advice/${'a'.repeat(64)}`, { method: 'DELETE' });
    expect(response.status).toBe(404);
  });

  it('rejects a malformed advice id', async () => {
    const response = await fetch(`${baseUrl}/api/payments/advice/not-an-id/review`, { method: 'POST' });
    expect(response.status).toBe(400);
  });

  it('lets an admin correct an invoiced order to unpaid and back to paid', async () => {
    state.table('orders').set('order-1', { ...billedOrder, paymentStatus: 'paid', paidAt: 'x', paymentVerifiedBy: 'payment_advice', paymentAdviceId: 'a' });
    const patch = (paymentStatus: string) => fetch(`${baseUrl}/api/admin/orders/order-1/payment`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentStatus }),
    });

    expect((await patch('unpaid')).status).toBe(200);
    expect(state.table('orders').get('order-1')).toMatchObject({ paymentStatus: 'unpaid' });
    expect(state.table('orders').get('order-1')).not.toHaveProperty('paidAt');
    expect(state.table('orders').get('order-1')).not.toHaveProperty('paymentAdviceId');

    expect(await (await patch('paid')).json()).toMatchObject({ paymentStatus: 'paid', paymentVerifiedBy: 'admin' });
    expect(state.table('audit_logs').size).toBe(2);
  });

  it('lets an admin mark paid an approved order that sits on a saved consolidated invoice', async () => {
    state.table('orders').set('order-1', { status: 'approved', invoiceBatchNo: 'BATCH-1', consolidatedInvoiceNo: 'RW260020', totalAmount: 500 });
    const response = await fetch(`${baseUrl}/api/admin/orders/order-1/payment`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentStatus: 'paid' }),
    });
    expect(response.status).toBe(200);
    expect(state.table('orders').get('order-1')).toMatchObject({ paymentStatus: 'paid', paymentVerifiedBy: 'admin' });
  });

  it('refuses manual payment changes on orders that are not invoiced', async () => {
    state.table('orders').set('order-1', { ...billedOrder, status: 'pending' });
    const response = await fetch(`${baseUrl}/api/admin/orders/order-1/payment`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentStatus: 'paid' }),
    });
    expect(response.status).toBe(409);
    const invalid = await fetch(`${baseUrl}/api/admin/orders/order-1/payment`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentStatus: 'refunded' }),
    });
    expect(invalid.status).toBe(400);
  });
});
