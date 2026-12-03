import express from 'express';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanupExpiredRateLimits,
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
  it('starts one explicit cleanup timer and does not start timers when constructing stores', () => {
    FirestoreDistributedStore.stopPeriodicCleanup();
    const interval = vi.spyOn(globalThis, 'setInterval');
    try {
      new FirestoreDistributedStore('lifecycle_a');
      new FirestoreDistributedStore('lifecycle_b');
      expect(interval).not.toHaveBeenCalled();
      FirestoreDistributedStore.startPeriodicCleanup();
      FirestoreDistributedStore.startPeriodicCleanup();
      expect(interval).toHaveBeenCalledTimes(1);
      FirestoreDistributedStore.stopPeriodicCleanup();
      FirestoreDistributedStore.startPeriodicCleanup();
      expect(interval).toHaveBeenCalledTimes(2);
    } finally {
      FirestoreDistributedStore.stopPeriodicCleanup();
      interval.mockRestore();
    }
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

  it('bounds outage memory without evicting active counters and recovers capacity after expiry', async () => {
    await expect(firestoreQuota.run(async () => { throw { code: 8 }; }))
      .rejects.toBeInstanceOf(FirestoreQuotaPausedError);
    const store = new FirestoreDistributedStore('bounded_fallback');
    store.windowMs = 60_000;
    expect((await store.increment('existing')).totalHits).toBe(1);
    for (let index = 0; index < 4095; index += 1) {
      expect((await store.increment(`new-${index}`)).totalHits).toBe(1);
    }
    expect((await store.increment('overflow')).totalHits).toBe(Number.MAX_SAFE_INTEGER);
    expect((await store.increment('existing')).totalHits).toBe(2);

    vi.setSystemTime(Date.now() + 60_001);
    // Re-establish an outage after the original pause expires.
    firestoreQuota.reset();
    await expect(firestoreQuota.run(async () => { throw { code: 8 }; }))
      .rejects.toBeInstanceOf(FirestoreQuotaPausedError);
    expect((await store.increment('overflow')).totalHits).toBe(1);
    expect(await store.get('existing')).toBeUndefined();
  });

  it('does not delete a rate limit renewed after the expiry query', async () => {
    const now = Date.now();
    const expired = db.collection('rate_limits').doc('cleanup_expired_fixture');
    const renewed = db.collection('rate_limits').doc('cleanup_renewed_fixture');
    await expired.set({ resetTimeMs: now - 3_600_001 });
    await renewed.set({ resetTimeMs: now - 3_600_001 });
    const original = db.runTransaction.bind(db);
    vi.spyOn(db, 'runTransaction').mockImplementationOnce(async (callback) => {
      await renewed.update({ resetTimeMs: now + 60_000 });
      return original(callback);
    });
    try {
      await cleanupExpiredRateLimits(now);
      expect((await expired.get()).exists).toBe(false);
      expect((await renewed.get()).exists).toBe(true);
    } finally {
      await expired.delete();
      await renewed.delete();
    }
  });

  it('cleans up more than 100 expired rate_limits entries across cursor-paginated batches', async () => {
    const now = Date.now();
    const ids = Array.from({ length: 230 }, (_, i) => `cleanup_batch_${String(i).padStart(3, '0')}`);
    for (let i = 0; i < ids.length; i += 1) {
      await db.collection('rate_limits').doc(ids[i]).set({ resetTimeMs: now - 1_000_000 - i });
    }
    try {
      const deleted = await cleanupExpiredRateLimits(now, { batchSize: 100, maxBatches: 5 });
      expect(deleted).toBe(230);
      for (const id of ids) {
        expect((await db.collection('rate_limits').doc(id).get()).exists).toBe(false);
      }
    } finally {
      for (const id of ids) await db.collection('rate_limits').doc(id).delete().catch(() => {});
    }
  });

  it('does not log raw IP addresses or IPv6 subnets when Firestore operations fail', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const originalCollection = db.collection.bind(db);
    vi.spyOn(db, 'collection').mockImplementation(((path: string) => {
      if (path === 'rate_limits') throw new Error('simulated failure');
      return originalCollection(path);
    }) as typeof db.collection);

    const store = new FirestoreDistributedStore('pii_log_check');
    await store.increment('203.0.113.42');
    await store.decrement('2001:db8:cafe::/56');
    await store.get('198.51.100.77');
    await store.resetKey('192.0.2.99');

    const warnings = JSON.stringify(warnSpy.mock.calls);
    expect(warnings).not.toContain('203.0.113.42');
    expect(warnings).not.toContain('2001:db8:cafe::/56');
    expect(warnings).not.toContain('198.51.100.77');
    expect(warnings).not.toContain('192.0.2.99');
    expect(warnings).toContain('pii_log_check_');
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
