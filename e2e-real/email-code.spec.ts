import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { ADMIN_EMAIL, AUTH_EMULATOR_URL, MAIL_SINK_URL, TEST_PASSWORD } from './support/stackEnv';
import { bearer, closeUpdateNotice, orderPayload, upcomingWeekday, watchPage, type TestUser } from './support/realStack';

/**
 * Sign-in with a code by e-mail, end to end: the mail is a real one (caught by
 * support/mailSink.mjs), and the session comes from the Auth emulator. The unit tests
 * cannot show that Firebase puts a verified address in the token, or that an order and
 * an account deletion accept that session.
 */
test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);
const address = (name: string) => `${name}.${runId}@wawasan-e2e.test`;

async function mailsTo(request: APIRequestContext, email: string): Promise<string[]> {
  const all = await (await request.get(MAIL_SINK_URL)).json() as { to: string[]; raw: string }[];
  return all.filter((mail) => mail.to.includes(email)).map((mail) => mail.raw);
}

const subjectOf = (raw: string) => raw.match(/^Subject: (.*(?:\r\n[ \t].*)*)/m)![1];

/** The newest code sent to the address, once `count` codes have come. */
async function codeFor(request: APIRequestContext, email: string, count = 1): Promise<string> {
  const codes = async () => (await mailsTo(request, email)).flatMap((raw) => subjectOf(raw).match(/^\d{6}(?= )/) ?? []);
  await expect.poll(async () => (await codes()).length, { timeout: 15_000 }).toBe(count);
  return (await codes()).at(-1)!;
}

async function askForCode(request: APIRequestContext, email: string) {
  const res = await request.post('/api/auth/email-code', { data: { email, lang: 'en' } });
  expect(res.status()).toBe(202);
  return res.json() as Promise<Record<string, unknown> & { requestId: string }>;
}

const identity = (path: string) => `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/${path}?key=demo-key`;

async function register(request: APIRequestContext, email: string): Promise<TestUser> {
  const res = await request.post(identity('accounts:signUp'), { data: { email, password: TEST_PASSWORD, returnSecureToken: true } });
  expect(res.status()).toBe(200);
  const { localId, idToken } = await res.json();
  return { uid: localId, email, idToken };
}

async function signInWithToken(request: APIRequestContext, email: string, customToken: string): Promise<TestUser & { claims: Record<string, unknown> }> {
  const res = await request.post(identity('accounts:signInWithCustomToken'), { data: { token: customToken, returnSecureToken: true } });
  expect(res.status()).toBe(200);
  const { idToken } = await res.json();
  const claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString());
  return { uid: claims.user_id, email, idToken, claims };
}

async function orderToReview(page: Page) {
  await page.goto('/#/order');
  await closeUpdateNotice(page);
  await page.locator('[data-tour="step1-event-type"] button').last().click({ timeout: 30_000 });
  await page.locator('[data-tour="step1-meal-tengahari"]').click();
  // The smallest order that passes on any day.
  await page.locator('[data-tour="step1-next"]').click();
  await page.locator('[data-tour="step2-next"]').click();
  await page.locator('#contact-name').fill('Nama Ditaip');
  await page.locator('#contact-phone').fill('0100000000');
  await page.locator('#contact-email').fill('penerima@wawasan-e2e.test');
  await page.locator('#event-date').fill(upcomingWeekday());
  await page.locator('#event-time').fill('12:00');
  await page.getByRole('radio', { name: /Self-pickup/ }).click();
  await page.locator('[data-tour="step3-next"]').click();
}

test('a new customer orders with only a code, and can delete that account with a code', async ({ page, request }) => {
  const email = address('baharu');
  const problems = watchPage(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await orderToReview(page);

  await page.locator('[data-tour="step4-sign-in"]').getByRole('button', { name: 'Use an email code' }).click();
  await page.locator('#auth-code-email').fill(email);
  await page.getByRole('button', { name: 'Send me a code' }).click();
  await expect(page.locator('#auth-code')).toBeFocused({ timeout: 20_000 });
  await page.locator('#auth-code').pressSequentially(await codeFor(request, email));

  const submit = page.locator('[data-tour="step4-submit"]');
  await expect(submit).toBeFocused({ timeout: 20_000 });
  const sent = page.waitForResponse((res) => res.url().endsWith('/api/orders') && res.request().method() === 'POST');
  await submit.click();
  const response = await sent;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON()).toMatchObject({ name: 'Nama Ditaip', email: 'penerima@wawasan-e2e.test' });
  await expect(page.locator('#booking-sent-heading')).toBeVisible({ timeout: 20_000 });

  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Delete account', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Send me a code' }).click();
  await expect(dialog.locator('#delete-account-code')).toBeVisible({ timeout: 20_000 });
  await dialog.locator('#delete-account-code').fill(await codeFor(request, email, 2));
  await dialog.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  const lookup = await request.post(`${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/projects/demo-wawasan/accounts:lookup`, {
    headers: { Authorization: 'Bearer owner' }, data: { email: [email] },
  });
  expect((await lookup.json()).users ?? []).toEqual([]);
  expect(problems).toEqual([]);
});

test('someone who registered another person’s address first gets nothing from its owner’s code', async ({ request }) => {
  const email = address('mangsa');
  const squatter = await register(request, email);
  const { requestId } = await askForCode(request, email);
  const verified = await request.post('/api/auth/email-code/verify', { data: { requestId, email, code: await codeFor(request, email) } });
  expect(verified.status()).toBe(200);
  const owner = await signInWithToken(request, email, (await verified.json()).customToken);
  expect(owner.uid).not.toBe(squatter.uid);
  expect(owner.claims).toMatchObject({ email, email_verified: true });
  expect(owner.claims).not.toHaveProperty('admin');

  // The squatter's password no longer opens the address, and their old session orders nothing.
  const password = await request.post(identity('accounts:signInWithPassword'), { data: { email, password: TEST_PASSWORD, returnSecureToken: true } });
  expect(password.status()).toBe(400);
  const byOwner = await request.post('/api/orders', { headers: bearer(owner), data: orderPayload(owner, 'Pemilik', runId) });
  expect(byOwner.status()).toBe(200);
  const bySquatter = await request.post('/api/orders', { headers: bearer(squatter), data: orderPayload(squatter, 'Penceroboh', runId) });
  expect([401, 403]).toContain(bySquatter.status());

  // Once only.
  const again = await request.post('/api/auth/email-code/verify', { data: { requestId, email, code: await codeFor(request, email) } });
  expect(again.status()).toBe(410);
});

test('a signed-in customer who proves their own address keeps the account and its password', async ({ request }) => {
  const email = address('sendiri');
  const customer = await register(request, email);
  const { requestId } = await askForCode(request, email);
  const verified = await request.post('/api/auth/email-code/verify', {
    headers: bearer(customer), data: { requestId, email, code: await codeFor(request, email) },
  });
  expect(verified.status()).toBe(200);
  const after = await signInWithToken(request, email, (await verified.json()).customToken);
  expect(after.uid).toBe(customer.uid);
  expect(after.claims.email_verified).toBe(true);
  const password = await request.post(identity('accounts:signInWithPassword'), { data: { email, password: TEST_PASSWORD, returnSecureToken: true } });
  expect(password.status()).toBe(200);
});

test('an administrator address gets an explanation, never a code, and the answer looks the same', async ({ request }) => {
  const customer = await askForCode(request, address('biasa'));
  const admin = await askForCode(request, ADMIN_EMAIL);
  expect(Object.keys(admin).sort()).toEqual(Object.keys(customer).sort());
  await expect.poll(async () => (await mailsTo(request, ADMIN_EMAIL)).some((raw) => /Administrator accounts do not use/.test(subjectOf(raw).replace(/\r\n\s+/g, ' ')))).toBe(true);
  for (const raw of await mailsTo(request, ADMIN_EMAIL)) expect(subjectOf(raw)).not.toMatch(/^\d{6}/);
  const guess = await request.post('/api/auth/email-code/verify', { data: { requestId: admin.requestId, email: ADMIN_EMAIL, code: '123456' } });
  expect(guess.status()).toBe(400);
});
