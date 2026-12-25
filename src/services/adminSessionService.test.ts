import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveAdminToken } from '@/services/authService';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { verifyAndStoreAdminSession, signInWithPasswordAndVerifyAdmin } from './adminSessionService';

vi.mock('firebase/auth', () => ({ signInWithEmailAndPassword: vi.fn() }));
vi.mock('@/firebaseConfig', () => ({ auth: {} }));
vi.mock('@/services/authService', () => ({ saveAdminToken: vi.fn() }));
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
