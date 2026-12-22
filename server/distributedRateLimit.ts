import { firestoreQuota, isFirestoreQuotaError } from './services/firestoreQuota.js';
import crypto from 'crypto';
import { isIP } from 'node:net';
import type { Request } from 'express';
import type { Store, Options, ClientRateLimitInfo } from 'express-rate-limit';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { Timestamp } from 'firebase-admin/firestore';
import { getFirestore } from './firebaseAdmin.js';

export interface DistributedRateLimitDoc {
  key: string;
  prefix: string;
  totalHits: number;
  resetTimeMs: number;
  createdAt?: FirebaseFirestore.Timestamp;
  updatedAt?: FirebaseFirestore.Timestamp;
}

// Never evict a live counter to make room for a new identity during an outage.
const MAX_LOCAL_FALLBACK_KEYS = 4096;
const FALLBACK_SWEEP_INTERVAL_MS = 60_000;
const RATE_LIMIT_CLEANUP_BATCH_SIZE = 100;
const RATE_LIMIT_CLEANUP_MAX_BATCHES = 10;
const RATE_LIMIT_CLEANUP_GRACE_MS = 15 * 60 * 1000;
const RATE_LIMIT_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;

/** Re-read candidates inside the transaction: a request may renew a window
 * between the expiry query and the deletion. Read all documents before writing.
 */
export async function cleanupExpiredRateLimits(
  now = Date.now(),
  options: { batchSize?: number; maxBatches?: number; gracePeriodMs?: number } = {}
): Promise<number> {
  const batchSize = Math.max(1, Math.min(options.batchSize ?? RATE_LIMIT_CLEANUP_BATCH_SIZE, 250));
  const maxBatches = Math.max(1, options.maxBatches ?? RATE_LIMIT_CLEANUP_MAX_BATCHES);
  const gracePeriodMs = Math.max(0, options.gracePeriodMs ?? RATE_LIMIT_CLEANUP_GRACE_MS);

  return firestoreQuota.run(async () => {
    const db = getFirestore();
    const cutoff = now - gracePeriodMs;
    let totalDeleted = 0;
    let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;

    for (let batch = 0; batch < maxBatches; batch += 1) {
      let query = db
        .collection('rate_limits')
        .where('resetTimeMs', '<', cutoff)
        .orderBy('resetTimeMs')
        .limit(batchSize);
      if (cursor) {
        query = query.startAfter(cursor);
      }

      const candidates = await query.get();
      if (candidates.empty) break;

      const deletedInBatch = await db.runTransaction(async (transaction) => {
        const current = await Promise.all(
          candidates.docs.map((candidate) => transaction.get(candidate.ref))
        );
        const expired = current.filter((snapshot) => {
          const reset = snapshot.data()?.resetTimeMs;
          return snapshot.exists && typeof reset === 'number' && reset < cutoff;
        });
        for (const snapshot of expired) transaction.delete(snapshot.ref);
        return expired.length;
      });

      totalDeleted += deletedInBatch;
      if (candidates.size < batchSize) break;
      cursor = candidates.docs[candidates.docs.length - 1];
    }

    return totalDeleted;
  });
}

export class FirestoreDistributedStore implements Store {
  prefix: string;
  windowMs: number = 15 * 60 * 1000;
  private localFallback = new Map<string, { totalHits: number; resetTimeMs: number }>();
  private nextFallbackSweepAt = 0;
  private static cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private static cleanupRunning = false;

  constructor(prefix = 'rl') {
    this.prefix = prefix;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs || 15 * 60 * 1000;
  }

  private getDocId(key: string): string {
    const rawKey = `${this.prefix}:${key}`;
    const hash = crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 32);
    // Safe alphanumeric Firestore ID
    const sanitizedPrefix = this.prefix.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 20);
    return `${sanitizedPrefix}_${hash}`;
  }

  private pruneFallback(now: number): void {
    if (now < this.nextFallbackSweepAt) return;
    this.nextFallbackSweepAt = now + FALLBACK_SWEEP_INTERVAL_MS;
    for (const [key, entry] of this.localFallback) {
      if (entry.resetTimeMs <= now) this.localFallback.delete(key);
    }
  }

  private rememberFallback(
    key: string,
    entry: { totalHits: number; resetTimeMs: number },
    now: number
  ): boolean {
    this.pruneFallback(now);
    if (!this.localFallback.has(key) && this.localFallback.size >= MAX_LOCAL_FALLBACK_KEYS) {
      return false;
    }
    this.localFallback.set(key, entry);
    return true;
  }

  private fallbackIncrement(key: string): ClientRateLimitInfo {
    const now = Date.now();
    this.pruneFallback(now);
    const existing = this.localFallback.get(key);

    if (existing && existing.resetTimeMs > now) {
      existing.totalHits += 1;
      return { totalHits: existing.totalHits, resetTime: new Date(existing.resetTimeMs) };
    }

    const resetTimeMs = now + this.windowMs;
    const entry = { totalHits: 1, resetTimeMs };
    if (!this.rememberFallback(key, entry, now)) {
      // The backing store is unavailable and the bounded cache is full.
      // Fail closed for new identities instead of resetting live rate limits.
      return { totalHits: Number.MAX_SAFE_INTEGER, resetTime: new Date(resetTimeMs) };
    }
    return { totalHits: 1, resetTime: new Date(resetTimeMs) };
  }

  private fallbackDecrement(key: string): void {
    const existing = this.localFallback.get(key);
    if (existing && existing.resetTimeMs > Date.now() && existing.totalHits > 0) {
      existing.totalHits -= 1;
    }
  }

  private fallbackResetKey(key: string): void {
    this.localFallback.delete(key);
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const now = Date.now();

    const docId = this.getDocId(key);

    try {
      const result = await firestoreQuota.run(async () => {
        const db = getFirestore();
        const docRef = db.collection('rate_limits').doc(docId);

        return db.runTransaction(async (transaction) => {
          const snap = await transaction.get(docRef);
          let totalHits = 1;
          let resetTimeMs = now + this.windowMs;

          if (snap.exists) {
            const data = snap.data() as Partial<DistributedRateLimitDoc>;
            const storedResetTime = typeof data?.resetTimeMs === 'number' ? data.resetTimeMs : 0;

            if (storedResetTime > now) {
              totalHits = (data?.totalHits || 0) + 1;
              resetTimeMs = storedResetTime;
              transaction.update(docRef, {
                totalHits,
                updatedAt: Timestamp.now(),
              });
            } else {
              // Window expired, reset counter
              totalHits = 1;
              resetTimeMs = now + this.windowMs;
              transaction.set(docRef, {
                key: docId,
                prefix: this.prefix,
                totalHits: 1,
                resetTimeMs,
                createdAt: Timestamp.now(),
                updatedAt: Timestamp.now(),
              });
            }
          } else {
            transaction.set(docRef, {
              key: docId,
              prefix: this.prefix,
              totalHits: 1,
              resetTimeMs,
              createdAt: Timestamp.now(),
              updatedAt: Timestamp.now(),
            });
          }

          return { totalHits, resetTime: new Date(resetTimeMs) };
        });
      });

      // Keep the last authoritative count for the existing outage fallback.
      this.rememberFallback(key, {
        totalHits: result.totalHits,
        resetTimeMs: result.resetTime.getTime(),
      }, Date.now());

      return result;
    } catch (err) {
      if (!isFirestoreQuotaError(err))
        console.warn(
          `[DistributedRateLimit] Firestore increment failed for counter ${docId}, using memory fallback:`,
          err instanceof Error ? err.message : err
        );
      return this.fallbackIncrement(key);
    }
  }

  async decrement(key: string): Promise<void> {
    const docId = this.getDocId(key);
    try {
      await firestoreQuota.run(async () => {
        const db = getFirestore();
        const docRef = db.collection('rate_limits').doc(docId);

        await db.runTransaction(async (transaction) => {
          const snap = await transaction.get(docRef);
          if (snap.exists) {
            const data = snap.data() as Partial<DistributedRateLimitDoc>;
            const currentHits = data?.totalHits || 0;
            if (currentHits > 0) {
              transaction.update(docRef, {
                totalHits: currentHits - 1,
                updatedAt: Timestamp.now(),
              });
            }
          }
        });
      });
      this.fallbackDecrement(key);
    } catch (err) {
      if (!isFirestoreQuotaError(err))
        console.warn(
          `[DistributedRateLimit] Firestore decrement failed for counter ${docId}, using memory fallback:`,
          err instanceof Error ? err.message : err
        );
      this.fallbackDecrement(key);
    }
  }

  async resetKey(key: string): Promise<void> {
    const docId = this.getDocId(key);
    try {
      await firestoreQuota.run(async () => {
        const db = getFirestore();
        await db.collection('rate_limits').doc(docId).delete();
      });
    } catch (err) {
      if (!isFirestoreQuotaError(err))
        console.warn(
          `[DistributedRateLimit] Firestore resetKey failed for counter ${docId}:`,
          err instanceof Error ? err.message : err
        );
    } finally {
      this.fallbackResetKey(key);
    }
  }

  async resetAll(): Promise<void> {
    this.localFallback.clear();
    this.nextFallbackSweepAt = 0;
    try {
      await firestoreQuota.run(async () => {
        const db = getFirestore();
        const snap = await db.collection('rate_limits').where('prefix', '==', this.prefix).get();
        const batch = db.batch();
        snap.docs.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
      });
    } catch (err) {
      if (!isFirestoreQuotaError(err))
        console.warn(
          '[DistributedRateLimit] Firestore resetAll failed:',
          err instanceof Error ? err.message : err
        );
    }
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const now = Date.now();
    const docId = this.getDocId(key);

    try {
      const snap = await firestoreQuota.run(() =>
        getFirestore().collection('rate_limits').doc(docId).get()
      );
      if (snap.exists) {
        const data = snap.data() as Partial<DistributedRateLimitDoc>;
        const resetTimeMs = typeof data?.resetTimeMs === 'number' ? data.resetTimeMs : 0;
        if (resetTimeMs > now) {
          return {
            totalHits: data?.totalHits || 0,
            resetTime: new Date(resetTimeMs),
          };
        }
      }
    } catch (err) {
      if (!isFirestoreQuotaError(err))
        console.warn(
          `[DistributedRateLimit] Firestore get failed for counter ${docId}:`,
          err instanceof Error ? err.message : err
        );
    }

    this.pruneFallback(now);
    const local = this.localFallback.get(key);
    if (local && local.resetTimeMs > now) {
      return { totalHits: local.totalHits, resetTime: new Date(local.resetTimeMs) };
    }

    return undefined;
  }

  static startPeriodicCleanup(): void {
    if (this.cleanupTimer) return;

    // The server entrypoint owns the timer, not middleware construction.
    this.cleanupTimer = setInterval(
      async () => {
        if (this.cleanupRunning) return;
        this.cleanupRunning = true;
        try {
          const deleted = await cleanupExpiredRateLimits();
          if (deleted > 0) {
            console.log(`[DistributedRateLimit] Cleaned up ${deleted} expired rate limit entries.`);
          }
        } catch (error) {
          if (!isFirestoreQuotaError(error)) {
            console.warn('[DistributedRateLimit] Expired counter cleanup failed.');
          }
        } finally {
          this.cleanupRunning = false;
        }
      },
      RATE_LIMIT_CLEANUP_INTERVAL_MS
    );
    this.cleanupTimer.unref?.();
  }

  static stopPeriodicCleanup(): void {
    if (!this.cleanupTimer) return;
    clearInterval(this.cleanupTimer);
    this.cleanupTimer = null;
  }
}

function normalizeForwardedNode(rawValue: string): string | null {
  let candidate = rawValue.trim();
  if (candidate.startsWith('"') && candidate.endsWith('"') && candidate.length >= 2) {
    candidate = candidate.slice(1, -1).trim();
  }
  if (!candidate || candidate.toLowerCase() === 'unknown' || candidate.startsWith('_')) {
    return null;
  }
  if (candidate.startsWith('[')) {
    const endBracket = candidate.indexOf(']');
    if (endBracket === -1) return null;
    candidate = candidate.slice(1, endBracket);
  } else {
    const colonIndex = candidate.indexOf(':');
    // Strip IPv4 :port while leaving raw IPv6 addresses untouched.
    if (colonIndex !== -1 && candidate.indexOf(':', colonIndex + 1) === -1) {
      candidate = candidate.slice(0, colonIndex);
    }
  }
  return isIP(candidate) !== 0 ? candidate : null;
}

export function parseForwardedForIp(headerValue: string | string[] | undefined): string | null {
  if (!headerValue) return null;
  const combined = Array.isArray(headerValue) ? headerValue.join(',') : headerValue;
  const entries = combined.split(',');
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const params = entries[i].split(';');
    for (const param of params) {
      const eqIndex = param.indexOf('=');
      if (eqIndex === -1) continue;
      const key = param.slice(0, eqIndex).trim().toLowerCase();
      if (key !== 'for') continue;
      const ip = normalizeForwardedNode(param.slice(eqIndex + 1));
      if (ip) return ip;
    }
  }
  return null;
}

/** Header that the Vercel web proxy (vercel.json) sets from WEB_PROXY_SECRET. */
export const WEB_PROXY_SECRET_HEADER = 'x-wawasan-proxy-secret';
const MIN_WEB_PROXY_SECRET_LENGTH = 32;
const trustedWebProxyRequests = new WeakSet<object>();

function webProxySecretMatches(value: unknown): boolean {
  const expected = process.env.WEB_PROXY_SECRET?.trim();
  if (!expected || expected.length < MIN_WEB_PROXY_SECRET_LENGTH || typeof value !== 'string') return false;
  const given = crypto.createHash('sha256').update(value).digest();
  const wanted = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(given, wanted);
}

/**
 * Marks requests that the Vercel web proxy forwarded (they carry the shared
 * WEB_PROXY_SECRET) and removes the secret header so nothing downstream can
 * log or echo it. Without the env var nothing is trusted, as before.
 */
export function markTrustedWebProxy(req: Request, _res: unknown, next: () => void): void {
  const value = req.headers?.[WEB_PROXY_SECRET_HEADER];
  if (value !== undefined) {
    delete req.headers[WEB_PROXY_SECRET_HEADER];
    if (webProxySecretMatches(value)) trustedWebProxyRequests.add(req);
  }
  next();
}

/**
 * For a request the web proxy forwarded, the address the hosting ingress
 * reported (req.ip) is the proxy's own; the visitor is the X-Forwarded-For
 * entry just before it, which Vercel writes itself.
 */
function webProxyClientIp(req: Request, proxyIp: string): string | undefined {
  if (!trustedWebProxyRequests.has(req)) return undefined;
  const header = req.headers?.['x-forwarded-for'];
  const raw = Array.isArray(header) ? header.join(',') : header;
  if (!raw) return undefined;
  const entries = raw.split(',').map(entry => entry.trim()).filter(Boolean);
  if (entries.length < 2 || entries[entries.length - 1] !== proxyIp) return undefined;
  const visitor = entries[entries.length - 2];
  return isIP(visitor) !== 0 ? visitor : undefined;
}

export function rateLimitKeyGenerator(req: Request): string {
  const peer = req.socket?.remoteAddress;
  const trustProxySetting = req.app?.get?.('trust proxy');
  const trustProxyFn = req.app?.get?.('trust proxy fn') as
    | ((address: string, hop: number) => boolean)
    | undefined;
  const trustsImmediatePeer = Boolean(
    peer &&
      trustProxySetting !== undefined &&
      trustProxySetting !== false &&
      typeof trustProxyFn === 'function' &&
      trustProxyFn(peer, 0)
  );

  let clientIp: string | undefined;
  if (trustsImmediatePeer) {
    if (req.ip && req.ip !== peer && isIP(req.ip) !== 0) {
      clientIp = webProxyClientIp(req, req.ip) ?? req.ip;
    } else {
      clientIp = parseForwardedForIp(req.headers?.forwarded) ?? req.ip ?? peer;
    }
  } else {
    clientIp = peer ?? (req.ip && isIP(req.ip) !== 0 ? req.ip : undefined);
  }

  if (clientIp && isIP(clientIp) !== 0) {
    return ipKeyGenerator(clientIp, 56);
  }
  return clientIp || 'unknown';
}

/**
 * Creates a distributed rate limiter middleware backed by Firestore
 * with automatic memory fallback for high availability across multiple server instances.
 */
export function createDistributedRateLimiter(options: Partial<Options> & { prefix: string }) {
  const { prefix, ...restOptions } = options;
  const store = new FirestoreDistributedStore(prefix);

  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: rateLimitKeyGenerator,
    store,
    message: { success: false, error: 'Too many requests. Please try again later.' },
    ...restOptions,
  });
}

/**
 * A limiter kept in this server's memory, for public read-only endpoints anyone can
 * hit without signing in (menu images, the public calendar, address lookups). The
 * Firestore store writes a document on every request, so a single visitor loading
 * the menu cost dozens of Firestore writes (audit M14). Render runs one instance, so
 * memory limits are just as strict there; a restart only resets the counters.
 * Keep createDistributedRateLimiter for writes, sign-ins and anything that costs money.
 */
export function createLocalRateLimiter(options: Partial<Options>) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: rateLimitKeyGenerator,
    message: { success: false, error: 'Too many requests. Please try again later.' },
    ...options,
  });
}
