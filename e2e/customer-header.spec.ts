import { test, expect, type Page } from '@playwright/test';
import { installAndroidShell } from './support/androidShell';

test.use({ reducedMotion: 'reduce' });

async function openCalendar(page: Page, theme: string, native: boolean) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], menuItems: [], settings: {} } });
    return route.continue();
  });
  if (native) await installAndroidShell(page);
  await page.addInitScript(theme => {
    localStorage.setItem('app_theme', theme);
    localStorage.setItem('CapacitorStorage.app_theme', theme);
    localStorage.setItem('wawasan_language', 'bm');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
  }, theme);
  await page.goto('/#/calendar');
  await expect(page.locator('[aria-label="Restoran Wawasan opening screen"]')).toBeHidden({ timeout: 15000 });
  await page.locator('.customer-page-header').waitFor();
}

const headerMetrics = (page: Page) => page.locator('.customer-brand').evaluate(el => {
  const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  const brand = el.getBoundingClientRect();
  const nav = box('#customer-top-navigation');
  return {
    // The wordmark is start-aligned (2026-12-16): it begins just after the start controls (☰, ← or the
    // logo mark) instead of floating 22-27px off the screen centre between unequal side controls.
    nameGap: (() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.customer-brand-name')!); return r.getBoundingClientRect().left - box('.customer-header-start')!.right; })(),
    lines: (() => { const n = document.querySelector('.customer-brand-name')!; return Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)); })(),
    startEnd: box('.customer-header-start')!.right, brandStart: brand.left, brandEnd: brand.right,
    navStart: nav && nav.width ? nav.left : null, navEnd: nav && nav.width ? nav.right : null,
    endStart: box('.customer-brand-actions')!.left,
    clipped: el.scrollWidth > el.clientWidth,
    font: getComputedStyle(document.querySelector('.customer-brand-name')!).fontFamily,
    headerBackground: getComputedStyle(document.querySelector('.customer-page-header')!).backgroundColor,
  };
});

for (const theme of ['light', 'dark']) {
  test(`${theme}: web pages carry the top navigation and no bottom tab bar`, async ({ page }, info) => {
    await openCalendar(page, theme, false);
    await expect(page.locator('#bottom-navigation')).toHaveCount(0);
    const menu = page.getByRole('button', { name: 'Buka menu', exact: true });
    const topNav = page.locator('#customer-top-navigation');
    for (const width of [320, 360, 390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const metrics = await headerMetrics(page);
      expect(metrics.headerBackground).not.toBe('rgba(0, 0, 0, 0)');
      expect(metrics.clipped).toBe(false);
      expect(metrics.font).toContain('Uncial Antiqua');
      expect(metrics.startEnd).toBeLessThanOrEqual(metrics.brandStart);
      if (width < 1024) {
        // Small screens: the links collapse behind one menu button; the wordmark stays on one line, start-aligned.
        await expect(menu).toBeVisible();
        await expect(topNav).toBeHidden();
        expect(metrics.nameGap).toBeLessThanOrEqual(16);
        expect(metrics.lines).toBe(1);
        expect(metrics.brandEnd).toBeLessThanOrEqual(metrics.endStart);
      } else {
        await expect(menu).toBeHidden();
        await expect(topNav).toBeVisible();
        expect(metrics.brandEnd).toBeLessThanOrEqual(metrics.navStart!);
        expect(metrics.navEnd!).toBeLessThanOrEqual(metrics.endStart);
        await expect(topNav.getByRole('link', { name: 'Jadual', exact: true })).toHaveAttribute('aria-current', 'page');
      }
      if (width === 390 || width === 1280) await page.screenshot({ path: info.outputPath(`${theme}-web-${width}.png`) });
    }

    await page.setViewportSize({ width: 1280, height: 844 });
    await topNav.getByRole('link', { name: 'Tetapan', exact: true }).click();
    await expect(page).toHaveURL(/#\/settings$/);
    // The URL changes before the page does; the menu button belongs to the page.
    await expect(page.getByRole('heading', { level: 1, name: 'Tetapan' })).toBeAttached();

    // The menu sheet: opens, closes on Escape and outside click, returns focus, and navigates.
    await page.setViewportSize({ width: 390, height: 844 });
    await menu.click();
    const sheet = page.getByRole('dialog', { name: 'Menu' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Tetapan', exact: true })).toHaveAttribute('aria-current', 'page');
    // One theme control (owner, 2026-12-15): it lives in the header, not again in the sheet.
    await expect(sheet.getByRole('group', { name: 'Tema' })).toHaveCount(0);
    await expect(page.locator('.customer-page-header .customer-theme-toggle')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`${theme}-web-menu-open.png`) });
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(menu).toBeFocused();
    await menu.click();
    await expect(sheet).toBeVisible();
    await page.mouse.click(370, 800);
    await expect(sheet).toBeHidden();
    await menu.click();
    await sheet.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(sheet.getByRole('link', { name: 'Calendar', exact: true })).toBeVisible();
    await sheet.getByRole('button', { name: 'BM', exact: true }).click();
    await sheet.getByRole('link', { name: 'Jadual', exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/#\/calendar$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Jadual katering' })).toBeAttached();

    // Regression: with large text the header grows, and the sheet must still open below it.
    await page.setViewportSize({ width: 320, height: 844 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '22px'; });
    await menu.click();
    await expect(sheet).toBeVisible();
    await expect.poll(async () => {
      const [header, panel] = await Promise.all([page.locator('.customer-page-header').boundingBox(), sheet.boundingBox()]);
      return Boolean(header && panel && panel.y >= header.y + header.height);
    }).toBe(true);
    await page.keyboard.press('Escape');
  });

  test(`${theme}: the APK keeps the bottom tab bar and a start-aligned wordmark, with no header Back on top-level pages`, async ({ page }, info) => {
    await openCalendar(page, theme, true);
    await expect(page.locator('html')).toHaveClass(/wawasan-native/);
    await expect(page.getByRole('button', { name: 'Buka menu', exact: true })).toHaveCount(0);
    await expect(page.locator('#customer-top-navigation')).toHaveCount(0);
    await expect(page.locator('#bottom-navigation')).toBeVisible();
    // Material/HIG: top-level destinations carry no ← in the header; Android Back is handled by
    // useNativeBackButton (covered in app-integrity.spec.ts).
    const headerBack = page.locator('.customer-page-header .customer-back-button');
    for (const width of [320, 360, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      const metrics = await headerMetrics(page);
      expect(metrics.nameGap).toBeLessThanOrEqual(16);
      expect(metrics.lines).toBe(1);
      expect(metrics.startEnd).toBeLessThanOrEqual(metrics.brandStart);
      expect(metrics.brandEnd).toBeLessThanOrEqual(metrics.endStart);
      expect(metrics.clipped).toBe(false);
      expect(metrics.font).toContain('Uncial Antiqua');
      await expect(headerBack).toHaveCount(0);
      if (width === 390) await page.screenshot({ path: info.outputPath(`${theme}-apk.png`) });
    }
    await page.locator('#bottom-navigation button').last().click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(headerBack).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/#\/calendar$/);
  });
}

// Regression (release gate, 2026-12-24): the page being left stayed clickable during its exit, so a
// menu opened on it disappeared together with the page.
test('the page being left takes no input while it exits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 844 });
  await openCalendar(page, 'dark', false);
  await page.evaluate(() => {
    const leaving = document.querySelector('.customer-page-header')!;
    new MutationObserver(() => {
      if (leaving.isConnected && leaving.closest('[inert]')) document.documentElement.dataset.leavingInert = 'true';
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['inert'] });
  });
  await page.locator('#customer-top-navigation').getByRole('link', { name: 'Tetapan', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-leaving-inert', 'true');
  await expect(page.getByRole('heading', { level: 1, name: 'Tetapan' })).toBeAttached();
  await expect(page.locator('.customer-page-header')).toHaveCount(1);
  await expect(page.locator('[inert] .customer-page-header')).toHaveCount(0);
});

// Audit X1: on a phone in landscape the APK chrome (header + tab bar) stays slim and the order
// progress card scrolls with the form instead of staying pinned.
test('APK landscape keeps the header and tab bar slim, with 44px tabs', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], menuItems: [], settings: {} } });
    return route.continue();
  });
  await installAndroidShell(page);
  await page.addInitScript(() => {
    localStorage.setItem('wawasan_language', 'bm');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
  });
  await page.goto('/#/order');
  await expect(page.locator('[aria-label="Restoran Wawasan opening screen"]')).toBeHidden({ timeout: 15000 });
  const nav = page.locator('#bottom-navigation');
  await expect(nav).toBeVisible();
  const header = await page.locator('.customer-page-header').boundingBox();
  const bar = await nav.boundingBox();
  expect(header!.height).toBeLessThanOrEqual(50);
  expect(bar!.height).toBeLessThanOrEqual(50);
  for (const tab of await nav.getByRole('button').all()) {
    const box = (await tab.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    const label = tab.locator('.nav-label');
    await expect(label).toBeVisible();
    expect(await label.evaluate(el => el.getClientRects().length)).toBe(1);
  }
  await expect(page.locator('.customer-order-progress')).toHaveCSS('position', 'relative');
});
