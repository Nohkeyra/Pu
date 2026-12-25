import { expect, type APIRequestContext, type Page } from '@playwright/test';
import {
  AUTH_EMULATOR_URL,
  FIREBASE_PROJECT_ID,
  FIRESTORE_EMULATOR_URL,
  PAYMENT_ADVICE_DOMAIN,
  PAYMENT_WEBHOOK_SECRET,
  TEST_PASSWORD,
} from './stackEnv';

export interface TestUser {
  uid: string;
  email: string;
  idToken: string;
}

const identity = (path: string) => `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/${path}`;

async function signIn(request: APIRequestContext, email: string) {
  const res = await request.post(identity('accounts:signInWithPassword?key=demo-key'), {
    data: { email, password: TEST_PASSWORD, returnSecureToken: true },
  });
  expect(res.status(), `sign in ${email}`).toBe(200);
  return res.json() as Promise<{ localId: string; idToken: string }>;
}

/** An Auth emulator account with a verified e-mail, as the app requires for orders
 *  and admin access. Reuses the account when the emulator already has it. */
export async function verifiedUser(request: APIRequestContext, email: string): Promise<TestUser> {
  const created = await request.post(identity('accounts:signUp?key=demo-key'), {
    data: { email, password: TEST_PASSWORD, returnSecureToken: true },
  });
  const uid = created.ok() ? (await created.json()).localId as string : (await signIn(request, email)).localId;
  // "Bearer owner" is the emulator's admin credential: it only exists on the emulator.
  const updated = await request.post(identity(`projects/${FIREBASE_PROJECT_ID}/accounts:update`), {
    headers: { Authorization: 'Bearer owner' },
    data: { localId: uid, emailVerified: true },
  });
  expect(updated.status(), `verify ${email}`).toBe(200);
  // A fresh token carries email_verified: true.
  const session = await signIn(request, email);
  return { uid, email, idToken: session.idToken };
}

type FirestoreValue = Record<string, unknown>;

function plain(value: FirestoreValue): unknown {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return value.booleanValue;
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return value.timestampValue;
  if ('mapValue' in value) {
    const fields = (value.mapValue as { fields?: Record<string, FirestoreValue> }).fields ?? {};
    return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, plain(v)]));
  }
  if ('arrayValue' in value) {
    return ((value.arrayValue as { values?: FirestoreValue[] }).values ?? []).map(plain);
  }
  return value;
}

/** Reads an order straight from the Firestore emulator, past the app and its rules. */
export async function readOrder(request: APIRequestContext, orderId: string): Promise<Record<string, unknown>> {
  const res = await request.get(
    `${FIRESTORE_EMULATOR_URL}/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/orders/${orderId}`,
    { headers: { Authorization: 'Bearer owner' } },
  );
  expect(res.status(), `read order ${orderId}`).toBe(200);
  const doc = await res.json() as { fields?: Record<string, FirestoreValue> };
  return Object.fromEntries(Object.entries(doc.fields ?? {}).map(([k, v]) => [k, plain(v)]));
}

/** An invoice from some days ago. Only the emulator lets a test turn back the billing date. */
export async function backdateBilling(request: APIRequestContext, orderId: string, days: number): Promise<void> {
  const res = await request.patch(
    `${FIRESTORE_EMULATOR_URL}/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/orders/${orderId}?updateMask.fieldPaths=billedAt`,
    {
      headers: { Authorization: 'Bearer owner' },
      data: { fields: { billedAt: { stringValue: new Date(Date.now() - days * 86_400_000).toISOString() } } },
    },
  );
  expect(res.status(), `backdate order ${orderId}`).toBe(200);
}

/** A weekday at least nine days ahead (Malaysia time), clear of the 12-hour notice rule.
 *  Orders use 60 pax, the weekend and public holiday minimum, so a holiday still passes. */
export function upcomingWeekday(): string {
  const day = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

export function orderPayload(customer: TestUser, name: string, runId: string, quantity = 60) {
  return {
    name,
    contact: '012-345 6789',
    email: customer.email,
    company: 'Syarikat Ujian Sdn Bhd',
    eventDate: upcomingWeekday(),
    time: '12:00',
    meals: ['lunch'],
    quantity,
    preparationType: 'meal_box',
    dishes: ['Asam Pedas'],
    venue: 'Dewan Ujian, Presint 2, Putrajaya',
    deliveryMethod: 'delivery',
    userId: customer.uid,
    lang: 'en',
    idempotencyKey: `e2e-real-${runId}-${name.replace(/\W+/g, '-').toLowerCase()}`,
  };
}

export function paymentAdvice(messageId: string, invoiceNo: string, amount: string) {
  return {
    headers: { 'x-payment-webhook-secret': PAYMENT_WEBHOOK_SECRET },
    data: {
      messageId,
      subject: `Payment Advice ${invoiceNo}`,
      from: `Akaun Bayaran <payments@${PAYMENT_ADVICE_DOMAIN}>`,
      text: `Dear Sir/Madam, please find payment advice for invoice ${invoiceNo}. Amount paid: RM ${amount}. Thank you.`,
      receivedAt: new Date().toISOString(),
    },
  };
}

export function bearer(user: TestUser) {
  return { Authorization: `Bearer ${user.idToken}` };
}

/** Collects what a production build would hide: uncaught errors and policy blocks.
 *  Call before the first navigation, then check `problems` at the end. */
export function watchPage(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy|Refused to (load|execute|connect|frame)/i.test(message.text())) {
      problems.push(`policy: ${message.text()}`);
    }
  });
  return problems;
}

/** The app's own update notice can cover the top of the page; close it when it shows. */
export async function closeUpdateNotice(page: Page) {
  const close = page.getByRole('button', { name: 'Close notification' });
  if (await close.isVisible().catch(() => false)) await close.click();
}
