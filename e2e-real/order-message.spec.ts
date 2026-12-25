import { expect, test, type Page } from '@playwright/test';
import { ADMIN_EMAIL, CUSTOMER_EMAIL, TEST_PASSWORD } from './support/stackEnv';
import { bearer, closeUpdateNotice, orderPayload, verifiedUser, watchPage } from './support/realStack';

/**
 * The restaurant writes to a customer about one order: the admin's screen, the real server and
 * database, and the customer's inbox. The emulators have no phone, so the notification is not sent
 * here and the admin must be told so; server/routes/orderMessageRoutes.test.ts covers the sending.
 */
test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);
const COMPANY = `Syarikat Contoh ${runId}`;
const MESSAGE = 'Boleh kami hantar <b>jam 11</b> pagi?\nLobi masih tutup pada jam 12.';

async function signIn(page: Page, email: string) {
  const dialog = page.getByRole('dialog');
  const usePassword = dialog.getByRole('button', { name: 'Guna kata laluan' });
  await expect(usePassword.or(dialog.locator('#auth-email'))).toBeVisible();
  if (await usePassword.isVisible()) await usePassword.click();
  await dialog.locator('#auth-email').fill(email);
  await dialog.locator('#auth-password').fill(TEST_PASSWORD);
  await dialog.locator('button[type="submit"]').click();
  await expect(page.locator('#auth-email')).toBeHidden({ timeout: 30_000 });
}

async function openMessage(page: Page) {
  await page.goto('/#/admin?view=orders');
  await closeUpdateNotice(page);
  await page.getByRole('button', { name: 'Log masuk', exact: true }).click();
  await signIn(page, ADMIN_EMAIL);
  await page.getByRole('button', { name: `Lihat butiran ${COMPANY}` }).click({ timeout: 30_000 });
  await page.locator('#order-detail-dialog-container').getByRole('button', { name: 'Hantar mesej' }).click();
  return page.getByRole('dialog', { name: 'Hantar mesej' });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript(() => localStorage.setItem('wawasan_language', 'bm'));
});

test('the admin writes, reads it once more and sends', async ({ page, request }) => {
  const customer = await verifiedUser(request, CUSTOMER_EMAIL);
  await verifiedUser(request, ADMIN_EMAIL);
  const created = await request.post('/api/orders', {
    headers: bearer(customer), data: { ...orderPayload(customer, 'Aisyah Contoh', runId), to: COMPANY, lang: 'bm' },
  });
  expect(created.status()).toBe(200);

  const problems = watchPage(page);
  const dialog = await openMessage(page);
  await expect(dialog).toContainText('Kepada Aisyah Contoh');
  await expect(dialog).not.toContainText(COMPANY);
  await expect(dialog.getByRole('button', { name: 'Semak mesej' })).toBeDisabled();
  await dialog.getByLabel('Mesej anda').fill(MESSAGE);

  // Closing by accident loses nothing, and leads back to the order.
  await page.keyboard.press('Escape');
  await page.locator('#order-detail-dialog-container').getByRole('button', { name: 'Hantar mesej' }).click();
  await expect(dialog.getByLabel('Mesej anda')).toHaveValue(MESSAGE);

  await dialog.getByRole('button', { name: 'Semak mesej' }).click();
  const check = page.getByRole('dialog', { name: 'Hantar mesej ini?' });
  await expect(check.locator('blockquote')).toHaveText(MESSAGE);
  await check.getByRole('button', { name: 'Hantar', exact: true }).click();

  const done = page.getByRole('dialog', { name: 'Mesej dihantar' });
  await expect(done.getByRole('status')).toContainText('Tiada notifikasi di telefonnya', { timeout: 15_000 });
  await done.getByRole('button', { name: 'Mesej lain' }).click();
  await expect(dialog.getByLabel('Mesej anda')).toHaveValue('');
  await expect(dialog.getByRole('listitem')).toHaveCount(0);
  await dialog.getByText('1 mesej dihantar').click();
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('a lost answer is sent again without reaching the customer twice', async ({ page }) => {
  const dialog = await openMessage(page);
  await dialog.getByLabel('Mesej anda').fill('Terima kasih!');
  await dialog.getByRole('button', { name: 'Semak mesej' }).click();
  // The server does the work, but its answer never arrives.
  const url = '**/api/admin/orders/*/messages';
  await page.route(url, async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  const send = page.getByRole('dialog', { name: 'Hantar mesej ini?' }).getByRole('button', { name: 'Hantar', exact: true });
  await send.click();
  await expect(page.getByRole('alert').filter({ hasText: 'terima sekali sahaja' })).toBeVisible();
  await send.click();
  await expect(page.getByRole('dialog', { name: 'Mesej dihantar' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#order-detail-dialog-container').getByRole('button', { name: 'Hantar mesej' }).click();
  await dialog.getByText('2 mesej dihantar').click();
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
});

test('an order without an app account offers WhatsApp instead', async ({ page }) => {
  await page.route('**/api/admin/orders/*/messages', (route) => route.fulfill({
    json: { success: true, recipient: { name: 'Aisyah Contoh', company: COMPANY, hasAppAccount: false }, messages: [] },
  }));
  const dialog = await openMessage(page);
  await expect(dialog.getByRole('status')).toContainText('tiada akaun app');
  await expect(dialog.getByRole('button', { name: 'Buka WhatsApp' })).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
});

test('the customer reads the same words and answers on WhatsApp', async ({ page }) => {
  const problems = watchPage(page);
  // Where a tapped notification leads.
  await page.goto('/#/profile?inbox=open');
  await closeUpdateNotice(page);
  await page.getByRole('button', { name: 'Log masuk', exact: true }).first().click();
  await signIn(page, CUSTOMER_EMAIL);

  const inbox = page.getByRole('dialog', { name: 'Mesej' });
  const message = inbox.getByRole('listitem').filter({ hasText: 'Boleh kami hantar' }).first();
  await expect(message).toContainText('Boleh kami hantar <b>jam 11</b> pagi?', { timeout: 30_000 });

  await page.evaluate(() => { window.open = (url) => { (window as unknown as { opened: unknown }).opened = url; return null; }; });
  await message.getByRole('button', { name: 'Balas di WhatsApp' }).click();
  const opened = await page.evaluate(() => (window as unknown as { opened: string }).opened);
  expect(opened).toMatch(/^https:\/\/wa\.me\/60173157721\?text=Salam%2C%20tentang%20tempahan%20QT/);

  // It was read: the bell shows nothing new after the list is closed.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Mesej', exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});
