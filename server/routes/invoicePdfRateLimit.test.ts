import { describe, it, expect, afterAll } from 'vitest';
import express from 'express';
import type { Server } from 'http';
import invoiceRoutes from './invoiceRoutes.js';

// Audit L9: the customer PDF routes have their own limit, separate from the
// global /api limit. Own test file so the limiter's memory store starts empty.
describe('customer invoice PDF rate limit', () => {
  let server: Server;
  afterAll(async () => { if (server) await new Promise<void>((r) => server.close(() => r())); });

  it('returns 429 after 60 PDF requests in the window, on both PDF routes', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', invoiceRoutes);
    const baseUrl = await new Promise<string>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        resolve(typeof addr === 'object' && addr ? `http://127.0.0.1:${addr.port}` : '');
      });
    });

    const statuses: number[] = [];
    for (let i = 0; i < 60; i++) {
      const res = await fetch(`${baseUrl}/api/invoice/order_${i}/pdf`);
      statuses.push(res.status);
    }
    // No sign-in, so every allowed request is refused by auth, not the limiter.
    expect(statuses.every((s) => s === 401)).toBe(true);

    const blockedSingle = await fetch(`${baseUrl}/api/invoice/order_x/pdf`);
    expect(blockedSingle.status).toBe(429);
    expect((await blockedSingle.json()).error).toMatch(/Too many invoice downloads/);

    const blockedCombined = await fetch(`${baseUrl}/api/invoice/combined/pdf`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ orderIds: ['a'] }),
    });
    expect(blockedCombined.status).toBe(429);
  });
});
