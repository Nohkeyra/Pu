import { expect, test, type Page } from '@playwright/test';
import { ADMIN_EMAIL, CUSTOMER_EMAIL, FIREBASE_PROJECT_ID, FIRESTORE_EMULATOR_URL, TEST_PASSWORD } from './support/stackEnv';
import { closeUpdateNotice, verifiedUser, watchPage } from './support/realStack';

/**
 * A customer's self-test reaches the admin once, even when the server's answer is lost on the way,
 * and only the admin can read it. Real server, real Firestore and Auth (emulators).
 */
test.describe.configure({ mode: 'serial' });

async function signIn(page: Page, email: string) {
  await page.getByRole('button', { name: 'Log masuk', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#auth-email').or(dialog.getByRole('button', { name: /^(Guna|Gunakan) kata laluan/ })).first()).toBeVisible();
  // Customers start on the e-mail code; the admin form has only the password.
  if (!(await dialog.locator('#auth-password').isVisible())) await dialog.getByRole('button', { name: /^(Guna|Gunakan) kata laluan/ }).click();
  await dialog.locator('#auth-email').fill(email);
  await dialog.locator('#auth-password').fill(TEST_PASSWORD);
  await dialog.locator('button[type="submit"]').click();
  await expect(page.locator('#auth-email')).toBeHidden({ timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript(() => localStorage.setItem('wawasan_language', 'bm'));
});

test('a customer runs the self-test and the report arrives once', async ({ page, request }, testInfo) => {
  await verifiedUser(request, CUSTOMER_EMAIL);
  const problems = watchPage(page);
  await page.goto('/#/profile');
  await closeUpdateNotice(page);
  await signIn(page, CUSTOMER_EMAIL);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Diagnostik app' }).click();
  const dialog = page.getByRole('dialog', { name: 'Diagnostik app' });
  await expect(dialog).toContainText('Tiada kata laluan');

  // The server takes the first try but its answer is lost: the app must send again, not twice over.
  let tries = 0;
  await page.route('**/api/diagnostics/reports', async (route) => {
    tries++;
    if (tries === 1) {
      await route.fetch();
      await route.abort();
    } else await route.continue();
  });
  await dialog.getByRole('button', { name: 'Jalankan diagnostik' }).click();
  await expect(dialog.getByText('Laporan sudah sampai kepada admin.')).toBeVisible({ timeout: 60_000 });
  expect(tries).toBe(2);
  for (const name of ['Internet', 'Server restoran', 'Log masuk', 'Sesi', 'Sambungan cloud', 'Data akaun anda']) {
    await expect(dialog.getByRole('listitem').filter({ hasText: name }).first()).toContainText('Lulus');
  }
  // A new database has no saved menu, so the server shows its built-in list: a warning, not a pass.
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Menu' })).toContainText('Amaran');
  await page.screenshot({ path: testInfo.outputPath('customer-result.png') });

  const stored = await request.get(
    `${FIRESTORE_EMULATOR_URL}/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/diagnostic_reports`,
    { headers: { Authorization: 'Bearer owner' } },
  );
  expect((await stored.json()).documents).toHaveLength(1);
  expect(problems).toEqual([]);
});

test('the admin reads the report; a customer cannot', async ({ page, request }, testInfo) => {
  const customer = await verifiedUser(request, CUSTOMER_EMAIL);
  await verifiedUser(request, ADMIN_EMAIL);
  const refused = await request.get('/api/diagnostics/reports', { headers: { Authorization: `Bearer ${customer.idToken}` } });
  expect(refused.status()).toBe(401);

  await page.goto('/#/admin?view=orders');
  await closeUpdateNotice(page);
  await signIn(page, ADMIN_EMAIL);
  await page.goto('/#/settings?tab=diagnostics');
  await page.locator('summary', { hasText: 'Laporan pengguna' }).click();
  await expect(page.getByText(/1 laporan/)).toBeVisible({ timeout: 30_000 });
  const report = page.locator('details details, li details').filter({ hasText: 'Pelanggan' }).last();
  await report.locator('summary').click();
  await expect(report).toContainText('Server restoran');
  await report.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('admin-reports.png') });
});
