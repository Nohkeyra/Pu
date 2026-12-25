import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// Static render of the sign-in sheet: the admin gate and the customer sheet differ only
// in copy, the register link and the Google handler (requireAdmin), never in Google itself.
vi.mock('@/firebaseConfig', () => ({ auth: { currentUser: null }, db: {}, isNative: false }));
vi.mock('firebase/auth', () => ({ signInWithCustomToken: vi.fn() }));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), getDoc: vi.fn(), setDoc: vi.fn() }));
vi.mock('@/context/LanguageContext', () => ({ useLanguage: () => ({ language: 'en', t: (key: string) => key }) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/ui/useOverlayAccessibility', () => ({ useOverlayAccessibility: () => undefined }));
vi.mock('@/hooks/admin/useAdminBiometric', () => ({
  useAdminBiometric: () => ({ authenticateBiometric: vi.fn(), loginWithPassword: vi.fn() }),
}));
vi.mock('@/services/adminSessionService', () => ({ signInWithPasswordAndVerifyAdmin: vi.fn() }));
vi.mock('@/services/googleAuthService', () => ({
  signInWithGoogle: vi.fn(),
  googleAuthErrorMessage: vi.fn(),
  isGooglePopupDismissed: vi.fn(),
}));
vi.mock('@/services/authService', () => ({
  checkBiometricAvailability: vi.fn().mockResolvedValue({ isAvailable: false }),
  storeCustomerBiometricCredentials: vi.fn(),
  authenticateCustomerWithBiometrics: vi.fn(),
  deleteCustomerBiometricCredentials: vi.fn(),
  isAdminBiometricsEnabledOnDevice: vi.fn(),
  isCustomerBiometricsEnabledOnDevice: vi.fn(),
  isStaleCredentialError: vi.fn(),
  setAdminBiometricUnlocked: vi.fn(),
}));
vi.mock('../ui/presentation.css', () => ({}));
vi.mock('./google-auth.css', () => ({}));

async function render(isAdminAuth: boolean, props: { verifyEmail?: string; onVerifyByLink?: () => void } = {}) {
  const { default: AuthModal } = await import('./AuthModal');
  return renderToStaticMarkup(React.createElement(AuthModal, { isOpen: true, onClose: () => {}, isAdminAuth, ...props }));
}

describe('sign-in sheet: admin gate versus customer', () => {
  it('admin gate offers Google sign-in and admin copy, without customer registration', async () => {
    const html = await render(true);
    expect(html).toContain('Sign in with Google');
    expect(html).toContain('Use an administrator email or Google account');
    expect(html).not.toContain('Register account');
    expect(html).not.toContain('catering invoice history');
    // Administrators never sign in with an e-mail code: the server refuses them too.
    expect(html).toContain('id="auth-password"');
    expect(html).not.toContain('email_code_send');
    expect(html).not.toContain('auth_use_code');
  });

  it('customer sheet starts with Google, then an e-mail code, with the password behind a link', async () => {
    const html = await render(false);
    expect(html).toContain('auth_google_continue');
    expect(html.indexOf('auth_google_continue')).toBeLessThan(html.indexOf('id="auth-code-email"'));
    expect(html).toContain('email_code_send');
    expect(html).toContain('auth_use_password');
    expect(html).not.toContain('id="auth-password"');
    expect(html).toContain('catering invoice history');
  });

  it('verifying the address of a signed-in account asks for the code and nothing else', async () => {
    const html = await render(false, { verifyEmail: 'pelanggan@example.com', onVerifyByLink: () => {} });
    expect(html).toContain('auth_verify_title');
    expect(html).toContain('email_code_send');
    expect(html).toContain('auth_verify_link_instead');
    expect(html).not.toContain('auth_google_continue');
    expect(html).not.toContain('id="auth-code-email"');
    expect(html).not.toContain('auth_use_password');
  });
});
