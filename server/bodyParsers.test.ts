import express from 'express';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { mountBodyParsers } from './bodyParsers.js';

describe('request body limits before sign-in (audit M11)', () => {
  const originalSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  let server: Server | undefined;
  let parsed: string[] = [];

  afterEach(async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = originalSecret;
    parsed = [];
    if (server) {
      const closing = server;
      server = undefined;
      await new Promise<void>(resolve => closing.close(() => resolve()));
    }
  });

  async function start() {
    const app = express();
    mountBodyParsers(app);
    app.use((req, res) => {
      parsed.push(req.path);
      res.json({ size: JSON.stringify(req.body ?? {}).length });
    });
    // Express knows an error handler by its four parameters.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    app.use((err: { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(err.status || 500).end();
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('no address');
    return `http://127.0.0.1:${addr.port}`;
  }

  const body = (bytes: number) => JSON.stringify({ blob: 'x'.repeat(bytes) });
  const post = (url: string, payload: string, headers: Record<string, string> = {}) =>
    fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: payload });

  it('refuses a large invoice preview without an admin session, before reading it', async () => {
    const base = await start();
    const res = await post(`${base}/api/admin/invoice-email-preview`, body(2_000_000));
    expect(res.status).toBe(401);
    expect(parsed).toEqual([]);
  });

  it('refuses a large payment advice without the webhook secret, before reading it', async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = 'hook-secret';
    const base = await start();
    const res = await post(`${base}/api/payments/inbound-advice`, body(2_000_000), { 'x-payment-webhook-secret': 'wrong' });
    expect(res.status).toBe(401);
    expect(parsed).toEqual([]);
  });

  it('reads a payment advice up to 5 MB once the webhook secret matches', async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = 'hook-secret';
    const base = await start();
    const res = await post(`${base}/api/payments/inbound-advice`, body(2_000_000), { 'x-payment-webhook-secret': 'hook-secret' });
    expect(res.status).toBe(200);
    expect(parsed).toEqual(['/api/payments/inbound-advice']);
  });

  it('caps every other route at 1 MB and orders at 128 KB', async () => {
    const base = await start();
    expect((await post(`${base}/api/orders/cancel`, body(2_000_000))).status).toBe(413);
    expect((await post(`${base}/api/orders/cancel`, body(500_000))).status).toBe(200);
    expect((await post(`${base}/api/orders`, body(200_000))).status).toBe(413);
  });
});
