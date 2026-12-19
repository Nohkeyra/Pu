import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import rateLimit from 'express-rate-limit';
import type { Server } from 'http';
import authRoutes, { secureCompare, sharedPasswordAdminUid } from './authRoutes.js';
import { signAdminJwt, verifyAdminJwt, verifyAdminToken } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import * as firebaseAdminModule from '../firebaseAdmin.js';
import { FirestoreDistributedStore } from '../distributedRateLimit.js';

describe('Admin Authentication & Security', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.ADMIN_PASSWORD = 'test-secure-admin-password-123';
    process.env.ADMIN_JWT_SECRET = 'test-jwt-secret-key-456';
    process.env.ADMIN_EMAILS = 'admin@wawasan.test';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  describe('secureCompare (constant-time string comparison)', () => {
    it('returns true for matching strings', () => {
      expect(secureCompare('secretPass123', 'secretPass123')).toBe(true);
    });

    it('returns false for non-matching strings', () => {
      expect(secureCompare('secretPass123', 'wrongPass')).toBe(false);
    });

    it('returns false for non-string types safely', () => {
      expect(secureCompare(null as any, 'secret')).toBe(false);
      expect(secureCompare(undefined as any, 'secret')).toBe(false);
      expect(secureCompare(123 as any, '123')).toBe(false);
    });
  });

  describe('signAdminJwt & verifyAdminJwt', () => {
    it('mints and verifies a valid admin JWT with admin: true claim', () => {
      const token = signAdminJwt({ uid: 'admin_123', email: 'admin@wawasan.test' });
      expect(typeof token).toBe('string');
      expect(token.split('.').length).toBe(3);

      const decoded = verifyAdminJwt(token);
      expect(decoded).not.toBeNull();
      expect(decoded?.admin).toBe(true);
      expect(decoded?.role).toBe('admin');
      expect(decoded?.uid).toBe('admin_123');
      expect(decoded?.email).toBe('admin@wawasan.test');
    });

    it('rejects tampered or corrupted JWTs', () => {
      const token = signAdminJwt({ uid: 'admin_123' });
      const tamperedToken = token.slice(0, -5) + 'xxxxx';
      expect(verifyAdminJwt(tamperedToken)).toBeNull();
    });

    it('rejects expired JWTs', () => {
      // Create a token expired 10 seconds ago
      const token = signAdminJwt({ uid: 'admin_123' }, -10);
      expect(verifyAdminJwt(token)).toBeNull();
    });

    it('rejects a session signed without an expiration', () => {
      const token = signAdminJwt({ uid: 'admin_123', exp: undefined });
      expect(verifyAdminJwt(token)).toBeNull();
    });

    it('rejects a session issued in the future', () => {
      const now = Math.floor(Date.now() / 1000);
      const token = signAdminJwt({ uid: 'admin_123', iat: now + 60, exp: now + 120 });
      expect(verifyAdminJwt(token)).toBeNull();
    });

    it('rejects tokens signed with a different secret', () => {
      const token = signAdminJwt({ uid: 'admin_123' });
      process.env.ADMIN_JWT_SECRET = 'different-secret-key';
      expect(verifyAdminJwt(token)).toBeNull();
    });
  });

  describe('HTTP Endpoints /api/admin/*', () => {
    let server: Server;
    let baseUrl: string;

    beforeEach(async () => {
      const app = express();
      app.use(express.json());
      app.use('/api', authRoutes);

      const testLimiter = rateLimit({ windowMs: 60000, max: 100 });
      // Dummy protected route using verifyAdminToken
      app.post('/api/admin/protected-action', testLimiter, verifyAdminToken, (req, res) => {
        res.json({
          success: true,
          action: 'executed',
          adminUser: (req as any).adminPayload,
        });
      });

      await new Promise<void>((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
          const addr = server.address() as any;
          baseUrl = `http://127.0.0.1:${addr.port}`;
          resolve();
        });
      });
    });

    afterEach(async () => {
      if (server) {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    it('POST /api/admin/login rejects missing password with 400', async () => {
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
    });

    it('POST /api/admin/login rejects incorrect password with 401', async () => {
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'incorrect-password' }),
      });
      const data = await res.json();
      expect(res.status).toBe(401);
      expect(data.success).toBe(false);
    });

    it('POST /api/admin/login accepts correct password, mints server JWT and conditionally returns Firebase custom token', async () => {
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'test-secure-admin-password-123' }),
      });

      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.admin).toBe(true);
      expect(data.customClaims).toEqual({ admin: true });
      expect(data.token).toBeDefined();

      // Firebase custom token is optional: only returned when Firebase Admin
      // credentials exist and createCustomToken succeeds. Never substitute a
      // server JWT for it because they are different token types.
      if (data.firebaseCustomToken !== undefined) {
        expect(typeof data.firebaseCustomToken).toBe('string');
        expect(data.firebaseCustomToken.length).toBeGreaterThan(0);
      }

      // Verify the minted server JWT contains the admin claim.
      const verified = verifyAdminJwt(data.token);
      expect(verified?.admin).toBe(true);
    });

    it('Integration: Login -> Verify -> Protected Admin Endpoint', async () => {
      // 1. Step 1: Login
      const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'test-secure-admin-password-123' }),
      });
      expect(loginRes.status).toBe(200);
      const loginData = await loginRes.json();
      const token = loginData.token;

      // 2. Step 2: GET /api/admin/verify with bearer token
      const verifyRes = await fetch(`${baseUrl}/api/admin/verify`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(verifyRes.status).toBe(200);
      const verifyData = await verifyRes.json();
      expect(verifyData.success).toBe(true);
      expect(verifyData.verified).toBe(true);
      expect(verifyData.admin).toBe(true);
      expect(verifyData.user.admin).toBe(true);
      if (verifyData.firebaseCustomToken !== undefined) {
        expect(typeof verifyData.firebaseCustomToken).toBe('string');
        expect(verifyData.firebaseCustomToken.length).toBeGreaterThan(0);
      }

      // 3. Step 3: POST /api/admin/protected-action with bearer token
      const protectedRes = await fetch(`${baseUrl}/api/admin/protected-action`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: 'something' }),
      });
      expect(protectedRes.status).toBe(200);
      const protectedData = await protectedRes.json();
      expect(protectedData.success).toBe(true);
      expect(protectedData.action).toBe('executed');
      expect(protectedData.adminUser.admin).toBe(true);
    });

    it('Protected endpoint rejects request without token with 401', async () => {
      const res = await fetch(`${baseUrl}/api/admin/verify`);
      const data = await res.json();
      expect(res.status).toBe(401);
      expect(data.error).toContain('Unauthorized');
    });

    it('Protected endpoint rejects request with invalid/forged token with 401', async () => {
      const res = await fetch(`${baseUrl}/api/admin/verify`, {
        headers: { Authorization: 'Bearer invalid.fake.token' },
      });
      const data = await res.json();
      expect(res.status).toBe(401);
      expect(data.error).toContain('Unauthorized');
    });

    it('POST /api/admin/logout returns 200 success', async () => {
      const res = await fetch(`${baseUrl}/api/admin/logout`, {
        method: 'POST',
      });
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
    });

    it('POST /api/admin/logout writes a JTI revocation before returning success', async () => {
      const token = signAdminJwt({ uid: 'revocation_success_admin' });
      const payload = verifyAdminJwt(token)!;
      const res = await fetch(`${baseUrl}/api/admin/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);
      const record = await getFirestore().collection('admin_revocations').doc(`jti_${payload.jti}`).get();
      expect(record.exists).toBe(true);
      expect(record.data()?.uid).toBe('revocation_success_admin');
    });

    it('POST /api/admin/logout reports failure if Firestore cannot record revocation', async () => {
      const token = signAdminJwt({ uid: 'revocation_failed_admin' });
      const db = getFirestore();
      const originalCollection = db.collection.bind(db);
      vi.spyOn(db, 'collection').mockImplementation(((path: string) => {
        if (path === 'admin_revocations') throw new Error('simulated Firestore outage');
        return originalCollection(path);
      }) as typeof db.collection);

      const res = await fetch(`${baseUrl}/api/admin/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(503);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).not.toContain('simulated Firestore outage');
    });

    it('POST /api/admin/refresh-widget-token mints a new Admin JWT for a valid session and rejects revoked tokens', async () => {
      const initialToken = signAdminJwt({ uid: 'widget_refresh_admin', email: 'admin@wawasan.test' });
      const refreshRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${initialToken}` },
      });
      expect(refreshRes.status).toBe(200);
      const refreshData = await refreshRes.json();
      expect(refreshData.success).toBe(true);
      expect(typeof refreshData.token).toBe('string');
      expect(refreshData.token).not.toBe(initialToken);
      const decoded = verifyAdminJwt(refreshData.token);
      expect(decoded?.admin).toBe(true);
      expect(decoded?.uid).toBe('widget_refresh_admin');

      expect(decoded?.purpose).toBe('widget');
      const widgetHeaders = { Authorization: `Bearer ${refreshData.token}` };
      const protectedRes = await fetch(`${baseUrl}/api/admin/protected-action`, {
        method: 'POST', headers: widgetHeaders,
      });
      expect(protectedRes.status).toBe(401);
      const rotationRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: widgetHeaders,
      });
      expect(rotationRes.status).toBe(200);
      expect(verifyAdminJwt((await rotationRes.json()).token)?.parentRevocationId)
        .toBe(decoded?.parentRevocationId);

      const unauthRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, { method: 'POST' });
      expect(unauthRes.status).toBe(401);

      await fetch(`${baseUrl}/api/admin/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${initialToken}` },
      });
      const revokedRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${initialToken}` },
      });
      expect(revokedRes.status).toBe(401);
      const descendantRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: widgetHeaders,
      });
      expect(descendantRes.status).toBe(401);
    });

    it('stops a widget renewing itself 30 days after the admin last signed in', async () => {
      const initialToken = signAdminJwt({ uid: 'widget_cap_admin', email: 'admin@wawasan.test' });
      const firstRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: { Authorization: `Bearer ${initialToken}` },
      });
      expect(firstRes.status).toBe(200);
      const first = verifyAdminJwt((await firstRes.json()).token);
      expect(first?.sessionStartedAt).toBe(verifyAdminJwt(initialToken)?.iat);

      const now = Math.floor(Date.now() / 1000);
      const recent = signAdminJwt({
        uid: 'widget_cap_admin', email: 'admin@wawasan.test', purpose: 'widget',
        parentRevocationId: first?.parentRevocationId, sessionStartedAt: now - 29 * 24 * 60 * 60,
      });
      const recentRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: { Authorization: `Bearer ${recent}` },
      });
      expect(recentRes.status).toBe(200);
      // The start is carried forward, not reset by each renewal.
      expect(verifyAdminJwt((await recentRes.json()).token)?.sessionStartedAt).toBe(now - 29 * 24 * 60 * 60);

      const stale = signAdminJwt({
        uid: 'widget_cap_admin', email: 'admin@wawasan.test', purpose: 'widget',
        parentRevocationId: first?.parentRevocationId, sessionStartedAt: now - 31 * 24 * 60 * 60,
      });
      const staleRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: { Authorization: `Bearer ${stale}` },
      });
      expect(staleRes.status).toBe(401);
    });

    it('counts a Firebase admin widget period from the latest app token, not the first sign-in', async () => {
      const now = Math.floor(Date.now() / 1000);
      vi.spyOn(firebaseAdminModule, 'hasAdminCredentials').mockReturnValue(true);
      const identity = (iat: number) => ({
        uid: 'noh_real_uid', email: 'admin@wawasan.test', email_verified: true, admin: false,
        // Signed in on this phone 90 days ago and never signed out (fingerprint unlock reuses it).
        auth_time: now - 90 * 24 * 60 * 60, iat,
      });
      const verify = vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue(identity(now - 60));
      const fresh = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: { Authorization: 'Bearer firebase-id-token' },
      });
      expect(fresh.status).toBe(200);
      const widget = verifyAdminJwt((await fresh.json()).token);
      expect(widget?.sessionStartedAt).toBe(now - 60);
      expect(widget?.parentRevocationId).toBe(`firebase_session_noh_real_uid_${now - 90 * 24 * 60 * 60}`);

      // A token the app has not refreshed for over 30 days still cannot start a new period.
      verify.mockResolvedValue(identity(now - 31 * 24 * 60 * 60));
      const stale = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: { Authorization: 'Bearer old-firebase-id-token' },
      });
      expect(stale.status).toBe(401);
    });

    it('rejects a token whose session start is after it was issued', () => {
      const token = signAdminJwt({
        uid: 'widget_cap_admin', purpose: 'widget', parentRevocationId: 'jti_x',
        sessionStartedAt: Math.floor(Date.now() / 1000) + 3600,
      });
      expect(verifyAdminJwt(token)).toBeNull();
    });

    it('POST /api/admin/logout-all signs the admin out everywhere, widgets included', async () => {
      const phone = signAdminJwt({ uid: 'logout_all_admin', email: 'admin@wawasan.test' });
      const laptop = signAdminJwt({ uid: 'logout_all_admin', email: 'admin@wawasan.test' });
      const otherAdmin = signAdminJwt({ uid: 'someone_else', email: 'admin@wawasan.test' });
      const widgetRes = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: { Authorization: `Bearer ${phone}` },
      });
      const widgetToken = (await widgetRes.json()).token;

      // A widget token cannot sign everyone out.
      const widgetLogoutAll = await fetch(`${baseUrl}/api/admin/logout-all`, {
        method: 'POST', headers: { Authorization: `Bearer ${widgetToken}` },
      });
      expect(widgetLogoutAll.status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/logout-all`, { method: 'POST' })).status).toBe(401);

      // Tokens issued in an earlier second than the sign-out are the ones it ends.
      await new Promise((resolve) => setTimeout(resolve, 1100));
      const res = await fetch(`${baseUrl}/api/admin/logout-all`, {
        method: 'POST', headers: { Authorization: `Bearer ${laptop}` },
      });
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);

      for (const token of [phone, laptop]) {
        const check = await fetch(`${baseUrl}/api/admin/protected-action`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}` },
        });
        expect(check.status).toBe(401);
      }
      const widgetRefresh = await fetch(`${baseUrl}/api/admin/refresh-widget-token`, {
        method: 'POST', headers: { Authorization: `Bearer ${widgetToken}` },
      });
      expect(widgetRefresh.status).toBe(401);
      const other = await fetch(`${baseUrl}/api/admin/protected-action`, {
        method: 'POST', headers: { Authorization: `Bearer ${otherAdmin}` },
      });
      expect(other.status).toBe(200);
    });

    it('POST /api/admin/logout-all also ends sessions from the shared-password login', async () => {
      const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'test-secure-admin-password-123' }),
      });
      expect(loginRes.status).toBe(200);
      const sharedLoginToken = (await loginRes.json()).token as string;
      expect(verifyAdminJwt(sharedLoginToken)?.uid).toBe(sharedPasswordAdminUid());

      // The owner signs out everywhere from their own account (a different uid).
      const owner = signAdminJwt({ uid: 'owner_firebase_uid', email: 'admin@wawasan.test' });
      await new Promise((resolve) => setTimeout(resolve, 1100));
      const res = await fetch(`${baseUrl}/api/admin/logout-all`, {
        method: 'POST', headers: { Authorization: `Bearer ${owner}` },
      });
      expect(res.status).toBe(200);

      const check = await fetch(`${baseUrl}/api/admin/protected-action`, {
        method: 'POST', headers: { Authorization: `Bearer ${sharedLoginToken}` },
      });
      expect(check.status).toBe(401);
    });

  });

  describe('Distributed rate limit fallback', () => {
    it('keeps serving local counters when a cached-hit background Firestore lookup throws', async () => {
      const db = getFirestore();
      const originalCollection = db.collection.bind(db);
      vi.spyOn(db, 'collection').mockImplementation(((path: string) => {
        if (path === 'rate_limits') throw new Error('simulated Firestore outage');
        return originalCollection(path);
      }) as typeof db.collection);

      const store = new FirestoreDistributedStore('auth_test_fallback');
      const first = await store.increment('test-client');
      const second = await store.increment('test-client');
      expect(first.totalHits).toBe(1);
      expect(second.totalHits).toBe(2);
      expect(second.resetTime.getTime()).toBe(first.resetTime.getTime());
    });
  });
});
