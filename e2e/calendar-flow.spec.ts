import { test, expect, type Page } from '@playwright/test';
import { installAndroidShell } from './support/androidShell';

async function openCalendar(
  page: Page,
  theme: 'light' | 'dark',
  scenario: { unavailable: boolean; eventDate?: string; language?: 'en' | 'bm'; ready?: Promise<void>; busyDay?: string; native?: boolean } = { unavailable: false }
) {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (['/api/calendar-data', '/api/calendar-sessions', '/api/calendar-orders'].includes(url.pathname)) {
      await scenario.ready;
      return route.fulfill({
        status: scenario.unavailable ? 503 : 200,
        contentType: 'application/json',
        body: JSON.stringify(scenario.unavailable
          ? { error: 'Simulated service unavailable' }
          : { success: true, sessions: scenario.busyDay ? {
              [scenario.busyDay]: {
                breakfast: { count: 1, pax: 20 },
                lunch: { count: 1, pax: 20 },
                hi_tea: { count: 0, pax: 0 },
              },
            } : {}, orders: scenario.eventDate ? [{ id: 'fixture-calendar-event', eventDate: scenario.eventDate, status: 'approved', guests: 20 }] : [] }),
      });
    }
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ success: true, orders: [], menuItems: [], settings: {} }),
      });
    }
    return route.continue();
  });
  if (scenario.native) await installAndroidShell(page);
  await page.addInitScript(({ theme, language }) => {
    localStorage.setItem('app_theme', theme);
    localStorage.setItem('CapacitorStorage.app_theme', theme);
    localStorage.setItem('wawasan_language', language);
    localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    localStorage.setItem('wawasan_order_tip_dismissed_v1', '1');
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    sessionStorage.setItem('wawasan_privacy_completed', 'true');
  }, { theme, language: scenario.language ?? 'bm' });
  await page.goto('/#/calendar');
  await expect(page.locator('.customer-calendar-month-title')).toBeVisible({ timeout: 20_000 });
}

test.use({ viewport: { width: 390, height: 1000 }, reducedMotion: 'reduce' });

for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: a failed calendar request is distinct from an empty day and retry recovers`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
    const scenario = { unavailable: true };
    await openCalendar(page, theme, scenario);
    const error = page.getByRole('alert').filter({ hasText: 'Data jadual belum lengkap' });
    await expect(error).toBeVisible();
    await expect(page.getByText(/Kosong/)).toHaveCount(0);
    await page.locator('.customer-calendar-day[aria-label*=", 26 "]').click();
    const toolbar = page.locator('.customer-calendar-toolbar');
    await expect(toolbar.getByRole('button', { name: 'Mulakan tempahan' })).toBeVisible();
    await expect(toolbar.getByRole('button', { name: 'Tempah untuk tarikh ini' })).toHaveCount(0);
    scenario.unavailable = false;
    await error.getByRole('button', { name: 'Cuba lagi', exact: true }).click();
    await expect(error).toHaveCount(0);
    await expect(page.getByText(/Kosong/)).toBeVisible();
    await expect(toolbar.getByRole('button', { name: 'Tempah untuk tarikh ini' })).toBeVisible();
  });

  test(`${theme}: APK top-level pages have no header Back; history and Home still work`, async ({ page }) => {
    await openCalendar(page, theme, { unavailable: false, native: true });
    const home = () => page.locator('.customer-page-header').getByRole('button', { name: 'Restoran Wawasan Pak Usop — halaman utama', exact: true });
    await expect(home()).toBeVisible();
    await page.locator('#bottom-navigation').getByRole('button', { name: 'Profil', exact: true }).click();
    await expect(page.locator('.customer-page-header .customer-back-button')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/#\/calendar$/);
    await home().click();
    await expect(page).toHaveURL(/#\/app$/);
  });

  test(`${theme}: web menu reaches Profile and the wordmark returns home`, async ({ page }) => {
    await openCalendar(page, theme);
    await expect(page.locator('#bottom-navigation')).toHaveCount(0);
    const home = () => page.locator('.customer-page-header').getByRole('button', { name: 'Restoran Wawasan Pak Usop — halaman utama', exact: true });
    await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Profil', exact: true }).click();
    await expect(page).toHaveURL(/#\/profile$/);
    await page.goBack();
    await expect(page).toHaveURL(/#\/calendar$/);
    await home().click();
    await expect(page).toHaveURL(/#\/$/);
  });

  test(`${theme}: booking from a selected day carries that date into the order form`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
    await openCalendar(page, theme);
    const toolbar = page.locator('.customer-calendar-toolbar');
    const book = toolbar.getByRole('button', { name: 'Tempah untuk tarikh ini', exact: true });
    // Same-day bookings are allowed; quantity-specific notice is validated in the form.
    await expect(book).toBeVisible();
    await toolbar.getByRole('button', { name: 'Bulan seterusnya' }).click();
    await expect(toolbar.getByRole('status')).toHaveText('Pilih tarikh untuk melihat tempahan.');
    await expect(book).toHaveCount(0);
    const day = page.locator('.customer-calendar-day[aria-label*=", 15 "]');
    await day.click();
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    await expect(toolbar.getByRole('status')).toContainText('15 Dis 26');
    await expect(book).toBeInViewport();
    await toolbar.locator('.customer-calendar-toolbar-foot').screenshot({ path: test.info().outputPath('selected-date.png') });
    await book.click();
    await page.locator('[data-tour="step1-event-type"] button').first().click();
    await page.locator('[data-tour="step1-meal-tengahari"]').click();
    await page.locator('.customer-next-button').click();
    await expect(page.locator('.customer-progress-copy')).toContainText('2 / 4');
    await page.locator('.customer-next-button').click();
    await expect(page.locator('#event-date')).toHaveValue('2026-12-15');
    // Stop at the date field; no order is submitted and no real account is used.
  });
}

for (const [theme, width] of [['light', 390], ['dark', 1280]] as const) {
  test(`${theme}: calendar event details trap and restore focus with a 44px close button`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
    await openCalendar(page, theme, { unavailable: false, eventDate: '2026-11-22T12:00:00' });
    await page.locator('.customer-calendar-day[aria-label*=", 22 "]').click();
    const toolbar = page.locator('.customer-calendar-toolbar');
    await toolbar.getByRole('button', { name: 'Lihat tempahan', exact: true }).click();
    await expect(page.locator('.customer-calendar-agenda-title')).toBeFocused();
    await expect(toolbar.getByRole('button', { name: 'Tempah untuk tarikh ini', exact: true })).toHaveCount(0);

    const trigger = page.getByRole('button', { name: /^Lihat butiran/ });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '20 pax · Majlis' });
    const close = dialog.getByRole('button', { name: 'Tutup', exact: true }).first();
    await expect(close).toBeFocused();
    const bounds = await close.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(44);
    expect(bounds?.height).toBeGreaterThanOrEqual(44);

    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('button', { name: 'Lihat di profil' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    const actions = page.getByRole('button', { name: 'Buka tindakan pantas' });
    await actions.click();
    await page.getByRole('button', { name: 'Lihat butiran majlis' }).click();
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(actions).toBeFocused();
  });
}

test('selecting a day while the schedule loads waits for booking information', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
  let releaseCalendar = () => {};
  const ready = new Promise<void>((resolve) => { releaseCalendar = resolve; });
  await openCalendar(page, 'light', { unavailable: false, language: 'en', ready });
  const toolbar = page.locator('.customer-calendar-toolbar');
  const book = toolbar.getByRole('button', { name: 'Book for this date', exact: true });
  try {
    await page.locator('.customer-calendar-day[aria-label*=", 26 "]').click();
    await expect(toolbar.getByRole('status')).toContainText('Loading bookings…');
    await expect(book).toHaveCount(0);
  } finally {
    releaseCalendar();
  }
  await expect(toolbar.getByRole('status')).toContainText('Free');
  await expect(book).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(322);
});


test('a future date with public session totals still opens a dated booking draft', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
  await openCalendar(page, 'dark', { unavailable: false, language: 'en', busyDay: '2026-11-26' });
  const day = page.locator('.customer-calendar-day[aria-label*=", 26 "]');
  await day.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await day.click();
  const toolbar = page.locator('.customer-calendar-toolbar');
  await expect(toolbar.getByRole('status')).toContainText('Has bookings');
  await expect(day).toHaveAttribute('aria-label', /Has bookings/);
  // The totals of the restaurant never show to a customer, whatever the server sends.
  await expect(page.locator('.customer-calendar-page')).not.toContainText(/pax|\b40\b/i);
  const book = toolbar.getByRole('button', { name: 'Book for this date', exact: true });
  await expect(book).toBeInViewport({ ratio: 1 });
  const header = page.locator('.customer-page-header');
  const month = toolbar.locator('.customer-calendar-month');
  await expect.poll(async () => {
    const [headerBox, monthBox, bookBox] = await Promise.all([
      header.boundingBox(), month.boundingBox(), book.boundingBox(),
    ]);
    return Boolean(headerBox && monthBox && bookBox &&
      monthBox.y + monthBox.height <= headerBox.y + headerBox.height &&
      bookBox.y >= headerBox.y + headerBox.height);
  }).toBe(true);
  await page.screenshot({ path: test.info().outputPath('customer-calendar.png'), animations: 'disabled' });
  await book.click();
  await page.locator('[data-tour="step1-event-type"] button').first().click();
  await page.locator('[data-tour="step1-meal-tengahari"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  await page.locator('[data-tour="step2-next"]').click();
  await expect(page.locator('#event-date')).toHaveValue('2026-11-26');
});

for (const language of ['bm', 'en'] as const) {
  test(`${language}: a note changed on another device keeps the admin's text and says what to do`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
    const day = '2026-11-26';
    // Written on another phone after this page had loaded, so the page still shows no note.
    let saved = { id: `admin_${day}`, date: day, note: 'Nota daripada telefon lain', userId: 'admin', userName: 'Admin', updatedAt: '2026-11-21T01:00:00.000Z' };
    const sent: Array<{ note: string; expectedUpdatedAt: string | null }> = [];
    await page.addInitScript(() => localStorage.setItem('wawasan_admin_token', 'local-fixture-token'));
    await openCalendar(page, 'light', { unavailable: false, language });
    await page.route('**/api/calendar-notes**', async route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { success: true, notes: [saved] } });
      const body = route.request().postDataJSON() as { note: string; expectedUpdatedAt: string | null };
      sent.push(body);
      if (body.expectedUpdatedAt !== saved.updatedAt) return route.fulfill({ status: 409, json: { success: false, code: 'CALENDAR_NOTE_CONFLICT' } });
      saved = { ...saved, note: body.note, updatedAt: '2026-11-22T01:00:00.000Z' };
      return route.fulfill({ json: { success: true, updatedAt: saved.updatedAt } });
    });
    const notes = page.locator('.customer-calendar-internal-notes');
    await page.locator('.customer-calendar-day[aria-label*=", 26 "]').click();
    await notes.getByRole('textbox').fill('Teks saya');
    const save = notes.getByRole('button', { name: language === 'bm' ? 'Simpan' : 'Save note', exact: true });
    await save.click();

    await expect(page.getByText(language === 'bm' ? 'Teks awak masih di sini.' : 'Your text is still here.')).toBeVisible();
    await expect(notes.getByText('Nota daripada telefon lain')).toBeVisible();
    await expect(notes.getByRole('textbox')).toHaveValue('Teks saya');

    // Pressing save again, as the message says, replaces the note that is now on screen.
    await save.click();
    await expect(notes.locator('p').getByText('Teks saya')).toBeVisible();
    expect(sent.map(body => body.expectedUpdatedAt)).toEqual([null, '2026-11-21T01:00:00.000Z']);
  });
}
