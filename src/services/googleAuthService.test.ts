import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDoc, setDoc } from 'firebase/firestore';
import { linkWithPopup, signInWithCustomToken, signInWithPopup } from 'firebase/auth';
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
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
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
    const googleUser = {
      ...existingUser,
      email: 'madnor.noisy@gmail.com',
      emailVerified: true,
      getIdToken: vi.fn().mockResolvedValue('google-id-token'),
    };
    const adminUser = {
      ...googleUser,
      getIdToken: vi.fn().mockResolvedValue('admin-claim-id-token'),
    };
    vi.mocked(signInWithPopup).mockResolvedValue({ user: googleUser } as never);
    vi.mocked(signInWithCustomToken).mockResolvedValue({ user: adminUser } as never);
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true } as never);
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ firebaseCustomToken: 'server-minted-admin-custom-token' }),
    } as Response);

    const result = await signInWithGoogle();

    expect(fetch).toHaveBeenCalledWith('/api/admin/verify', {
      headers: { Authorization: 'Bearer google-id-token' },
    });
    expect(signInWithCustomToken).toHaveBeenCalledWith(auth, 'server-minted-admin-custom-token');
    const { saveAdminToken } = await import('@/services/authService');
    expect(saveAdminToken).toHaveBeenCalledWith('admin-claim-id-token');
    expect(result.isAdmin).toBe(true);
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
