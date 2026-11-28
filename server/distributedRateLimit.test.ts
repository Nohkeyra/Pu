import express from 'express';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDistributedRateLimiter,
  FirestoreDistributedStore,
  parseForwardedForIp,
  rateLimitKeyGenerator,
} from './distributedRateLimit';
import { getFirestore } from './firebaseAdmin';
import { firestoreQuota, FirestoreQuotaPausedError } from './services/firestoreQuota';
const db = getFirestore();
describe('distributed rate-limit counters', () => {
  beforeEach(() => {
    firestoreQuota.reset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-01-01'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    firestoreQuota.reset();
  });
  it('preserves authoritative counts across concurrent instances', async () => {
    const a = new FirestoreDistributedStore('strict_counts'),
      b = new FirestoreDistributedStore('strict_counts');
    await a.resetAll();
    const tx = vi.spyOn(db, 'runTransaction');
    const counts = await Promise.all(
      Array.from({ length: 12 }, (_, i) => (i % 2 ? a : b).increment('client'))
    );
    expect(counts.map((c) => c.totalHits).sort((x, y) => x - y)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1)
    );
    expect(tx).toHaveBeenCalledTimes(12);
    expect((await a.get('client'))?.totalHits).toBe(12);
    await a.decrement('client');
    expect((await b.get('client'))?.totalHits).toBe(11);
  });
  it('maintains local counts without repeated transactions during a quota pause', async () => {
    const store = new FirestoreDistributedStore('quota_counts');
    await store.resetAll();
    const first = await store.increment('client');
    const tx = vi
      .spyOn(db, 'runTransaction')
      .mockRejectedValue(Object.assign(new Error('Quota exceeded'), { code: 8 }));
    expect((await store.increment('client')).totalHits).toBe(2);
    expect((await store.increment('client')).totalHits).toBe(3);
    await store.decrement('client');
    expect((await store.get('client'))?.totalHits).toBe(2);
    expect((await store.increment('other')).totalHits).toBe(1);
    expect(tx).toHaveBeenCalledTimes(1);
    expect((await store.get('client'))?.resetTime.getTime()).toBe(first.resetTime.getTime());
    tx.mockRestore();
    vi.setSystemTime(Date.now() + 60000);
    await store.increment('client');
    expect(firestoreQuota.retryAfterSeconds).toBe(0);
  });
  it('honors a pause started by another reader', async () => {
    await expect(
      firestoreQuota.run(async () => {
        throw { code: 8 };
      })
    ).rejects.toBeInstanceOf(FirestoreQuotaPausedError);
    const tx = vi.spyOn(db, 'runTransaction'),
      store = new FirestoreDistributedStore('shared_pause');
    expect((await store.increment('client')).totalHits).toBe(1);
    expect((await store.increment('client')).totalHits).toBe(2);
    expect(tx).not.toHaveBeenCalled();
  });
});

describe('proxy-aware rate-limit key generation', () => {
  let server: Server | undefined;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (server) {
      const closing = server;
      server = undefined;
      await new Promise<void>((resolve) => closing.close(() => resolve()));
    }
  });

  it('parses valid rightmost IPs from RFC 7239 Forwarded headers', () => {
    expect(parseForwardedForIp('for=192.0.2.60;proto=http;by=203.0.113.43')).toBe('192.0.2.60');
    expect(parseForwardedForIp('for="198.51.100.17:4321", for="[2001:db8:cafe::17]:4711"')).toBe(
      '2001:db8:cafe::17'
    );
    expect(parseForwardedForIp('for=unknown, for=_hidden')).toBeNull();
  });

  it('handles X-Forwarded-For and Forwarded headers without validation errors behind a trusted proxy', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = express();
    app.set('trust proxy', 1);
    const seenKeys: string[] = [];
    const limiter = createDistributedRateLimiter({
      prefix: 'trusted_proxy_test',
      windowMs: 60_000,
      limit: 1,
    });
    app.get('/probe', limiter, (req, res) => {
      seenKeys.push(rateLimitKeyGenerator(req));
      res.json({ ok: true });
    });

    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server!.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Missing server address');
    const url = `http://127.0.0.1:${addr.port}/probe`;

    const first = await fetch(url, {
      headers: {
        'X-Forwarded-For': '203.0.113.10',
        Forwarded: 'for=203.0.113.10;proto=https',
      },
    });
    expect(first.status).toBe(200);

    const limitedSameClient = await fetch(url, {
      headers: {
        'X-Forwarded-For': '203.0.113.10',
        Forwarded: 'for=203.0.113.10;proto=https',
      },
    });
    expect(limitedSameClient.status).toBe(429);

    const forwardedOnlyIpv6 = await fetch(url, {
      headers: {
        Forwarded: 'for="[2001:db8:cafe::17]:4711";proto=https',
      },
    });
    expect(forwardedOnlyIpv6.status).toBe(200);
    expect(seenKeys).toEqual(['203.0.113.10', '2001:db8:cafe::/56']);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('ignores spoofed forwarded headers on direct listeners without throwing validation errors', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = express();
    app.set('trust proxy', false);
    const seenKeys: string[] = [];
    const limiter = createDistributedRateLimiter({
      prefix: 'untrusted_peer_test',
      windowMs: 60_000,
      limit: 1,
    });
    app.get('/probe', limiter, (req, res) => {
      seenKeys.push(rateLimitKeyGenerator(req));
      res.json({ ok: true });
    });

    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server!.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Missing server address');
    const url = `http://127.0.0.1:${addr.port}/probe`;

    const first = await fetch(url, {
      headers: {
        'X-Forwarded-For': '203.0.113.50',
        Forwarded: 'for=203.0.113.50;proto=https',
      },
    });
    expect(first.status).toBe(200);

    const secondSpoofed = await fetch(url, {
      headers: {
        'X-Forwarded-For': '198.51.100.99',
        Forwarded: 'for=198.51.100.99;proto=https',
      },
    });
    expect(secondSpoofed.status).toBe(429);
    expect(seenKeys).toEqual(['127.0.0.1']);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
