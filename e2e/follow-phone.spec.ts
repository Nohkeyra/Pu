import { test, expect, type Page } from '@playwright/test';

/** Opens the app with what a phone already has saved. The seed runs once, so a reload keeps later choices. */
async function open(page: Page, path: string, saved: Record<string, string> = {}) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, orders: [], notifications: [] }) });
    return route.continue();
  });
  await page.addInitScript((values) => {
    if (window.top !== window || sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    sessionStorage.setItem('wawasan_privacy_completed', 'true');
  }, saved);
  await page.goto(path);
}

const htmlLang = (page: Page) => page.locator('html');

test.describe('a phone set to Malay', () => {
  test.use({ locale: 'ms-MY', viewport: { width: 412, height: 900 }, reducedMotion: 'reduce' });

  test('gets Malay with nothing saved, and dark stays the default colour', async ({ page }) => {
    await open(page, '/#/');
    await expect(page.getByRole('heading', { name: 'Hidangan istimewa' })).toBeVisible({ timeout: 20_000 });
    await expect(htmlLang(page)).toHaveAttribute('lang', 'ms-MY');
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('is not held in English by the value every earlier version saved by itself', async ({ page }) => {
    await open(page, '/#/', { wawasan_language: 'en' });
    await expect(htmlLang(page)).toHaveAttribute('lang', 'ms-MY', { timeout: 20_000 });
  });

  test('keeps a chosen language until System is picked again', async ({ page }) => {
    await open(page, '/#/settings');
    const languages = page.getByRole('tablist', { name: 'Bahasa' });
    await expect(languages.getByRole('tab', { name: 'Ikut sistem' })).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });

    await languages.getByRole('tab', { name: 'English' }).click();
    await expect(htmlLang(page)).toHaveAttribute('lang', 'en');
    await page.reload();
    await expect(htmlLang(page)).toHaveAttribute('lang', 'en', { timeout: 20_000 });

    const english = page.getByRole('tablist', { name: 'Language' });
    await english.getByRole('tab', { name: 'System' }).click();
    await expect(htmlLang(page)).toHaveAttribute('lang', 'ms-MY');
  });
});

test.describe('a phone set to English and light mode', () => {
  test.use({ locale: 'en-US', colorScheme: 'light', viewport: { width: 412, height: 900 }, reducedMotion: 'reduce' });

  test('keeps a saved Malay choice', async ({ page }) => {
    await open(page, '/#/', { wawasan_language: 'bm' });
    await expect(htmlLang(page)).toHaveAttribute('lang', 'ms-MY', { timeout: 20_000 });
  });

  test('follows the phone once System colour is picked, also while the app is open', async ({ page }) => {
    await open(page, '/#/settings', { app_theme: 'dark', 'CapacitorStorage.app_theme': 'dark' });
    const colours = page.getByRole('tablist', { name: 'Appearance' });
    await colours.getByRole('tab', { name: 'System' }).click({ timeout: 20_000 });
    await expect(page.locator('html')).toHaveClass(/light/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(colours.getByRole('tab', { name: 'System' })).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
    await expect(page.locator('html')).toHaveClass(/dark/);
  });
});
