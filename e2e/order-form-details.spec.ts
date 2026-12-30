import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_MENU_ITEMS } from '../src/constants/menu';
import { isRestrictedBookingDay } from '../src/lib/bookingPolicy';

test.use({ reducedMotion: 'reduce' });

async function openOrder(page: Page) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname === '/api/menu') return route.fulfill({ json: { success: true, menuItems: DEFAULT_MENU_ITEMS } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], settings: {} } });
    return route.continue();
  });
  await page.addInitScript(() => {
    localStorage.setItem('wawasan_language', 'bm');
    localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
  });
  await page.goto('/#/order');
  await expect(page.locator('.customer-step-one')).toBeVisible({ timeout: 20_000 });
}

async function reachDetails(page: Page) {
  await page.locator('[data-tour="step1-event-type"] [role=radio]').first().click();
  await page.locator('[data-tour="step1-meal-tengahari"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  await page.locator('.customer-menu-card').first().click();
}

/** First day at least a month ahead without the 60 pax minimum. */
function plainWeekday() {
  const day = new Date(Date.now() + 30 * 86_400_000);
  while (isRestrictedBookingDay(day.toISOString().slice(0, 10))) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

for (const width of [320, 360, 390, 412, 1280]) {
  test(`Back and Next share one row at ${width}px, Next wider`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openOrder(page);
    await reachDetails(page);
    const back = (await page.locator('[data-wizard-back]').boundingBox())!;
    const next = (await page.locator('[data-tour="step2-next"]').boundingBox())!;
    expect(Math.abs(back.y - next.y)).toBeLessThanOrEqual(1);
    expect(next.width).toBeGreaterThan(back.width);
    const backLines = await page.locator('[data-wizard-back]').evaluate((button) => {
      const range = document.createRange();
      range.selectNodeContents([...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)!);
      return range.getClientRects().length;
    });
    expect(backLines).toBe(1);
    expect(Math.min(back.height, next.height)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('a typed billing address survives picking a company and is shown for review with the room', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openOrder(page);
  await reachDetails(page);
  await page.locator('[data-tour="step2-next"]').click();
  const billing = page.locator('#order-billing-address');
  await billing.fill('Aras 5, Menara Contoh, Putrajaya');
  await page.locator('#order-company-select').click();
  await page.getByRole('option').nth(1).click();
  await expect(billing).toHaveValue('Aras 5, Menara Contoh, Putrajaya');

  for (const name of ['Kesan lokasi GPS', 'Pilih pada peta']) {
    const box = (await page.getByRole('button', { name }).boundingBox())!;
    expect(box.height, name).toBeGreaterThanOrEqual(44);
  }

  // The map takes the whole screen; every control on it is a full touch target.
  await page.getByRole('button', { name: 'Pilih pada peta' }).click();
  const picker = page.getByRole('dialog');
  for (const name of ['Kembali', 'Cari alamat', 'Guna lokasi saya', 'Hantar ke sini']) {
    const box = (await picker.getByRole('button', { name }).boundingBox())!;
    expect(box.height, name).toBeGreaterThanOrEqual(44);
    expect(box.width, name).toBeGreaterThanOrEqual(44);
  }
  // Nothing is chosen yet, and the screen says what to do.
  await expect(picker.getByRole('button', { name: 'Hantar ke sini' })).toBeDisabled();
  await expect(picker).toContainText('Gerakkan peta supaya pin berada di lokasi majlis.');
  await picker.getByRole('button', { name: 'Kembali' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.locator('#contact-name').fill('Ahmad bin Abdullah');
  await page.locator('#contact-phone').fill('0123456789');
  await page.locator('#contact-email').fill('ahmad@contoh.com.my');
  await page.locator('#event-date').fill(plainWeekday());
  await page.locator('#event-time').fill('12:30');
  await page.locator('#contact-location').fill('Menara PjH, Presint 2, Putrajaya');
  await page.locator('#location-details').fill('Blok C, Aras 3, Bilik Mesyuarat 2');
  await page.locator('[data-tour="step3-next"]').click();
  const review = page.locator('[data-tour="step4-review"]');
  await expect(review).toContainText('Aras 5, Menara Contoh, Putrajaya');
  await expect(review).toContainText('Blok C, Aras 3, Bilik Mesyuarat 2');
});

test('self-pickup needs no venue address', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openOrder(page);
  await reachDetails(page);
  await page.locator('[data-tour="step2-next"]').click();
  await page.locator('#order-company-select').click();
  await page.getByRole('option').nth(1).click();
  await page.locator('#contact-name').fill('Ahmad bin Abdullah');
  await page.locator('#contact-phone').fill('0123456789');
  await page.locator('#contact-email').fill('ahmad@contoh.com.my');
  await page.locator('#event-date').fill(plainWeekday());
  await page.locator('#event-time').fill('12:30');
  await expect(page.locator('#contact-location')).toBeVisible();
  await page.getByRole('radio', { name: 'Ambil sendiri' }).click();
  await expect(page.locator('#contact-location')).toHaveCount(0);
  await page.locator('[data-tour="step3-next"]').click();
  const review = page.locator('[data-tour="step4-review"]');
  await expect(review).toBeVisible();
  await expect(review).toContainText('Tempat ambil');
  await expect(review).not.toContainText('Lokasi');
});
