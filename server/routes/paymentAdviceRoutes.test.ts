import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';

const state = vi.hoisted(() => {
  const records = new Map<string, Record<string, unknown>>();
  const getFirestoreMock = vi.fn();
  const verifyAdminTokenMock = vi.fn((_req: unknown, _res: unknown, next: () => void) => next());
  const db = {
    collection: vi.fn(() => ({
      doc: vi.fn((id: string) => ({ id })),
    })),
    runTransaction: vi.fn(async (callback: (tx: {
      get: (ref: { id: string }) => Promise<{ exists: boolean }>;
      create: (ref: { id: string }, value: Record<string, unknown>) => void;
    }) => Promise<unknown>) => callback({
      get: async (ref) => ({ exists: records.has(ref.id) }),
      create: (ref, value) => { records.set(ref.id, value); },
    })),
  };
  getFirestoreMock.mockReturnValue(db);
  return { records, getFirestoreMock, verifyAdminTokenMock, db };
});

vi.mock('../firebaseAdmin.js', () => ({ getFirestore: state.getFirestoreMock }));
vi.mock('../adminAuth.js', () => ({ verifyAdminToken: state.verifyAdminTokenMock }));

import paymentAdviceRoutes from './paymentAdviceRoutes.js';

describe('payment advice monitoring routes', () => {
  let server: Server;
  let baseUrl = '';
  const originalSecret = process.env.PAYMENT_WEBHOOK_SECRET;

  beforeEach(async () => {
    state.records.clear();
    state.getFirestoreMock.mockClear();
    process.env.PAYMENT_WEBHOOK_SECRET = 'test-only-webhook-secret';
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
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const payload = {
    subject: 'Payment advice received',
    text: 'Bank email body with sensitive details',
    from: 'bank@example.test',
    messageId: 'gmail-message-123',
    receivedAt: '2026-12-14T03:00:00.000Z',
  };

  it('rejects requests without the configured webhook secret', async () => {
    const response = await fetch(`${baseUrl}/api/payments/inbound-advice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    expect(response.status).toBe(401);
  });

  it('stores notification metadata only and never writes to orders', async () => {
    const response = await fetch(`${baseUrl}/api/payments/inbound-advice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-payment-webhook-secret': 'test-only-webhook-secret' },
      body: JSON.stringify(payload),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, recorded: true, duplicate: false });
    expect(state.records.size).toBe(1);
    const saved = [...state.records.values()][0];
    expect(saved).toMatchObject({ subject: payload.subject, from: payload.from, status: 'received', source: 'gmail' });
    expect(saved).not.toHaveProperty('text');
    expect(state.db.collection).toHaveBeenCalledWith('payment_advice_inbox');
    expect(state.db.collection).not.toHaveBeenCalledWith('orders');
  });

  it('is idempotent for a repeated Gmail message ID', async () => {
    const request = () => fetch(`${baseUrl}/api/payments/inbound-advice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-payment-webhook-secret': 'test-only-webhook-secret' },
      body: JSON.stringify(payload),
    });
    await request();
    const duplicate = await request();
    expect(duplicate.status).toBe(200);
    expect(await duplicate.json()).toMatchObject({ success: true, recorded: false, duplicate: true });
    expect(state.records.size).toBe(1);
  });

  it('rejects incomplete email metadata', async () => {
    const response = await fetch(`${baseUrl}/api/payments/inbound-advice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-payment-webhook-secret': 'test-only-webhook-secret' },
      body: JSON.stringify({ ...payload, messageId: '' }),
    });
    expect(response.status).toBe(400);
  });
});
