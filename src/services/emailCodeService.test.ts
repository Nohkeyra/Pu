import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  auth: { currentUser: null as null | { uid: string; getIdToken: () => Promise<string> } },
  signInWithCustomToken: vi.fn(),
  createProfile: vi.fn(),
  verifyAdminSession: vi.fn(),
}));
vi.mock('@/firebaseConfig', () => ({ auth: fixture.auth, db: {} }));
vi.mock('firebase/auth', () => ({ signInWithCustomToken: fixture.signInWithCustomToken }));
vi.mock('@/services/customerProfile', () => ({ createCustomerProfileIfMissing: fixture.createProfile }));
vi.mock('@/services/adminSessionService', () => ({ verifyAndStoreAdminSession: fixture.verifyAdminSession }));

import { pendingEmailCodeRequest, requestEmailCode, signInWithEmailCode } from './emailCodeService';

const store = new Map<string, string>();
const fetchMock = vi.fn();
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const REQUEST = { requestId: 'req-1', email: 'a@example.com' };

describe('emailCodeService', () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    });
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    fixture.auth.currentUser = null;
    fixture.signInWithCustomToken.mockReset().mockResolvedValue({ user: { uid: 'u1' } });
    fixture.createProfile.mockReset().mockResolvedValue(true);
    fixture.verifyAdminSession.mockReset().mockResolvedValue({ isAdmin: false });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('remembers the request for this tab until it expires, and never the code', async () => {
    fetchMock.mockResolvedValue(answer(202, { success: true, requestId: 'req-1', expiresInSeconds: 600, resendAfterSeconds: 60 }));
    const request = await requestEmailCode(' A@Example.com ', 'bm');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'a@example.com', lang: 'bm' });
    expect(pendingEmailCodeRequest()).toEqual(request);
    expect(pendingEmailCodeRequest(request.expiresAt)).toBeNull();
  });

  it('signs in with the token, makes the profile and forgets the request', async () => {
    store.set('wawasan_email_code_request', '{}');
    fetchMock.mockResolvedValue(answer(200, { success: true, customToken: 'token' }));
    await expect(signInWithEmailCode(REQUEST, '123456')).resolves.toEqual({ uid: 'u1' });
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
    expect(fixture.signInWithCustomToken).toHaveBeenCalledWith(fixture.auth, 'token');
    expect(fixture.createProfile).toHaveBeenCalledOnce();
    expect(fixture.verifyAdminSession).toHaveBeenCalledWith({ uid: 'u1' });
    expect(store.size).toBe(0);
  });

  it.each([true, false])('checks the shared admin role after email-code sign-in (admin=%s)', async (isAdmin) => {
    const user = { uid: 'u1', email: isAdmin ? 'admin@example.com' : 'customer@example.com' };
    fixture.signInWithCustomToken.mockResolvedValue({ user });
    fixture.verifyAdminSession.mockResolvedValue({ isAdmin, token: isAdmin ? 'admin-token' : undefined });
    fetchMock.mockResolvedValue(answer(200, { success: true, customToken: 'token' }));

    await expect(signInWithEmailCode(REQUEST, '123456')).resolves.toBe(user);
    expect(fixture.verifyAdminSession).toHaveBeenCalledWith(user);
    expect(fixture.createProfile).toHaveBeenCalledWith(user);
  });

  it('sends the open session along, so an unverified account is verified and kept', async () => {
    fixture.auth.currentUser = { uid: 'u1', getIdToken: async () => 'id-token' };
    fetchMock.mockResolvedValue(answer(200, { success: true, customToken: 'token' }));
    await signInWithEmailCode(REQUEST, '123456');
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer id-token' });
  });

  it.each([
    [400, { code: 'CODE_INVALID', attemptsLeft: 3 }, 'CODE_INVALID', 3, true],
    [410, { code: 'CODE_EXPIRED' }, 'CODE_EXPIRED', undefined, false],
    [409, { code: 'USE_PASSWORD' }, 'USE_PASSWORD', undefined, false],
    [429, { error: 'Too many requests' }, 'TOO_MANY_REQUESTS', undefined, false],
    [404, 'not found', 'EMAIL_CODE_UNAVAILABLE', undefined, false],
    [500, { code: 'SOMETHING_NEW' }, 'EMAIL_CODE_UNAVAILABLE', undefined, false],
  ])('answers %i %o as %s', async (status, body, code, attemptsLeft, kept) => {
    store.set('wawasan_email_code_request', '{}');
    fetchMock.mockResolvedValue(answer(status, body));
    await expect(signInWithEmailCode(REQUEST, '000000')).rejects.toMatchObject({ code, attemptsLeft });
    expect(fixture.signInWithCustomToken).not.toHaveBeenCalled();
    expect(store.size === 1).toBe(kept);
  });

  it('keeps the request when the connection drops, so the same code can be tried again', async () => {
    store.set('wawasan_email_code_request', '{}');
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(signInWithEmailCode(REQUEST, '123456')).rejects.toMatchObject({ code: 'OFFLINE' });
    expect(store.size).toBe(1);
  });
});
