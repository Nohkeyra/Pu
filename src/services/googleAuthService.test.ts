import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDoc, setDoc } from 'firebase/firestore';
import { linkWithPopup, signInWithCustomToken, signInWithPopup, signOut } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import {
  googleAuthErrorMessage,
  isGoogleLinked,
  isGooglePopupDismissed,
  linkCurrentUserWithGoogle,
  signInWithGoogle,
} from './googleAuthService';

vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {
    static PROVIDER_ID = 'google.com';
    setCustomParameters = vi.fn();
  },
  linkWithPopup: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  signInWithCustomToken: vi.fn(),
  linkWithCredential: vi.fn(),
  signOut: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, collection, uid) => `${collection}/${uid}`),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
}));
vi.mock('@/firebaseConfig', () => ({
  auth: { currentUser: null },
  db: {},
  isNative: false,
}));
vi.mock('@/lib/api', () => ({ getApiUrl: (path: string) => path }));
vi.mock('@/services/authService', () => ({ saveAdminToken: vi.fn() }));

const existingUser = {
  uid: 'original-uid',
  email: 'example@wawasan.my',
  displayName: 'Pengguna',
  providerData: [{ providerId: 'password' }],
  getIdToken: vi.fn().mockResolvedValue('customer-id-token'),
};

describe('Google authentication and manual linking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    Object.assign(auth, { currentUser: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a minimal customer profile only when the Google UID is new', async () => {
    vi.mocked(signInWithPopup).mockResolvedValue({ user: existingUser } as never);
    vi.mocked(getDoc).mockResolvedValue({ exists: () => false } as never);
    vi.mocked(setDoc).mockResolvedValue(undefined);

    const result = await signInWithGoogle();
    expect(result.user.uid).toBe('original-uid');
    expect(result.profileReady).toBe(true);
    expect(result.isAdmin).toBe(false);
    const { saveAdminToken } = await import('@/services/authService');
    expect(saveAdminToken).not.toHaveBeenCalled();
    expect(setDoc).toHaveBeenCalledWith('users/original-uid', expect.objectContaining({
      uid: 'original-uid', email: 'example@wawasan.my', contact: '',
    }), { merge: true });
  });

  it('establishes an admin session only after the backend verifies the Google identity', async () => {
    // The server copies the admin role onto this same account; a fresh token carries it.
    const googleUser = {
      ...existingUser,
      email: 'admin@example.com',
      emailVerified: true,
      getIdToken: vi.fn()
        .mockResolvedValueOnce('google-id-token')
        .mockResolvedValueOnce('admin-claim-id-token'),
    };
    vi.mocked(signInWithPopup).mockResolvedValue({ user: googleUser } as never);
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true } as never);
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ claimsUpdated: true }),
    } as Response);

    const result = await signInWithGoogle();

    expect(fetch).toHaveBeenCalledWith('/api/admin/verify', {
      headers: { Authorization: 'Bearer google-id-token' },
    });
    expect(signInWithCustomToken).not.toHaveBeenCalled();
    expect(result.user.uid).toBe(existingUser.uid);
    const { saveAdminToken } = await import('@/services/authService');
    expect(saveAdminToken).toHaveBeenCalledWith('admin-claim-id-token');
    expect(result.isAdmin).toBe(true);
  });

  it('admin gate: signs a non-admin Google account straight out with no customer profile', async () => {
    vi.mocked(signInWithPopup).mockResolvedValue({ user: existingUser } as never);
    vi.mocked(getDoc).mockResolvedValue({ exists: () => false } as never);
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 403 } as Response);

    await expect(signInWithGoogle({ requireAdmin: true })).rejects.toMatchObject({ code: 'auth/not-admin' });
    expect(signOut).toHaveBeenCalledWith(auth);
    expect(setDoc).not.toHaveBeenCalled();
    const { saveAdminToken } = await import('@/services/authService');
    expect(saveAdminToken).not.toHaveBeenCalled();
    expect(googleAuthErrorMessage({ code: 'auth/not-admin' }, 'bm', 'admin')).toContain('tiada akses admin');
  });

  it('signs a customer in with Google while the admin check returns 503', async () => {
    vi.mocked(signInWithPopup).mockResolvedValue({ user: existingUser } as never);
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true } as never);
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 503 } as Response);

    await expect(signInWithGoogle()).resolves.toMatchObject({ isAdmin: false, profileReady: true });
    expect(signOut).not.toHaveBeenCalled();
    const { saveAdminToken } = await import('@/services/authService');
    expect(saveAdminToken).not.toHaveBeenCalled();
  });

  it('admin gate: a failed check signs out, saves nothing and can be tried again', async () => {
    vi.mocked(signInWithPopup).mockResolvedValue({ user: existingUser } as never);
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 503 } as Response);

    await expect(signInWithGoogle({ requireAdmin: true })).rejects.toMatchObject({ code: 'auth/admin-check-unavailable' });
    expect(signOut).toHaveBeenCalledWith(auth);
    expect(setDoc).not.toHaveBeenCalled();
    const { saveAdminToken } = await import('@/services/authService');
    expect(saveAdminToken).not.toHaveBeenCalled();
    expect(googleAuthErrorMessage({ code: 'auth/admin-check-unavailable' }, 'bm', 'admin')).toContain('cuba lagi');
  });

  it('admin gate: keeps a server-verified admin signed in', async () => {
    const adminUser = { ...existingUser, email: 'admin@example.com', getIdToken: vi.fn().mockResolvedValue('admin-id-token') };
    vi.mocked(signInWithPopup).mockResolvedValue({ user: adminUser } as never);
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true } as never);
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({}) } as Response);

    const result = await signInWithGoogle({ requireAdmin: true });
    expect(result.isAdmin).toBe(true);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('admin gate: tells a signed-in customer to sign out first', () => {
    const message = googleAuthErrorMessage({ code: 'auth/already-authenticated' }, 'bm', 'admin');
    expect(message).toContain('Log keluar dahulu');
    expect(message).not.toContain('Tetapan');
  });

  it('does not overwrite the existing Firestore customer profile', async () => {
    vi.mocked(signInWithPopup).mockResolvedValue({ user: existingUser } as never);
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true } as never);

    await signInWithGoogle();
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('links Google using the signed-in account and preserves the UID', async () => {
    Object.assign(auth, { currentUser: existingUser });
    vi.mocked(linkWithPopup).mockResolvedValue({
      user: { ...existingUser, providerData: [{ providerId: 'google.com' }] },
    } as never);

    const linkedUser = await linkCurrentUserWithGoogle();
    expect(linkWithPopup).toHaveBeenCalledWith(existingUser, expect.anything());
    expect(linkedUser.uid).toBe(existingUser.uid);
    expect(isGoogleLinked(linkedUser)).toBe(true);
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('does not switch away from an existing email/password session', async () => {
    Object.assign(auth, { currentUser: existingUser });
    await expect(signInWithGoogle()).rejects.toMatchObject({ code: 'auth/already-authenticated' });
    expect(signInWithPopup).not.toHaveBeenCalled();
  });

  it('rejects linking if no one is signed in', async () => {
    await expect(linkCurrentUserWithGoogle()).rejects.toMatchObject({ code: 'auth/requires-login' });
    expect(linkWithPopup).not.toHaveBeenCalled();
  });

  it('surfaces the existing-email conflict without an automatic account merge', async () => {
    const error = { code: 'auth/account-exists-with-different-credential' };
    vi.mocked(signInWithPopup).mockRejectedValue(error);

    await expect(signInWithGoogle()).rejects.toEqual(error);
    expect(googleAuthErrorMessage(error, 'bm', 'signin')).toContain('kata laluan');
    expect(googleAuthErrorMessage(error, 'bm', 'signin')).toContain('Hubungkan ke Akaun Google');
    expect(linkWithPopup).not.toHaveBeenCalled();
  });

  it('does not treat a deliberately closed popup as a failed login', () => {
    expect(isGooglePopupDismissed({ code: 'auth/popup-closed-by-user' })).toBe(true);
    expect(isGooglePopupDismissed({ code: 'auth/popup-blocked' })).toBe(false);
  });
});
