import { test, expect, type Page } from '@playwright/test';
import { DEFAULT_MENU_ITEMS } from '../src/constants/menu';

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
});
test.describe('high-DPI dish rendering', () => {
  test.use({ deviceScaleFactor: 3, hasTouch: true });

  test('the dish is drawn at device pixels and comes apart and back by tapping it', async ({ page }, info) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openOrder(page, 'light');
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(3);
    await page.locator('[data-tour="step1-event-type"] button').last().click();
    await page.locator('[data-tour="step1-meal-sarapan"]').click();
    await page.locator('[data-tour="step1-next"]').click();
    await page.getByRole('button', { name: 'Roti Canai', exact: true }).click();
    await scrollPastScene(page);
    const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
    const scene = sheet.locator('.lc-dish-stage');
    await expect.poll(() => scene.locator('canvas').evaluate(element => {
      const surface = element as HTMLCanvasElement;
      return surface.clientWidth > 0 && Math.abs(surface.width - 3 * surface.clientWidth) <= 3;
    }), { timeout: 15_000 }).toBe(true);
    const dish = (state: string) => expect(scene.locator('[data-dish]')).toHaveAttribute('data-dish', state, { timeout: 15_000 });
    await expect(scene).toHaveAccessibleName('Tekan untuk lihat isinya');
    await scene.tap({ position: { x: 12, y: 12 } });
    await expect(scene).toHaveAttribute('data-exploded', 'true');
    await expect(scene).toHaveAccessibleName('Tekan untuk satukan semula');
    await dish('apart');
    await expect(scene.locator('.lc-dish-part-label')).toHaveText(['Roti canai', 'Kuah dhal', 'Kuah kari ikan', 'Sambal'], { useInnerText: true });
    await expect(sheet.getByText('Juga ada dalam hidangan ini: Marjerin')).toBeVisible();
    await scene.tap({ position: { x: 12, y: 12 } });
    await expect(scene).toHaveAttribute('data-exploded', 'false');
    await dish('packed');
    await sheet.screenshot({ path: info.outputPath('high-dpi-dish.png') });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });
});

test('the small dish above the form draws and opens without errors', async ({ page }) => {
  // It has no names, so it must not try to place any.
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await openOrder(page, 'light', false);
  await page.locator('[data-tour="step1-event-type"] button').last().click();
  await page.locator('[data-tour="step1-meal-tengahari"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  await page.getByRole('button', { name: 'Asam Pedas', exact: true }).click();

  const dish = page.locator('.lc-dish-inline [data-dish]');
  await expect(dish).toHaveAttribute('data-dish', 'packed', { timeout: 15_000 });
  await page.locator('.lc-dish-inline').click();
  await expect(dish).toHaveAttribute('data-dish', 'apart', { timeout: 15_000 });
  expect(errors).toEqual([]);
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
test('the docked bar holds through a small shift and keeps its picture', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  await openOrder(page, 'dark', false);
  const progress = page.locator('.customer-order-progress');
  const picture = page.locator('.lc-preview-mini-art > :is(svg, img)');
  await expect(progress).toHaveAttribute('data-preview-docked', 'false');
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
  await expect(picture).toBeVisible();
});

test('mini artwork responds to the system motion preference', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openOrder(page, 'light');
  await scrollPastScene(page);
  const art = page.locator('.lc-preview-mini-art > :is(svg, img)');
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
      await expect(sheet).toContainText('75 pax');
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
      await expect(page.locator('.lc-preview-mini-art img[data-plate]')).toBeVisible();
      await trigger.click();
      await expect(sheet).toContainText('75 pax · Bufet');
      await expect(sheet.getByRole('button', { name: 'Tekan untuk lihat isinya', exact: true })).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('buffet-sheet.png') });
      await page.keyboard.press('Escape');
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    });
  }

  test(`${theme}: selected dishes are shown one at a time and open`, async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 844 });
    await openOrder(page, theme);
    await page.locator('[data-tour="step1-event-type"] button').last().click();
    await page.locator('[data-tour="step1-meal-sarapan"]').click();
    await page.locator('[data-tour="step1-next"]').click();
    await page.getByRole('button', { name: 'Asam Laksa', exact: true }).click();
    await page.getByRole('button', { name: 'Mee Kari', exact: true }).click();
    await scrollPastScene(page);
    const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
    await expect(trigger).toContainText('2 pilihan');
    await expect(page.locator('.lc-preview-mini-art img')).toBeVisible();
    await trigger.click();

    const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
    const dishes = sheet.getByRole('listitem');
    await expect(dishes).toHaveText(['Asam Laksa', 'Mee Kari']);
    await expect.poll(async () => (await dishes.first().boundingBox())?.height ?? Infinity).toBeLessThan(65);
    await expect(dishes.filter({ hasText: 'Asam Laksa' }).locator('img')).toHaveAttribute('src', /asam_laksa\.webp(?:\?|$)/);
    await expect(dishes.filter({ hasText: 'Mee Kari' }).locator('img')).toHaveAttribute('src', /mee_kari\.webp(?:\?|$)/);

    const stage = sheet.locator('.lc-dish-stage');
    const canvas = stage.locator('canvas');
    const dish = (state: string) => expect(stage.locator('[data-dish]')).toHaveAttribute('data-dish', state, { timeout: 15_000 });
    const asamCard = sheet.getByRole('button', { name: 'Asam Laksa', exact: true });
    const meeCard = sheet.getByRole('button', { name: 'Mee Kari', exact: true });
    await expect(asamCard).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas).toBeVisible();
    await dish('packed');
    const asam = await canvas.screenshot({ path: info.outputPath('asam.png') });
    await meeCard.click();
    await expect(meeCard).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await canvas.screenshot({ path: info.outputPath('mee.png') })).equals(asam)).toBe(false);
    // With motion reduced the dish waits for the tap; otherwise it opens by itself once it has arrived.
    await stage.click({ position: { x: 12, y: 12 } });
    await dish('apart');
    await stage.press('Enter');
    await dish('packed');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await asamCard.click();
    await expect(stage).toHaveAttribute('data-exploded', 'true', { timeout: 15_000 });
    await dish('apart');
    await page.screenshot({ path: info.outputPath('hidangan-keluar.png') });
    await stage.press('Enter');
    await dish('packed');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(sheet).toHaveCount(0);
  });
}

test('a named dish shows its parts inside the stage, and a made drink opens too', async ({ page }, info) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await openOrder(page, 'light');
  await page.locator('[data-tour="step1-event-type"] button').last().click();
  await page.locator('[data-tour="step1-meal-sarapan"]').click();
  // Packet drinks are on the lunch menu only.
  await page.locator('[data-tour="step1-meal-tengahari"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  for (const name of ['Nasi Lemak Biasa', 'Asam Laksa', 'Teh Tarik', 'Tetra Pak Mineral Water']) {
    await page.getByRole('button', { name, exact: true }).first().click();
  }
  await scrollPastScene(page);
  const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
  await expect(trigger).toContainText('4 pilihan');
  await trigger.click();
  const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
  const stage = sheet.locator('.lc-dish-stage');
  await expect(sheet.getByRole('listitem')).toHaveCount(4);
  await expect(sheet.getByRole('listitem').filter({ hasText: 'Teh Tarik' }).locator('img')).toHaveAttribute('src', /teh_tarik\.webp(?:\?|$)/);
  // A packet drink has nothing to take apart.
  await expect(sheet.getByRole('listitem').filter({ hasText: 'Tetra Pak' }).locator('img')).toHaveAttribute('src', /tetra_pak_mineral_water\.webp(?:\?|$)/);
  await expect(sheet.getByRole('button', { name: 'Tetra Pak Mineral Water', exact: true })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Nasi Lemak Biasa', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(stage).toHaveCount(1);
  await stage.click({ position: { x: 12, y: 12 } });
  const namedInside = async (pieces: string[]) => {
    for (const piece of pieces) {
      const label = stage.locator('.lc-dish-part-label', { hasText: piece });
      await expect(label).toHaveCSS('opacity', '1', { timeout: 15_000 });
      const [inner, outer] = [(await label.boundingBox())!, (await stage.boundingBox())!];
      expect(inner.x).toBeGreaterThanOrEqual(outer.x);
      expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
      expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
    }
  };
  await namedInside(['Timun', 'Nasi lemak', 'Telur rebus', 'Sambal tumis', 'Ikan bilis', 'Kacang']);
  await stage.screenshot({ path: info.outputPath('nasi-lemak-terurai.png') });

  await sheet.getByRole('button', { name: 'Teh Tarik', exact: true }).click();
  await expect(stage).toHaveAttribute('data-exploded', 'false');
  await stage.click({ position: { x: 12, y: 12 } });
  await expect(stage.locator('[data-dish]')).toHaveAttribute('data-dish', 'apart', { timeout: 15_000 });
  // It bursts open into one picture on its own dark ground.
  await expect(stage.locator('[data-dish]')).toHaveAttribute('data-ground', 'dark');
  await namedInside(['Air panas', 'Daun teh', 'Teh pekat', 'Susu sejat', 'Susu pekat', 'Buih']);
  await stage.screenshot({ path: info.outputPath('teh-tarik-terurai.png') });
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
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
