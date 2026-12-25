import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveAdminToken } from '@/services/authService';
import { verifyAndStoreAdminSession, AdminVerificationError } from './adminSessionService';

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
