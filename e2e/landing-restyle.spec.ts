import { test, expect, type Page } from '@playwright/test';

async function openLanding(page: Page, theme: 'light' | 'dark') {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/'))
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          orders: [],
          items: [],
          sessions: {},
          notifications: [],
          enabled: false,
        }),
      });
    return route.continue();
  });
  await page.addInitScript((value) => {
    if (window.top !== window) return;
    localStorage.setItem('app_theme', value);
    localStorage.setItem('CapacitorStorage.app_theme', value);
    localStorage.setItem('wawasan_language', 'bm');
    localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    sessionStorage.setItem('wawasan_privacy_completed', 'true');
  }, theme);
  await page.goto('/#/');
  await expect(page.locator('.landing-hero')).toBeVisible({ timeout: 20_000 });
}

test.use({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: menu search, categories and no-results recovery work together`, async ({
    page,
  }) => {
    await openLanding(page, theme);
    await page.locator('.heritage-hero-actions').getByRole('link', { name: 'Lihat Menu' }).click();
    const categories = page.getByRole('group', { name: 'Kategori menu' });
    await categories.getByRole('button', { name: 'Minuman', exact: true }).click();
    await expect(categories.getByRole('button', { name: 'Minuman', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('.landing-menu-card')).toHaveCount(2);
    const search = page.getByRole('searchbox', { name: 'Cari sajian' });
    await search.fill('teh tarik');
    await expect(page.locator('.landing-menu-card')).toHaveCount(1);
    await expect(page.locator('.landing-menu-card h3')).toHaveText('Teh Tarik Kaw');
    await search.fill('no-matching-dish-123');
    await expect(page.getByRole('heading', { name: 'Sajian tidak ditemui' })).toBeVisible();
    await page.getByRole('button', { name: 'Lihat semua sajian', exact: true }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(
      categories.getByRole('button', { name: 'Semua sajian', exact: true })
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.landing-menu-card')).toHaveCount(8);
    await search.fill('teh');
    await page.getByRole('button', { name: 'Kosongkan carian' }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
  });

  test(`${theme}: tablet menu is visible, traps Tab, closes with Escape and reaches sections`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 1000 });
    await openLanding(page, theme);
    const open = page.getByRole('button', { name: 'Buka menu', exact: true });
    await open.click();
    const menu = page.getByRole('dialog', { name: 'Menu utama' });
    await expect(menu).toBeVisible();
    const close = menu.getByRole('button', { name: 'Tutup menu' });
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(menu.getByRole('link').last()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(open).toBeFocused();
    await open.click();
    await menu.getByRole('link', { name: 'Menu', exact: true }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.locator('#menu')).toBeInViewport();
    await expect(page.locator('#menu')).toBeFocused();
    await expect(page).toHaveURL(/#\/$/);
  });

  test(`${theme}: primary order action works as a guest and keeps brand typography`, async ({
    page,
  }) => {
    await openLanding(page, theme);
    const brand = page.locator('#landing-brand-title');
    await expect(brand).toHaveText('Restoran Wawasan');
    expect(await brand.evaluate((element) => getComputedStyle(element).fontFamily)).toContain(
      'Uncial Antiqua'
    );
    expect(
      await page
        .locator('.landing-hero')
        .evaluate(
          (element) =>
            [...element.getAnimations({ subtree: true })].filter(
              (animation) => animation.playState === 'running'
            ).length
        )
    ).toBe(0);
    await page
      .locator('.heritage-hero-actions')
      .getByRole('link', { name: 'Tempah Katering' })
      .click();
    await expect(page).toHaveURL(/#\/order$/);
    await expect(page.locator('.customer-page')).toBeVisible();
  });
}

// Regression (owner, 2026-12-15): the header wordmark wrapped to two lines at 390–412 px,
// then clipped at 360 px in CI only (no spare room, buttons resizing mid-measure).
for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: header wordmark stays on one line, unclipped, with one theme control`, async ({ page }) => {
    await openLanding(page, theme);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const wordmark = page.locator('#app-header a span.font-artistic', { hasText: 'Restoran Wawasan' });
    const theme_ = page.locator('#app-header .landing-header-theme');
    for (const width of [320, 340, 359, 360, 375, 390, 412, 768]) {
      await page.setViewportSize({ width, height: 900 });
      const metrics = await wordmark.evaluate((element) => {
        const link = element.closest('a')!;
        const bar = link.parentElement!;
        const actions = bar.lastElementChild!;
        return {
          lines: Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight)),
          clipped: element.scrollWidth > element.clientWidth + 1,
          // Room left between the brand link and the buttons: a fit with no spare room
          // passed here and clipped in CI, where font metrics differ slightly.
          spare: Math.floor(actions.getBoundingClientRect().left - link.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).columnGap)),
          // The self-hosted face is really in use, not a system fallback.
          uncialLoaded: document.fonts.check(`${getComputedStyle(element).fontSize} "Uncial Antiqua"`),
          // Nothing in the header is still animating its size after the resize.
          sizeTransitions: document.getAnimations().filter((animation) =>
            (animation as CSSTransition).transitionProperty?.match(/width|height|padding|font-size/) &&
            (animation.effect as KeyframeEffect | null)?.target instanceof Element &&
            document.getElementById('app-header')!.contains((animation.effect as KeyframeEffect).target as Element)).length,
        };
      });
      expect(metrics, `${width}px`).toMatchObject({ lines: 1, clipped: false, uncialLoaded: true, sizeTransitions: 0 });
      expect(metrics.spare, `${width}px spare room`).toBeGreaterThanOrEqual(8);
      await expect(theme_).toBeVisible();
    }
    // The small-screen menu reaches Order and Sign in, and carries no second theme control.
    await page.setViewportSize({ width: 390, height: 900 });
    await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'Menu utama' });
    await expect(menu.getByRole('link', { name: 'Tempah', exact: true })).toBeVisible();
    await expect(menu.getByRole('button', { name: /Log Masuk Ahli/ })).toBeVisible();
    await expect(menu.getByRole('button', { name: /^(Cerah|Gelap)$/ })).toHaveCount(0);
    await menu.getByRole('link', { name: 'Tempah', exact: true }).click();
    await expect(page).toHaveURL(/#\/order$/);
  });
}

for (const width of [320, 390, 1280, 1440]) {
  test(`landing navigation and header fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openLanding(page, 'light');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    await expect(page.getByRole('main')).toHaveCount(1);
    const skip = page.getByRole('link', { name: /skip to main content/i });
    await skip.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();

    const visibleHeaderControls = page.locator('#app-header :is(a, button):visible');
    for (const control of await visibleHeaderControls.all()) {
      const bounds = await control.boundingBox();
      expect(bounds?.x).toBeGreaterThanOrEqual(0);
      expect((bounds?.x ?? width) + (bounds?.width ?? 1)).toBeLessThanOrEqual(width);
    }

    const menuLink = page.locator('.heritage-hero-actions a[href="#menu"]');
    await menuLink.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#menu')).toBeFocused();
    await expect(page).toHaveURL(/#\/$/);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`static batik is full width and does not move with scroll or pointer: ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openLanding(page, theme);
    const art = page.locator('.heritage-hero-artwork');
    const image = art.locator('img');
    await expect(image).toBeVisible();
    await expect.poll(async () => image.evaluate(el => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await page.evaluate(async () => { await document.fonts.ready; });
    const before = await art.evaluate(el => ({
      transform: getComputedStyle(el).transform,
      opacity: getComputedStyle(el).opacity,
      width: el.getBoundingClientRect().width,
      sceneWidth: el.parentElement!.getBoundingClientRect().width,
    }));
    expect(before.width).toBeCloseTo(before.sceneWidth, 0);
    await page.mouse.move(10, 10);
    await page.evaluate(() => window.scrollTo({ top: 240, behavior: 'instant' }));
    // The viewport/scene can resize as scrollbar or font layout settles. Keep
    // transform and opacity exact and require full-width artwork in both frames.
    await expect.poll(async () => {
      const after = await art.evaluate(el => ({
        transform: getComputedStyle(el).transform,
        opacity: getComputedStyle(el).opacity,
        width: el.getBoundingClientRect().width,
        sceneWidth: el.parentElement!.getBoundingClientRect().width,
      }));
      return {
        transform: after.transform,
        opacity: after.opacity,
        widthStable: Math.abs(after.width - after.sceneWidth) <= 0.05 &&
          Math.abs((after.width - before.width) - (after.sceneWidth - before.sceneWidth)) <= 0.05,
      };
    }).toEqual({
      transform: before.transform,
      opacity: before.opacity,
      widthStable: true,
    });
    await expect(image).toHaveCSS('transform', 'none');
    await expect(page.locator('#app-footer .landing-footer-batik')).toHaveCSS('transform', 'none');
  });
}
