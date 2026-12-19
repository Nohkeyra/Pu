import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getFirestore,
  grantAdminClaim,
  reconcileAdminClaims,
  revokeAdminClaim,
  verifyFirebaseIdToken,
} from './firebaseAdmin.js';

const h = vi.hoisted(() => ({
  verify: vi.fn(),
  getUser: vi.fn(),
  setCustomUserClaims: vi.fn(),
  revokeRefreshTokens: vi.fn(),
  listUsers: vi.fn(),
}));
vi.mock('./config.js', async importOriginal => {
  const config = await importOriginal<typeof import('./config.js')>();
  return { ...config, firebaseConfig: { ...config.firebaseConfig, projectId: 'wawasan-staging-test' } };
});
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: h.verify,
    getUser: h.getUser,
    setCustomUserClaims: h.setCustomUserClaims,
    revokeRefreshTokens: h.revokeRefreshTokens,
    listUsers: h.listUsers,
  }),
}));
vi.mock('firebase-admin/app', async importOriginal => ({
  ...await importOriginal<typeof import('firebase-admin/app')>(),
  getApps: () => [{}],
}));

const admin = { uid: 'noh_uid', email: 'Admin@Wawasan.test', emailVerified: true, customClaims: { tier: 'x' } };
const customer = { uid: 'customer_uid', email: 'customer@example.com', emailVerified: true, customClaims: { admin: true } };
const unverified = { uid: 'unverified_uid', email: 'admin@wawasan.test', emailVerified: false, customClaims: undefined };

async function revocation(uid: string) {
  return getFirestore().collection('admin_revocations').doc(`admin_${uid}`).get();
}

describe('admin role comes only from ADMIN_EMAILS', () => {
  beforeEach(() => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

  it('grants the claim only to an allow-listed account with a verified e-mail, keeping other claims', async () => {
    h.getUser.mockResolvedValueOnce(admin);
    expect(await grantAdminClaim('noh_uid')).toBe(true);
    expect(h.setCustomUserClaims).toHaveBeenCalledWith('noh_uid', { tier: 'x', admin: true });

    h.getUser.mockResolvedValueOnce(unverified);
    expect(await grantAdminClaim('unverified_uid')).toBe(false);
    h.getUser.mockResolvedValueOnce({ ...admin, customClaims: { admin: true } });
    expect(await grantAdminClaim('noh_uid')).toBe(false);
    expect(h.setCustomUserClaims).toHaveBeenCalledTimes(1);
  });

  it('removes the claim, ends every session and records the revocation for a removed admin', async () => {
    h.getUser.mockResolvedValueOnce({ ...customer, customClaims: { admin: true, tier: 'y' } });
    expect(await revokeAdminClaim('customer_uid')).toBe(true);
    expect(h.setCustomUserClaims).toHaveBeenCalledWith('customer_uid', { tier: 'y' });
    expect(h.revokeRefreshTokens).toHaveBeenCalledWith('customer_uid');
    expect(typeof (await revocation('customer_uid')).data()?.revokedBefore).toBe('number');
  });

  it('never demotes an account that ADMIN_EMAILS still allows, whatever its token says', async () => {
    h.getUser.mockResolvedValueOnce(admin);
    expect(await revokeAdminClaim('noh_uid')).toBe(false);
    expect(h.setCustomUserClaims).not.toHaveBeenCalled();
    expect(h.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('rejects a token that still says admin after the e-mail left ADMIN_EMAILS', async () => {
    h.verify.mockResolvedValueOnce({ uid: 'customer_uid', email: 'customer@example.com', email_verified: true, admin: true, auth_time: 1 });
    h.getUser.mockResolvedValueOnce(customer);
    expect(await verifyFirebaseIdToken('stale-admin-token')).toBeNull();
    expect(h.revokeRefreshTokens).toHaveBeenCalledWith('customer_uid');

    // A token missing fields for a real admin is not a reason to sign the admin out.
    h.verify.mockResolvedValueOnce({ uid: 'noh_uid', email: 'admin@wawasan.test', admin: true, auth_time: 1 });
    h.getUser.mockResolvedValueOnce(admin);
    expect(await verifyFirebaseIdToken('token-without-email-verified')).toMatchObject({ uid: 'noh_uid' });
    expect(h.revokeRefreshTokens).toHaveBeenCalledTimes(1);
  });

  it('reconciles every account with ADMIN_EMAILS and ends old shared-password sessions', async () => {
    const legacy = { uid: 'admin_0123456789ab', email: 'admin@wawasan.test', customClaims: undefined };
    h.listUsers
      .mockResolvedValueOnce({ users: [admin, customer], pageToken: 'next' })
      .mockResolvedValueOnce({ users: [unverified, legacy], pageToken: undefined });
    h.getUser.mockImplementation(async (uid: string) => [admin, customer, unverified, legacy].find(u => u.uid === uid));

    const result = await reconcileAdminClaims();
    expect(result).toEqual({ granted: 1, revoked: 1, legacyEnded: 1 });
    expect(h.setCustomUserClaims).toHaveBeenCalledWith('noh_uid', { tier: 'x', admin: true });
    expect(h.setCustomUserClaims).toHaveBeenCalledWith('customer_uid', null);
    expect(h.revokeRefreshTokens).toHaveBeenCalledWith('admin_0123456789ab');
    expect(h.setCustomUserClaims).not.toHaveBeenCalledWith('unverified_uid', expect.anything());
    expect((await revocation('admin_0123456789ab')).exists).toBe(true);
    // The old /api/admin/login JWT uid (sha256 of the first ADMIN_EMAILS entry) is ended too.
    const { createHash } = await import('node:crypto');
    const sharedUid = 'admin_' + createHash('sha256').update('admin@wawasan.test').digest('hex').slice(0, 12);
    expect((await revocation(sharedUid)).exists).toBe(true);
  });
});
