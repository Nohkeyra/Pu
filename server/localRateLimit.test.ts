import express from 'express';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createLocalRateLimiter } from './distributedRateLimit';
import { getFirestore } from './firebaseAdmin';

describe('public read endpoints use a memory limiter (audit M14)', () => {
  it('limits without writing a Firestore document per request', async () => {
    const db = getFirestore();
    const before = (await db.collection('rate_limits').get()).size;
    const app = express();
    app.get('/public', createLocalRateLimiter({ windowMs: 60_000, limit: 3 }), (_req, res) => res.send('ok'));
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((done) => server.once('listening', done));
    try {
      const { port } = server.address() as AddressInfo;
      const statuses: number[] = [];
      for (let i = 0; i < 5; i += 1) statuses.push((await fetch(`http://127.0.0.1:${port}/public`)).status);
      expect(statuses).toEqual([200, 200, 200, 429, 429]);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
    expect((await db.collection('rate_limits').get()).size).toBe(before);
  });

  it('keeps menu images, the public calendar and address lookups off the Firestore limiter', () => {
    const source = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');
    expect(source('routes/imageRoutes.ts')).toMatch(/imageProxyLimiter = createLocalRateLimiter\(/);
    expect(source('routes/locationRoutes.ts')).toMatch(/locationLookupLimiter = createLocalRateLimiter\(/);
    expect(source('routes/orderRoutes.ts')).toMatch(/calendarSessionsLimiter = createLocalRateLimiter\(/);
    // Order creation and sign-in still count across restarts in Firestore.
    expect(source('routes/orderRoutes.ts')).toMatch(/createOrderLimiter = createDistributedRateLimiter\(/);
  });
});
