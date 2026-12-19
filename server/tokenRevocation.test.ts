import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyFirebaseIdToken, getFirestore, firebaseSessionRevocationId } from './firebaseAdmin.js';
import express from 'express';
import authRoutes from './routes/authRoutes.js';
import { verifyAdminToken } from './adminAuth.js';
import { createMcpOAuthHelpers } from './mcp/auth.js';

const h = vi.hoisted(() => ({ verify: vi.fn(), getUser: vi.fn(), setCustomUserClaims: vi.fn() }));
vi.mock('./config.js', async importOriginal => {
  const config = await importOriginal<typeof import('./config.js')>();
  return { ...config, firebaseConfig: { ...config.firebaseConfig, projectId: 'wawasan-staging-test' } };
});
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: h.verify,
    getUser: h.getUser,
    setCustomUserClaims: h.setCustomUserClaims,
  }),
}));
vi.mock('firebase-admin/app', async importOriginal => ({
  ...await importOriginal<typeof import('firebase-admin/app')>(),
  getApps: () => [{}],
}));

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe('Firebase session revocation at API boundaries', () => {
  it('rejects revoked customer sessions', async () => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    h.verify.mockImplementation(async (_token, checkRevoked) => {
      if (checkRevoked) throw new Error('auth/id-token-revoked');
      return { uid: 'revoked-customer', email_verified: true };
    });
    expect(await verifyFirebaseIdToken('revoked-token')).toBeNull();
  });

  it('rejects revoked admin sessions', async () => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    h.verify.mockImplementation(async (_token, checkRevoked) => {
      if (checkRevoked) throw new Error('auth/id-token-revoked');
      return { uid: 'revoked-admin', admin: true };
    });
    const next = vi.fn();
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await verifyAdminToken({ headers: { authorization: 'Bearer revoked-token' } } as never, res as never, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('rejects revoked identities before MCP authorization', async () => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    h.verify.mockImplementation(async (_token, checkRevoked) => {
      if (checkRevoked) throw new Error('auth/id-token-revoked');
      return { uid: 'revoked-admin', admin: true };
    });
    await expect(createMcpOAuthHelpers().verifyAdminIdToken('revoked-token')).rejects.toThrow('revoked');
  });

  it('logout revokes the presented Firebase admin token without storing it or revoking another device', async () => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    const authTime = 1_700_001_000;
    h.verify.mockImplementation(async (token: string) => ({
      uid: 'firebase-logout-admin',
      email: 'admin@wawasan.test',
      email_verified: true,
      admin: true,
      auth_time: token === 'firebase-other-device' ? authTime + 1 : authTime,
    }));
    const app = express(); app.use('/api', authRoutes);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    try {
      const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/admin/logout`, {
        method: 'POST', headers: { Authorization: 'Bearer firebase-current-session' },
      });
      expect(response.status).toBe(200);
      expect(await verifyFirebaseIdToken('firebase-current-session')).toBeNull();
      expect(await verifyFirebaseIdToken('firebase-other-device')).toMatchObject({ uid: 'firebase-logout-admin' });
      const saved = await getFirestore().collection('admin_revocations').doc(firebaseSessionRevocationId({ uid: 'firebase-logout-admin', auth_time: authTime })!).get();
      expect(saved.exists).toBe(true);
      expect(saved.data()?.expireAt).toBeUndefined();
      expect(JSON.stringify(saved.data())).not.toContain('firebase-current-session');
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('keeps a logged-out Firebase session revoked across token refresh, while a new sign-in works', async () => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    const identity = {
      uid: 'firebase-session-admin',
      email: 'admin@wawasan.test',
      email_verified: true,
      admin: true,
      auth_time: 1_700_000_000,
    };
    h.verify.mockImplementation(async (token: string) => ({ ...identity, auth_time: token === 'new-sign-in' ? identity.auth_time + 1 : identity.auth_time }));
    const key = firebaseSessionRevocationId(identity)!;
    await getFirestore().collection('admin_revocations').doc(key).set({ uid: identity.uid, revokedAt: new Date() });
    expect(await verifyFirebaseIdToken('original-id-token')).toBeNull();
    expect(await verifyFirebaseIdToken('refreshed-id-token')).toBeNull();
    expect(await verifyFirebaseIdToken('new-sign-in')).toMatchObject({ uid: identity.uid });
  });

  it('fails closed on admin JWT revocation lookup errors even in non-production environments', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('STRICT_REVOCATION', '');
    vi.stubEnv('ADMIN_JWT_SECRET', 'test-fail-closed-secret');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    const { signAdminJwt, verifyAdminJwtWithRevocation } = await import('./adminAuth.js');
    const token = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test' });
    const db = getFirestore();
    vi.spyOn(db, 'getAll').mockRejectedValueOnce(new Error('Firestore unavailable'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await verifyAdminJwtWithRevocation(token)).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it('does not auto-grant admin custom claims during middleware verification and revokes removed ADMIN_EMAILS', async () => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    const { isFirebaseAdminIdentity } = await import('./firebaseAdmin.js');
    const { signAdminJwt, verifyAdminJwtWithRevocation } = await import('./adminAuth.js');

    h.verify.mockResolvedValue({
      uid: 'google-admin-1',
      email: 'admin@wawasan.test',
      email_verified: true,
      admin: false,
    });

    const next = vi.fn();
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await verifyAdminToken({ headers: { authorization: 'Bearer google-admin-token' } } as never, res as never, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(h.getUser).not.toHaveBeenCalled();
    expect(h.setCustomUserClaims).not.toHaveBeenCalled();

    // Even if a user previously held admin: true custom claim, removing them from ADMIN_EMAILS revokes access
    expect(isFirebaseAdminIdentity({ email: 'removed@wawasan.test', email_verified: true, admin: true })).toBe(false);
    h.verify.mockResolvedValue({
      uid: 'removed-admin-1',
      email: 'removed@wawasan.test',
      email_verified: true,
      admin: true,
    });
    const nextRemoved = vi.fn();
    const resRemoved = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await verifyAdminToken({ headers: { authorization: 'Bearer stale-claim-token' } } as never, resRemoved as never, nextRemoved);
    expect(nextRemoved).not.toHaveBeenCalled();
    expect(resRemoved.status).toHaveBeenCalledWith(401);

    // Admin JWT with removed email is also rejected
    vi.stubEnv('ADMIN_JWT_SECRET', 'test-email-removal-secret');
    const jwtToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test' });
    expect(await verifyAdminJwtWithRevocation(jwtToken)).not.toBeNull();
    vi.stubEnv('ADMIN_EMAILS', 'different@wawasan.test');
    expect(await verifyAdminJwtWithRevocation(jwtToken)).toBeNull();
  });

  it('rejects admin:true custom claims without a valid, verified, allowlisted email across all admin checks', async () => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    const { isFirebaseAdminIdentity } = await import('./firebaseAdmin.js');
    const { verifyAdminAuth } = await import('./routes/widgetRoutes.js');

    const invalidIdentities = [
      { admin: true },
      { admin: true, email: '' },
      { admin: true, email: '   ' },
      { admin: true, email: 'not-an-email', email_verified: true },
      { admin: true, email: 'outsider@example.com', email_verified: true },
      { admin: true, email: 'admin@wawasan.test', email_verified: false },
      { admin: true, email: 'admin@wawasan.test' },
    ];

    for (const candidate of invalidIdentities) {
      expect(isFirebaseAdminIdentity(candidate)).toBe(false);

      h.verify.mockResolvedValueOnce({ uid: 'rejected-admin', ...candidate });
      const next = vi.fn();
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await verifyAdminToken({ headers: { authorization: 'Bearer test-firebase-token' } } as never, res as never, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);

      h.verify.mockResolvedValueOnce({ uid: 'rejected-admin', ...candidate });
      const widgetRes = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      const widgetAllowed = await verifyAdminAuth({ headers: { authorization: 'Bearer test-firebase-token' } }, widgetRes, true);
      expect(widgetAllowed).toBe(false);
      expect(widgetRes.status).toHaveBeenCalledWith(401);
    }
  });

  it('rejects Admin JWTs without a valid allowlisted payload.email and allows valid verified admins', async () => {
    vi.stubEnv('ADMIN_JWT_SECRET', 'test-jwt-email-policy-secret');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    const { signAdminJwt, verifyAdminJwtWithRevocation } = await import('./adminAuth.js');
    const { verifyAdminAuth } = await import('./routes/widgetRoutes.js');

    const invalidJwts = [
      signAdminJwt({ uid: 'admin_no_email', email: undefined }),
      signAdminJwt({ uid: 'admin_empty_email', email: '' }),
      signAdminJwt({ uid: 'admin_blank_email', email: '   ' }),
      signAdminJwt({ uid: 'admin_bad_email', email: 'not-an-email' }),
      signAdminJwt({ uid: 'admin_removed_email', email: 'removed@wawasan.test' }),
    ];

    for (const badToken of invalidJwts) {
      expect(await verifyAdminJwtWithRevocation(badToken)).toBeNull();

      const next = vi.fn();
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await verifyAdminToken({ headers: { authorization: `Bearer ${badToken}` } } as never, res as never, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);

      const widgetRes = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      expect(await verifyAdminAuth({ headers: { authorization: `Bearer ${badToken}` } }, widgetRes)).toBe(false);
      expect(widgetRes.status).toHaveBeenCalledWith(401);
    }

    // A valid allow-listed admin JWT passes the verify endpoint; the removed shared-password
    // login no longer exists.
    const app = express();
    app.use(express.json());
    app.use('/api', authRoutes);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    try {
      const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'any-password' }),
      });
      expect(loginRes.status).toBe(404);

      const token = signAdminJwt({ uid: 'valid_admin', email: 'admin@wawasan.test' });
      const verifyRes = await fetch(`${baseUrl}/api/admin/verify`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(verifyRes.status).toBe(200);
      expect((await verifyRes.json()).firebaseCustomToken).toBeUndefined();
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
