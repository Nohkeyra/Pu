import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getStoredAdminToken, saveAdminToken } from '@/services/authService';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import {
  verifyAndStoreAdminSession, signInWithPasswordAndVerifyAdmin, adminSessionAfterSignIn,
  SIGN_IN_CHECK_WAIT_MS, SIGN_IN_CHECK_RETRY_MS, restoreAdminToken } from './adminSessionService';

vi.mock('firebase/auth', () => ({ signInWithEmailAndPassword: vi.fn() }));
vi.mock('@/firebaseConfig', () => ({ auth: {} }));
vi.mock('@/services/authService', () => ({ saveAdminToken: vi.fn(), getStoredAdminToken: vi.fn() }));
vi.mock('@/lib/api', () => ({ getApiUrl: (path: string) => path }));

const user = {
  getIdToken: vi.fn().mockResolvedValue('firebase-id-token'),
};

const response = (status: number, body: unknown = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  json: vi.fn().mockResolvedValue(body),
}) as unknown as Response;

describe('verifyAndStoreAdminSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn());
    user.getIdToken.mockResolvedValue('firebase-id-token');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stores a server-verified admin token before the caller can navigate', async () => {
    vi.mocked(fetch).mockResolvedValue(response(200, { claimsUpdated: true }));
    user.getIdToken.mockResolvedValueOnce('stale-id-token').mockResolvedValueOnce('admin-claim-token');

    await expect(verifyAndStoreAdminSession(user as never)).resolves.toEqual({
      isAdmin: true,
      token: 'admin-claim-token',
    });
    expect(fetch).toHaveBeenCalledWith('/api/admin/verify', {
      headers: { Authorization: 'Bearer stale-id-token' },
    });
    expect(saveAdminToken).toHaveBeenCalledWith('admin-claim-token');
  });

  it.each([true, false])('password sign-in applies the shared role check for admin and customer (admin=%s)', async (isAdmin) => {
    const signedInUser = { uid: 'u-password', getIdToken: vi.fn().mockResolvedValue('password-id-token') };
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user: signedInUser } as never);
    vi.mocked(fetch).mockResolvedValue(response(isAdmin ? 200 : 403, { claimsUpdated: false }));

    const result = await signInWithPasswordAndVerifyAdmin('person@example.com', 'password');
    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(auth, 'person@example.com', 'password');
    expect(result.user).toBe(signedInUser);
    expect(result.isAdmin).toBe(isAdmin);
    expect(saveAdminToken).toHaveBeenCalledTimes(isAdmin ? 1 : 0);
  });

  it.each([401, 403])('treats HTTP %i as a confirmed non-admin without saving a token', async (status) => {
    vi.mocked(fetch).mockResolvedValue(response(status));
    await expect(verifyAndStoreAdminSession(user as never)).resolves.toEqual({ isAdmin: false });
    expect(saveAdminToken).not.toHaveBeenCalled();
  });

  it.each([429, 503])('does not misclassify HTTP %i as a customer', async (status) => {
    vi.mocked(fetch).mockResolvedValue(response(status));
    await expect(verifyAndStoreAdminSession(user as never)).rejects.toMatchObject({
      name: 'AdminVerificationError',
      status,
    });
    expect(saveAdminToken).not.toHaveBeenCalled();
  });

  it('preserves the distinction between offline errors and a confirmed non-admin', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(verifyAndStoreAdminSession(user as never)).rejects.toThrow('Failed to fetch');
    expect(saveAdminToken).not.toHaveBeenCalled();
  });
});

describe('sign-in while the role check cannot answer', () => {
  const account = (claims: Record<string, unknown> = {}) => ({
    uid: 'u1',
    getIdToken: vi.fn().mockResolvedValue('firebase-id-token'),
    getIdTokenResult: vi.fn().mockResolvedValue({ claims }),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn());
    Object.assign(auth, { currentUser: { uid: 'u1' } });
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Object.assign(auth, { currentUser: undefined });
  });

  it.each([429, 500, 503])('signs a customer in with a password when the check returns %i', async (status) => {
    const customer = account();
    vi.mocked(signInWithEmailAndPassword).mockResolvedValue({ user: customer } as never);
    vi.mocked(fetch).mockResolvedValue(response(status));

    await expect(signInWithPasswordAndVerifyAdmin('c@example.com', 'secret'))
      .resolves.toEqual({ isAdmin: false, user: customer });
    expect(saveAdminToken).not.toHaveBeenCalled();
  });

  it('signs a customer in while offline', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(adminSessionAfterSignIn(account() as never)).resolves.toEqual({ isAdmin: false });
    expect(saveAdminToken).not.toHaveBeenCalled();
  });

  it('stops waiting for a server that does not answer', async () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}) as never);
    const result = adminSessionAfterSignIn(account() as never);
    await vi.advanceTimersByTimeAsync(SIGN_IN_CHECK_WAIT_MS);
    await expect(result).resolves.toEqual({ isAdmin: false });
  });

  it('keeps an account with the server admin claim on its way to the admin screens', async () => {
    vi.mocked(fetch).mockResolvedValue(response(503));
    await expect(adminSessionAfterSignIn(account({ admin: true }) as never))
      .resolves.toEqual({ isAdmin: true, token: 'firebase-id-token' });
    expect(saveAdminToken).toHaveBeenCalledWith('firebase-id-token');
  });

  it('saves the admin session when a later try gets an answer', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(response(503)).mockResolvedValueOnce(response(200));
    await adminSessionAfterSignIn(account() as never);
    expect(saveAdminToken).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SIGN_IN_CHECK_RETRY_MS[0]);
    expect(saveAdminToken).toHaveBeenCalledWith('firebase-id-token');
  });

  it('does not try again after the account signed out', async () => {
    vi.mocked(fetch).mockResolvedValue(response(503));
    await adminSessionAfterSignIn(account() as never);
    Object.assign(auth, { currentUser: null });
    await vi.advanceTimersByTimeAsync(SIGN_IN_CHECK_RETRY_MS.reduce((a, b) => a + b, 0));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(saveAdminToken).not.toHaveBeenCalled();
  });
});

describe('a signed-in admin whose saved token is gone', () => {
  const account = (admin: boolean) => ({
    uid: 'u1',
    getIdTokenResult: vi.fn(async () => ({ claims: { admin } })),
    getIdToken: vi.fn(async () => 'fresh-token'),
  });

  beforeEach(() => {
    vi.mocked(saveAdminToken).mockClear();
    vi.mocked(getStoredAdminToken).mockReset().mockResolvedValue(null);
  });

  async function restore(user: ReturnType<typeof account>, signedInUid = 'u1') {
    const { auth } = await import('@/firebaseConfig');
    Object.assign(auth, { currentUser: { uid: signedInUid } });
    await restoreAdminToken(user as never);
  }

  it('gets the token back', async () => {
    await restore(account(true));
    expect(saveAdminToken).toHaveBeenCalledWith('fresh-token');
  });

  it.each([
    ['a customer', account(false), 'u1', null],
    ['an account that has signed out meanwhile', account(true), 'u2', null],
    ['a session that still has its token', account(true), 'u1', 'saved-token'],
  ] as const)('saves nothing for %s', async (_name, user, signedInUid, saved) => {
    vi.mocked(getStoredAdminToken).mockResolvedValue(saved);
    await restore(user, signedInUid);
    expect(saveAdminToken).not.toHaveBeenCalled();
  });
});
