import { test, expect, type Page } from '@playwright/test';
import { DEFAULT_MENU_ITEMS } from '../src/constants/menu';
import { isRestrictedBookingDay } from '../src/lib/bookingPolicy';

async function openOrder(page: Page, theme: string, native = true, entry?: { state: Record<string, unknown>; holdMenu?: Promise<void> }) {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname === '/api/menu') {
      await entry?.holdMenu;
      return route.fulfill({ json: { success: true, menuItems: DEFAULT_MENU_ITEMS } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], settings: {} } });
    return route.continue();
  });
  await page.addInitScript(({ theme, native }) => {
    localStorage.setItem('app_theme', theme);
    localStorage.setItem('CapacitorStorage.app_theme', theme);
    localStorage.setItem('wawasan_language', 'bm');
    localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
    if (native) document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.classList.add('wawasan-native');
      document.documentElement.style.setProperty('--sat', '24px');
      document.documentElement.style.setProperty('--sab', '24px');
    });
  }, { theme, native });
  if (entry) await page.addInitScript(state => {
    if (location.hash === '#/order') history.replaceState({ usr: state, key: 'order-entry-test', idx: 0 }, '');
  }, entry.state);
  await page.goto('/#/order');
  await expect(page.locator('[aria-label="Restoran Wawasan opening screen"]')).toBeHidden({ timeout: 15000 });
  await expect(page.locator('.customer-step-one')).toBeVisible({ timeout: 20_000 });
}

async function scrollPastScene(page: Page) {
  const anchor = page.locator('.customer-order-preview-anchor');
  const progress = page.locator('.customer-order-progress');
  // Phones hide the scene on the form steps (3-4): the bar is docked from the start (audit M27).
  const formStep = await page.locator('.customer-order-form').evaluate(form => ['3', '4'].includes(form.getAttribute('data-step') || ''));
  if (formStep && (page.viewportSize()?.width ?? 1024) < 1024) {
    await expect(anchor).toBeHidden();
    await expect(progress).toHaveAttribute('data-preview-docked', 'true', { timeout: 15_000 });
    return;
  }
  await expect(anchor).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  // Docking and sticky positioning are separate: crossing the anchor is not
  // sufficient if the gap before the progress bar is still below the header.
  // Scroll the real page until the bar reaches its existing sticky inset.
  await expect.poll(async () => {
    return anchor.evaluate(el => {
      const nav = document.querySelector<HTMLElement>('.customer-order-progress')!;
      const header = document.querySelector('.customer-page-header');
      const threshold = (header?.getBoundingClientRect().bottom || 0) + 6;
      const bottom = el.getBoundingClientRect().bottom;
      const navTop = nav.getBoundingClientRect().top;
      if (bottom <= threshold && navTop <= threshold + 1) return true;
      window.scrollBy({
        top: Math.max(0, bottom - threshold, navTop - threshold) + 24,
        behavior: 'instant',
      });
      return false;
    });
  }, { message: 'Real scroll reaches the anchor and sticky progress inset', timeout: 15_000 }).toBe(true);
  await expect(progress).toHaveAttribute('data-preview-docked', 'true', { timeout: 15_000 });
}

test.use({
  reducedMotion: 'reduce',
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
});
test.describe('high-DPI carton rendering', () => {
  test.use({ deviceScaleFactor: 3, hasTouch: true });

  test('carton-only preview renders at 2x and takes the dish out and back by tapping the scene', async ({ page }, info) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openOrder(page, 'light');
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(3);
    await scrollPastScene(page);

    const expectHighDpi = async (canvas: ReturnType<Page['locator']>) => {
      await expect(canvas).toBeVisible({ timeout: 15_000 });
      await expect.poll(() => canvas.evaluate(element => {
        const surface = element as HTMLCanvasElement;
        const gl = surface.getContext('webgl2');
        return Boolean(gl && surface.clientWidth > 0 && surface.clientHeight > 0 &&
          Math.abs(gl.drawingBufferWidth - 2 * surface.clientWidth) <= 2 &&
          Math.abs(gl.drawingBufferHeight - 2 * surface.clientHeight) <= 2);
      }), { timeout: 15_000 }).toBe(true);
    };

    await expectHighDpi(page.locator('.lc-paper-art canvas'));
    await page.locator('[data-tour="step1-event-type"] button').last().click();
    await page.locator('[data-tour="step1-meal-sarapan"]').click();
    await page.locator('[data-tour="step1-next"]').click();
    await page.getByRole('button', { name: 'Roti Canai', exact: true }).click();
    await scrollPastScene(page);
    const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
    const scene = sheet.locator('.lc-fold-stage');
    await expectHighDpi(scene.locator('canvas'));
    await expect(scene).toHaveAttribute('data-carton-count', '1');
    await expect(scene).toHaveAttribute('data-bowl-count', '0');
    const dish = (state: string) => expect(scene.locator('[data-dish]')).toHaveAttribute('data-dish', state, { timeout: 15_000 });
    await expect(scene).toHaveAccessibleName('Tekan untuk lihat isinya');
    await scene.tap({ position: { x: 12, y: 12 } });
    await expect(scene).toHaveAttribute('data-exploded', 'true');
    await expect(scene).toHaveAccessibleName('Tekan untuk masukkan semula');
    await dish('apart');
    // Only a dish whose own name says what its pieces are has them named.
    await expect(scene.locator('.lc-dish-part-label')).toHaveCount(0);
    await scene.tap({ position: { x: 12, y: 12 } });
    await expect(scene).toHaveAttribute('data-exploded', 'false');
    await dish('packed');
    await sheet.screenshot({ path: info.outputPath('high-dpi-carton.png') });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });
});

test('fast web scroll docks and restores the preview in both directions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openOrder(page, 'light', false);
  const progress = page.locator('.customer-order-progress');
  await expect(progress).toHaveAttribute('data-preview-docked', 'false');
  await scrollPastScene(page);
  await expect(progress).toHaveAttribute('data-preview-docked', 'true');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(progress).toHaveAttribute('data-preview-docked', 'false');
  await scrollPastScene(page);
  await expect(progress).toHaveAttribute('data-preview-docked', 'true');
});

// Regression (App Integrity QA, 2026-12-24): docking made the bar lower and the form jumped with it,
// so a tap on a meal could land beside the button.
for (const [width, height] of [[390, 844], [1280, 720]]) {
  test(`docking the preview does not move the form at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openOrder(page, 'light', false);
    const progress = page.locator('.customer-order-progress');
    const meal = page.locator('[data-tour="step1-meal-tengahari"]');
    const pageTop = () => meal.evaluate(el => el.getBoundingClientRect().top + window.scrollY);
    await page.evaluate(async () => { await document.fonts.ready; });
    await expect(progress).toHaveAttribute('data-preview-docked', 'false');
    const before = await pageTop();
    await scrollPastScene(page);
    expect(Math.abs(await pageTop() - before)).toBeLessThanOrEqual(1);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(progress).toHaveAttribute('data-preview-docked', 'false');
    expect(Math.abs(await pageTop() - before)).toBeLessThanOrEqual(1);
  });
}

// Owner's video, 2026-12-25: the red bar flickered as it docked, and its box was missing for half a second.
test('the docked bar holds through a small shift and keeps its drawn box', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  await openOrder(page, 'dark', false);
  const progress = page.locator('.customer-order-progress');
  const canvas = page.locator('.lc-preview-mini-art canvas');
  await expect(progress).toHaveAttribute('data-preview-docked', 'false');
  // Drawn before the bar first docks, from the page's only 3D canvas.
  const drawn = () => canvas.evaluate(element => {
    const { width, height } = element as HTMLCanvasElement;
    return (element as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, width, height).data.some(value => value > 0);
  });
  await expect.poll(drawn, { timeout: 15_000 }).toBe(true);
  await expect(page.locator('canvas:not(.lc-preview-mini-picture)')).toHaveCount(1);
  const sceneBelowHeader = (amount: number) => page.evaluate(shown => {
    const top = document.querySelector('.customer-page-header')!.getBoundingClientRect().bottom + 6;
    const bottom = document.querySelector('.customer-order-preview-anchor')!.getBoundingClientRect().bottom;
    window.scrollBy({ top: bottom - top - shown, behavior: 'instant' });
  }, amount);
  await sceneBelowHeader(-10);
  await expect(progress).toHaveAttribute('data-preview-docked', 'true');
  // As far as a phone's address bar can shift the measurement.
  await sceneBelowHeader(40);
  await page.waitForTimeout(300);
  await expect(progress).toHaveAttribute('data-preview-docked', 'true');
  await sceneBelowHeader(80);
  await expect(progress).toHaveAttribute('data-preview-docked', 'false');
  await sceneBelowHeader(-10);
  await expect(progress).toHaveAttribute('data-preview-docked', 'true');
  await expect(canvas).toBeVisible();
  expect(await drawn()).toBe(true);
});

test('mini artwork responds to the system motion preference', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openOrder(page, 'light');
  await scrollPastScene(page);
  const art = page.locator('.lc-preview-mini-art > .lc-kraft-viewport');
  expect(await art.evaluate(el => getComputedStyle(el).animationName)).not.toBe('none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await art.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
});

for (const width of [320, 390]) {
  test(`a late mobile keyboard keeps the focused notes visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openOrder(page, 'dark', false);
    await page.locator('[data-tour="step1-event-type"] button').last().click();
    await page.locator('[data-tour="step1-meal-tengahari"]').click();
    await page.locator('[data-tour="step1-next"]').click();
    await page.locator('[data-tour="step2-next"]').click();
    const notes = page.locator('#contact-notes');
    await page.clock.install();
    await notes.evaluate(el => {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await page.clock.fastForward(700);
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, 'height', { value: 375, configurable: true });
      viewport.dispatchEvent(new Event('resize'));
    });
    await page.clock.fastForward(100);
    await expect(notes).toBeFocused();
    await expect.poll(() => notes.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(352);
  });
}

for (const theme of ['light', 'dark']) {
  test(`${theme}: keyboard compacts the preview and keeps the focused field clear`, async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await openOrder(page, theme);
    await page.evaluate(() => { document.documentElement.style.fontSize = '22px'; });
    await scrollPastScene(page);
    await page.getByRole('button', { name: 'Tindakan kemajuan tempahan', exact: true }).click();
    const field = page.locator('#guests-input');
    await field.focus();
    await page.setViewportSize({ width: 320, height: 430 });
    const progress = page.locator('.customer-order-progress');
    await expect(progress).toHaveAttribute('data-keyboard-visible', 'true');
    await expect(page.locator('.lc-preview-mini-art')).toBeHidden();
    await expect(page.locator('.customer-progress-extras')).toBeHidden();
    // This spec renders the web scene, which has no bottom tab bar; the APK keyboard hiding
    // the tab bar is covered with the emulated Android shell in uiux-preservation.spec.ts.
    await expect(page.locator('#bottom-navigation')).toHaveCount(0);
    await field.fill('120');
    await expect(progress).toContainText('120 pax');
    await expect.poll(async () => {
      const fieldRect = (await field.boundingBox())!;
      const navRect = (await progress.boundingBox())!;
      return fieldRect.y >= navRect.y + navRect.height && fieldRect.y + fieldRect.height <= 430;
    }).toBe(true);
    await page.screenshot({ path: info.outputPath('keyboard-large-text.png') });
    await field.blur();
    await page.setViewportSize({ width: 320, height: 844 });
    await expect(progress).toHaveAttribute('data-keyboard-visible', 'false');
  });

  for (const width of [320, 390, 1280]) {
    test(`${theme} ${width}: persistent preview follows pax/style, expands and restores focus`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 844 });
      await openOrder(page, theme, width < 1000);
      await expect(page.locator('.customer-order-progress')).toHaveAttribute('data-preview-docked', 'false');
      await page.locator('#guests-input').fill('75');
      await page.locator('#guests-input').blur();
      await scrollPastScene(page);
      const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
      await expect(trigger).toContainText('75 pax');
      await page.screenshot({ path: info.outputPath('mini-preview.png') });
      const geometry = await page.evaluate(() => {
        const nav = document.querySelector('.customer-order-progress')!.getBoundingClientRect();
        const header = document.querySelector('.customer-page-header')!.getBoundingClientRect();
        return { navTop: nav.top, navHeight: nav.height, headerBottom: header.bottom };
      });
      expect(geometry.navTop).toBeGreaterThanOrEqual(geometry.headerBottom);
      expect(geometry.navTop - geometry.headerBottom).toBeLessThanOrEqual(8);
      expect(geometry.navHeight).toBeLessThanOrEqual(95);
      if (width >= 1024) {
        const aside = (await page.locator('.customer-order-aside').boundingBox())!;
        expect(aside.y).toBeGreaterThanOrEqual(geometry.navTop + geometry.navHeight);
      }
      await trigger.click();
      const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
      await expect(sheet).toBeVisible();
      await expect(sheet).toContainText('75 orang');
      const sheetBox = (await sheet.boundingBox())!;
      expect(sheetBox.y).toBeGreaterThanOrEqual(0);
      expect(sheetBox.y + sheetBox.height).toBeLessThanOrEqual(845);
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await page.getByRole('button', { name: 'Tindakan kemajuan tempahan', exact: true }).click();
      await expect(page.locator('.customer-order-help-toggle')).toBeVisible();
      await page.getByRole('button', { name: 'Tindakan kemajuan tempahan', exact: true }).click();
      await page.getByRole('radio', { name: /Bufet/ }).click();
      await scrollPastScene(page);
      await expect(trigger).toContainText('Bufet');
      await expect(page.locator('.lc-preview-mini-art svg[data-serving-style]')).toHaveAttribute('data-serving-style', 'buffet');
      await trigger.click();
      await expect(sheet).toContainText('75 orang · Bufet');
      await expect(sheet.getByRole('button', { name: 'Tekan untuk lihat isinya', exact: true })).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('buffet-sheet.png') });
      await page.keyboard.press('Escape');
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    });
  }

  test(`${theme}: selected dishes fill paper bowls that close on request`, async ({ page }, info) => {
    // SwiftShader uses shared CI CPU cores. Keep the interaction/assertion
    // timeouts bounded but allow additional time for the full visual flow.
    test.setTimeout(process.env.CI ? 150_000 : 90_000);
    await page.setViewportSize({ width: 320, height: 844 });
    await openOrder(page, theme);
    await page.locator('[data-tour="step1-event-type"] button').last().click();
    await page.locator('[data-tour="step1-meal-sarapan"]').click();
    await page.locator('[data-tour="step1-next"]').click();
    const asamLaksa = page.getByRole('button', { name: 'Asam Laksa', exact: true });
    const meeKari = page.getByRole('button', { name: 'Mee Kari', exact: true });
    await asamLaksa.click();
    await meeKari.click();
    await scrollPastScene(page);
    const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
    await expect(trigger).toContainText('2 pilihan');
    await expect(page.locator('.lc-preview-mini-art canvas')).toBeVisible({ timeout: 15_000 });
    await trigger.click();

    const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
    const dishes = sheet.getByRole('listitem');
    await expect(dishes).toHaveText(['Asam Laksa', 'Mee Kari']);
    await expect.poll(async () => (await dishes.first().boundingBox())?.height ?? Infinity).toBeLessThan(65);
    await expect(dishes.filter({ hasText: 'Asam Laksa' }).locator('img')).toHaveAttribute('src', /asam_laksa\.webp(?:\?|$)/);
    await expect(dishes.filter({ hasText: 'Mee Kari' }).locator('img')).toHaveAttribute('src', /mee_kari\.webp(?:\?|$)/);
    for (const image of await dishes.locator('img').all()) {
      await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }

    const fold = sheet.getByRole('button', { name: 'Tekan untuk lihat isinya', exact: true });
    const box = sheet.locator('.lc-fold-stage');
    await expect(box).toHaveAttribute('data-bowl-count', '2');
    await expect(box).toHaveAttribute('data-carton-count', '0');
    if (theme === 'light') await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(box.locator('canvas')).toBeVisible({ timeout: 15_000 });
    await expect(box).toHaveAttribute('data-folded', 'false');
    await expect(fold).toBeEnabled({ timeout: 15_000 });
    const canvas = box.locator('canvas');
    const asamCard = sheet.getByRole('button', { name: 'Asam Laksa', exact: true });
    const meeCard = sheet.getByRole('button', { name: 'Mee Kari', exact: true });
    await expect(asamCard).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: info.outputPath('pratonton-terbuka.png') });
    const asamCanvas = await canvas.screenshot({ path: info.outputPath('asam-canvas.png') });
    await meeCard.click();
    await expect(meeCard).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await canvas.screenshot({ path: info.outputPath('mee-canvas.png') })).equals(asamCanvas), {
      timeout: 15_000,
      intervals: [250, 500, 1_000],
    }).toBe(false);
    await page.screenshot({ path: info.outputPath('pratonton-mee-kari.png') });
    await expect(box).toHaveAttribute('data-folded', 'false', { timeout: 15_000 });
    await fold.click({ position: { x: 12, y: 12 } });
    const reopen = sheet.getByRole('button', { name: 'Tekan untuk masukkan semula', exact: true });
    await expect(reopen).toBeVisible();
    await expect(box).toHaveAttribute('data-exploded', 'true');
    await expect(box.locator('[data-dish]')).toHaveAttribute('data-dish', 'apart', { timeout: 30_000 });
    await expect(dishes).toHaveCount(2);
    await page.screenshot({ path: info.outputPath('hidangan-keluar.png') });
    if (theme === 'dark') {
      const canvas = box.locator('canvas');
      const beforeOrbit = await canvas.screenshot({ path: info.outputPath('sebelum-putaran.png') });
      const { x, y, width, height } = (await canvas.boundingBox())!;
      const start = { id: 0, x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      for (const offset of [14, 28, 42, 56, 70]) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ ...start, x: start.x + offset }],
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(async () => (await canvas.screenshot({ path: info.outputPath('selepas-putaran.png') })).equals(beforeOrbit), {
        timeout: 15_000,
      }).toBe(false);
      await expect(box).toHaveAttribute('data-exploded', 'true');
      await page.screenshot({ path: info.outputPath('putaran-sentuhan.png') });
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [{ id: 0, x: Math.round(x + 12), y: Math.round(y + 12) }],
      });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await reopen.press('Enter');
    }
    await expect(box).toHaveAttribute('data-exploded', 'false', { timeout: 15_000 });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    // Focus restoration can precede Radix's exit animation. Switching media
    // preferences before its animation finishes can cancel overlay removal.
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCount(0);
    if (theme === 'light') await page.emulateMedia({ reducedMotion: 'reduce' });

    await asamLaksa.click();
    await scrollPastScene(page);
    await expect(trigger).toContainText('1 pilihan');
    await expect(page.locator('.lc-preview-mini-art canvas')).toBeVisible({ timeout: 15_000 });
    await trigger.click();
    await expect(sheet.getByRole('listitem')).toHaveText(['Mee Kari']);
    if (theme === 'dark') {
      const canvas = box.locator('canvas');
      await expect(fold).toBeEnabled({ timeout: 15_000 });
      await canvas.evaluate(element => {
        const gl = (element as HTMLCanvasElement).getContext('webgl2');
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
      });
      await expect(sheet.getByRole('status')).toHaveText('Pratonton kotak 3D tidak tersedia pada peranti ini.');
      await expect(sheet.getByRole('listitem')).toHaveText(['Mee Kari']);
    }
  });
}

// Keep the final-review coverage independent from the long WebGL animation,
// image capture, dish switching and reopen sequence above. The release runner
// previously exhausted that test's total budget after reaching step four.
test('light: final order review opens the selected paper bowl already folded', async ({ page }) => {
  test.setTimeout(process.env.CI ? 150_000 : 90_000);
  await page.setViewportSize({ width: 320, height: 844 });
  await openOrder(page, 'light');
  await page.locator('[data-tour="step1-event-type"] button').last().click();
  await page.locator('[data-tour="step1-meal-sarapan"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  const asamLaksa = page.getByRole('button', { name: 'Asam Laksa', exact: true });
  await asamLaksa.click();
  await page.getByRole('button', { name: 'Mee Kari', exact: true }).click();
  await asamLaksa.click();
  await page.locator('[data-tour="step2-next"]').click();
  await page.locator('#contact-name').fill('Contoh Ujian');
  await page.locator('#contact-phone').fill('0100000000');
  await page.locator('#contact-email').fill('review@example.invalid');
  // Weekends and Putrajaya public holidays need 60 pax, more than this order has.
  // A fixed offset lands on one of those days whenever the run date lines up.
  let future = '';
  for (let days = 14; !future || isRestrictedBookingDay(future); days++) {
    future = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  }
  await page.locator('#event-date').fill(future);
  await page.locator('#contact-location').fill('Lokasi simulasi');
  // OrderForm resets scroll on step changes (smooth in normal-motion mode).
  // Keep reduced motion through this transition so the step's scroll reset
  // cannot race the docking scroll and hide the compact preview trigger.
  await page.locator('[data-tour="step3-next"]').click();
  await expect(page.locator('[data-tour="step4-sign-in"]')).toBeVisible();
  await scrollPastScene(page);
  const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
  await expect(trigger).toBeVisible({ timeout: 15_000 });
  await trigger.click({ timeout: 15_000 });
  const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
  await expect(sheet).toBeVisible();
  // Restore normal motion only after the review sheet is actually open.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const box = sheet.locator('.lc-fold-stage');
  await expect(box.locator('canvas')).toBeVisible({ timeout: 15_000 });
  await expect(sheet.getByRole('listitem')).toHaveText(['Mee Kari']);
  await expect(box).toHaveAttribute('data-bowl-count', '1');
  await expect(box).toHaveAttribute('data-folded', 'true', { timeout: 15_000 });
  // The box opens for the dish, and closes again once the dish is back.
  await sheet.getByRole('button', { name: 'Tekan untuk lihat isinya', exact: true }).press('Enter');
  await expect(box.locator('[data-dish]')).toHaveAttribute('data-dish', 'apart', { timeout: 30_000 });
  await expect(box).toHaveAttribute('data-folded', 'false');
  await sheet.getByRole('button', { name: 'Tekan untuk masukkan semula', exact: true }).press('Enter');
  await expect(box).toHaveAttribute('data-folded', 'true', { timeout: 30_000 });
});

test('full catering table shows a paper bowl, a carton and two drinks without changing the compact preview', async ({ page }, info) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await openOrder(page, 'light');
  await page.locator('[data-tour="step1-event-type"] button').last().click();
  await page.locator('[data-tour="step1-meal-sarapan"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  for (const name of ['Nasi Lemak Biasa', 'Asam Laksa', 'Teh Tarik', 'Milo']) {
    await page.getByRole('button', { name, exact: true }).click();
  }
  await scrollPastScene(page);
  const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
  await expect(trigger).toContainText('4 pilihan');
  await expect(page.locator('.lc-preview-mini-art canvas')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.lc-fold-stage[data-table-preview="true"]')).toHaveCount(0);
  await trigger.click();
  const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
  const stage = sheet.locator('.lc-fold-stage');
  await expect(stage).toHaveAttribute('data-table-preview', 'true');
  await expect(stage).toHaveAttribute('data-food-count', '2');
  await expect(stage).toHaveAttribute('data-bowl-count', '1');
  await expect(stage).toHaveAttribute('data-carton-count', '1');
  await expect(stage).toHaveAttribute('data-drink-count', '2');
  await expect(stage.locator('canvas')).toBeVisible({ timeout: 15_000 });
  // The sheet has the only 3D canvas; the bar keeps a copied picture.
  await expect(page.locator('canvas:not(.lc-preview-mini-picture)')).toHaveCount(1);
  await expect(sheet.getByRole('listitem')).toHaveCount(4);
  await expect(sheet.getByRole('listitem').filter({ hasText: 'Teh Tarik' }).locator('img')).toHaveAttribute('src', /teh_tarik\.webp(?:\?|$)/);
  await expect(sheet.getByRole('listitem').filter({ hasText: 'Milo' }).locator('img')).toHaveAttribute('src', /milo\.webp(?:\?|$)/);
  const fold = sheet.getByRole('button', { name: 'Tekan untuk lihat isinya', exact: true });
  await expect(fold).toBeEnabled({ timeout: 15_000 });
  await stage.screenshot({ path: info.outputPath('batik-table-open.png') });
  await fold.click({ position: { x: 12, y: 12 } });
  // Nasi Lemak comes first, so it alone comes apart into its seven named pieces.
  const pieces = ['Daun pisang', 'Timun', 'Nasi santan', 'Telur rebus', 'Sambal tumis', 'Ikan bilis', 'Kacang goreng'];
  for (const piece of pieces) {
    const label = stage.locator('.lc-dish-part-label', { hasText: piece });
    await expect(label).toHaveCSS('opacity', '1', { timeout: 15_000 });
    const [inner, outer] = [(await label.boundingBox())!, (await stage.boundingBox())!];
    expect(inner.x).toBeGreaterThanOrEqual(outer.x);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
  }
  await expect(stage).toHaveAttribute('data-drink-count', '2');
  await stage.screenshot({ path: info.outputPath('nasi-lemak-terurai.png') });
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.locator('.lc-preview-mini-art canvas')).toBeVisible({ timeout: 15_000 });
});

test('reorder restores exact choices and preserves edits during delayed menu load', async ({ page }) => {
  let releaseMenu!: () => void;
  const holdMenu = new Promise<void>(resolve => { releaseMenu = resolve; });
  try {
    await openOrder(page, 'light', false, {
      state: { reorderData: { to: 'Majlis Persendirian', quantity: 12, meals: ['breakfast'], preparationType: 'meal_box',
        menu: 'Sarapan: Asam Laksa | Minuman: Milo O | Menu Lain: Jus khas' } }, holdMenu,
    });
    const guests = page.locator('#guests-input');
    await expect(guests).toHaveValue('12');
    await guests.fill('24');
    await guests.blur();
    const loaded = page.waitForResponse(response => new URL(response.url()).pathname === '/api/menu' && response.ok());
    releaseMenu();
    await loaded;
    await expect(guests).toHaveValue('24');
    await page.locator('[data-tour="step1-next"]').click();
    await expect(page.getByPlaceholder('cth. Nasi Minyak dengan Ayam Masak Merah...')).toHaveValue('Jus khas');
    await scrollPastScene(page);
    const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
    const items = sheet.locator('.lc-preview-selected li');
    await expect(items).toHaveCount(3);
    await expect(items).toContainText(['Asam Laksa', 'Milo O', 'Jus khas']);
    await page.keyboard.press('Escape');
  } finally {
    releaseMenu();
  }
});

test('calendar date entry starts with no inherited menu and retains chosen date', async ({ page }) => {
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await page.addInitScript(() => {
    localStorage.setItem('wawasan_order_draft_state', JSON.stringify({ guests: 123, mealTypes: ['tengahari'], customMenu: 'Old draft' }));
    localStorage.setItem('wawasan_order_draft_step', '2');
  });
  await openOrder(page, 'dark', false, { state: { bookingDate: date } });
  await expect(page.locator('[data-tour="step1-event-type"] [aria-checked="true"]')).toHaveCount(0);
  await expect(page.locator('#guests-input')).toHaveValue('50');
  await page.locator('[data-tour="step1-event-type"] button').last().click();
  await page.locator('[data-tour="step1-meal-sarapan"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  // The step transition owns its initial scroll reset. Do not scroll the
  // outgoing step or race the incoming menu's geometry.
  await expect(page.locator('.customer-order-form')).toHaveAttribute('data-step', '2');
  await expect(page.locator('.customer-step-content')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('[data-tour="step2-next"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await scrollPastScene(page);
  const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
  await trigger.click();
  const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
  await expect(sheet.locator('.lc-preview-selected li')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('[data-tour="step2-next"]').click();
  await expect(page.locator('#event-date')).toHaveValue(date);
});
