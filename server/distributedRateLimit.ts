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

export class FirestoreDistributedStore implements Store {
  prefix: string;
  windowMs: number = 15 * 60 * 1000;
  private localFallback = new Map<
    string,
    { totalHits: number; resetTimeMs: number; syncedAt: number }
  >();
  private static cleanupRegistered = false;

  constructor(prefix = 'rl') {
    this.prefix = prefix;
    FirestoreDistributedStore.registerPeriodicCleanup();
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

  private fallbackIncrement(key: string): ClientRateLimitInfo {
    const now = Date.now();
    const existing = this.localFallback.get(key);

    if (existing && existing.resetTimeMs > now) {
      existing.totalHits += 1;
      existing.syncedAt = now;
      return { totalHits: existing.totalHits, resetTime: new Date(existing.resetTimeMs) };
    }

    const resetTimeMs = now + this.windowMs;
    const entry = { totalHits: 1, resetTimeMs, syncedAt: now };
    this.localFallback.set(key, entry);
    return { totalHits: 1, resetTime: new Date(resetTimeMs) };
  }

  private fallbackDecrement(key: string): void {
    const existing = this.localFallback.get(key);
    if (existing && existing.totalHits > 0) {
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
                key,
                prefix: this.prefix,
                totalHits: 1,
                resetTimeMs,
                createdAt: Timestamp.now(),
                updatedAt: Timestamp.now(),
              });
            }
          } else {
            transaction.set(docRef, {
              key,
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
      this.localFallback.set(key, {
        totalHits: result.totalHits,
        resetTimeMs: result.resetTime.getTime(),
        syncedAt: now,
      });

      return result;
    } catch (err) {
      if (!isFirestoreQuotaError(err))
        console.warn(
          `[DistributedRateLimit] Firestore increment failed for key ${key}, using memory fallback:`,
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
          `[DistributedRateLimit] Firestore decrement failed for key ${key}, using memory fallback:`,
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
          `[DistributedRateLimit] Firestore resetKey failed for key ${key}:`,
          err instanceof Error ? err.message : err
        );
    } finally {
      this.fallbackResetKey(key);
    }
  }

  async resetAll(): Promise<void> {
    this.localFallback.clear();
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
          `[DistributedRateLimit] Firestore get failed for key ${key}:`,
          err instanceof Error ? err.message : err
        );
    }

    const local = this.localFallback.get(key);
    if (local && local.resetTimeMs > now) {
      return { totalHits: local.totalHits, resetTime: new Date(local.resetTimeMs) };
    }

    return undefined;
  }

  private static registerPeriodicCleanup(): void {
    if (this.cleanupRegistered) return;
    this.cleanupRegistered = true;

    // Run cleanup every 30 minutes in background
    setInterval(
      async () => {
        try {
          await firestoreQuota.run(async () => {
            const now = Date.now();
            const db = getFirestore();
            // Delete records expired more than 1 hour ago
            const cutoff = now - 60 * 60 * 1000;
            const expiredSnap = await db
              .collection('rate_limits')
              .where('resetTimeMs', '<', cutoff)
              .limit(100)
              .get();

            if (!expiredSnap.empty) {
              const batch = db.batch();
              expiredSnap.docs.forEach((d) => batch.delete(d.ref));
              await batch.commit();
              console.log(
                `[DistributedRateLimit] Cleaned up ${expiredSnap.size} expired rate limit entries.`
              );
            }
          });
        } catch {
          // Silent cleanup error
        }
      },
      30 * 60 * 1000
    ).unref();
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
      clientIp = req.ip;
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
