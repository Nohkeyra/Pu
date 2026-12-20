import { expect, test, type Page } from '@playwright/test';
import { ADMIN_EMAIL, CUSTOMER_EMAIL, TEST_PASSWORD } from './support/stackEnv';
import { bearer, closeUpdateNotice, orderPayload, verifiedUser, watchPage } from './support/realStack';

/**
 * The production build in a real browser, under its own Content-Security-Policy,
 * against the real server and the Firebase emulators. These catch what the mocked
 * dev-mode suite in ./e2e cannot: a script or connection the policy blocks, a menu
 * that only exists in a fixture, a sign-in that only works with a fake Firebase.
 */
test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);

async function startOrder(page: Page) {
  await page.goto('/#/order');
  await closeUpdateNotice(page);
  await expect(page.getByRole('heading', { name: 'What are you planning?' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('radio', { name: /Office Feast/ }).click();
  await page.getByRole('button', { name: /^Lunch\b/ }).click();
  await page.getByRole('button', { name: 'Next: Choose Menu' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your dishes' })).toBeVisible({ timeout: 15_000 });
}

async function signInThroughModal(page: Page, email: string) {
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#auth-email')).toBeVisible();
  await dialog.locator('#auth-email').fill(email);
  await dialog.locator('#auth-password').fill(TEST_PASSWORD);
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

test('serves the production build under its strict script policy', async ({ page }) => {
  const problems = watchPage(page);
  await page.goto('/');

  // The build's own policy tag: no inline script and no eval, as on Render, Vercel and the APK.
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toBeTruthy();
  const scriptSrc = policy!.split(';').map((part) => part.trim()).find((part) => part.startsWith('script-src '));
  expect(scriptSrc).toBeTruthy();
  expect(scriptSrc).not.toContain('unsafe-inline');
  expect(scriptSrc).not.toContain('unsafe-eval');

  await startOrder(page);
  // The dish comes from the real server's menu, not a fixture.
  await expect(page.getByRole('button', { name: 'Asam Pedas', exact: true })).toBeVisible({ timeout: 15_000 });

  expect(problems).toEqual([]);
});

test('a customer signs in on the order form against real Firebase Auth', async ({ page, request }) => {
  await verifiedUser(request, CUSTOMER_EMAIL);
  const problems = watchPage(page);

  await startOrder(page);
  await page.getByRole('button', { name: 'Asam Pedas', exact: true }).click();
  await page.getByRole('button', { name: 'Next: Details' }).click();

  const guestCard = page.locator('.customer-guest-card');
  await expect(guestCard).toBeVisible({ timeout: 15_000 });
  await guestCard.getByRole('button', { name: 'Sign in', exact: true }).click();
  await signInThroughModal(page, CUSTOMER_EMAIL);

  // Signed in: the guest prompt goes away.
  await expect(guestCard).toHaveCount(0, { timeout: 15_000 });
  expect(problems).toEqual([]);
});

test('the admin signs in and sees a new order from the real database', async ({ page, request }) => {
  const customer = await verifiedUser(request, CUSTOMER_EMAIL);
  await verifiedUser(request, ADMIN_EMAIL);
  const name = `Pelanggan Admin ${runId}`;
  const created = await request.post('/api/orders', { headers: bearer(customer), data: orderPayload(customer, name, runId) });
  expect(created.status()).toBe(200);

  const problems = watchPage(page);
  // Phone width, as the admin works on a Pixel 7: the Orders view shows each order as a
  // card with the customer's name (the desktop table shows other columns).
  await page.setViewportSize({ width: 412, height: 915 });
  // The admin home is today's agenda; this order is days ahead, so open the Orders view.
  await page.goto('/#/admin?view=orders');
  await closeUpdateNotice(page);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await signInThroughModal(page, ADMIN_EMAIL);

  // Each order is rendered for both layouts; look for the one that is shown.
  await expect(page.getByText(name).filter({ visible: true }).first()).toBeVisible({ timeout: 45_000 });
  expect(problems).toEqual([]);
});
