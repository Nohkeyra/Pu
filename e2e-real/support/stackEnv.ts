/**
 * Settings shared by playwright.real.config.ts (which starts the stack) and the
 * real-stack specs (which call it). Every value here is a throwaway for the local
 * emulators: the demo-* Firebase project never reaches a real Google project, and
 * the secrets only exist inside this test run.
 */
export const REAL_STACK_PORT = 3100;
export const REAL_STACK_URL = `http://127.0.0.1:${REAL_STACK_PORT}`;
export const FIREBASE_PROJECT_ID = 'demo-wawasan';
export const AUTH_EMULATOR_URL = 'http://127.0.0.1:9099';
export const FIRESTORE_EMULATOR_URL = 'http://127.0.0.1:8080';

/** Every mail the server sends lands in support/mailSink.mjs and goes no further. */
export const MAIL_SINK_SMTP_PORT = 3125;
export const MAIL_SINK_HTTP_PORT = 3126;
export const MAIL_SINK_URL = `http://127.0.0.1:${MAIL_SINK_HTTP_PORT}`;

export const ADMIN_EMAIL = 'admin@wawasan-e2e.test';
export const CUSTOMER_EMAIL = 'pelanggan@wawasan-e2e.test';
export const OTHER_CUSTOMER_EMAIL = 'pelanggan.lain@wawasan-e2e.test';
export const TEST_PASSWORD = 'e2e-Passw0rd!';

export const PAYMENT_WEBHOOK_SECRET = 'e2e-only-payment-webhook-secret-0123456789';
export const PAYMENT_ADVICE_DOMAIN = 'bank-e2e.test';

export const REAL_STACK_SERVER_ENV: Record<string, string> = {
  // GitHub Actions sets CI=true, and server/firebaseAdmin.ts swaps in its in-memory
  // Firestore whenever CI is set. Clear it so the server uses the emulator like Render
  // uses real Firestore.
  CI: '',
  NODE_ENV: 'production',
  VITE_FIREBASE_PREVIEW: 'true',
  PORT: String(REAL_STACK_PORT),
  ADMIN_EMAILS: ADMIN_EMAIL,
  JWT_SECRET: 'e2e-only-admin-jwt-secret-0123456789abcdef0123456789',
  ADMIN_JWT_SECRET: 'e2e-only-code-hash-secret-0123456789abcdef0123456789',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: String(MAIL_SINK_SMTP_PORT),
  SMTP_USER: 'app@wawasan-e2e.test',
  SMTP_PASS: 'e2e-only-smtp',
  PAYMENT_WEBHOOK_SECRET,
  PAYMENT_ADVICE_ALLOWED_DOMAINS: PAYMENT_ADVICE_DOMAIN,
};
