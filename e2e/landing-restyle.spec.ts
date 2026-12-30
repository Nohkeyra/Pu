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
    await page.locator('.heritage-hero-actions').getByRole('link', { name: 'Lihat menu' }).click();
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
    // Four dishes until the person asks for the rest (owner, 2026-12-30).
    await expect(page.locator('.landing-menu-card')).toHaveCount(4);
    await page.getByRole('button', { name: 'Lihat semua (8)', exact: true }).click();
    await expect(page.locator('.landing-menu-card')).toHaveCount(8);
    await page.getByRole('button', { name: 'Tunjuk kurang', exact: true }).click();
    await expect(page.locator('.landing-menu-card')).toHaveCount(4);
    await search.fill('teh');
    await page.getByRole('button', { name: 'Kosongkan carian' }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
  });

  test(`${theme}: tablet menu is the shared app menu, traps Tab, closes with Escape; section links reach sections`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 1000 });
    await openLanding(page, theme);
    // One header on every web page (owner decision K1): the landing opens the same menu as the app.
    await expect(page.locator('.customer-page-header[data-platform="web"]')).toHaveCount(1);
    const open = page.getByRole('button', { name: 'Buka menu', exact: true });
    await open.click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Utama', exact: true })).toHaveAttribute('aria-current', 'page');
    for (let step = 0; step < 9; step += 1) {
      await page.keyboard.press('Tab');
      expect(await menu.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(open).toBeFocused();
    // The landing's own sections sit in an in-page row under the header, sticky while scrolling.
    const sections = page.getByRole('navigation', { name: 'Di halaman ini' });
    await sections.getByRole('link', { name: 'Ulasan', exact: true }).click();
    await expect(page.locator('#reviews')).toBeInViewport();
    await expect(page).toHaveURL(/#\/$/);
    await expect.poll(async () => {
      const [nav, header, reviews] = await Promise.all([
        sections.boundingBox(), page.locator('.customer-page-header').boundingBox(), page.locator('#reviews').boundingBox(),
      ]);
      return Math.round(nav!.y - header!.height) === 0 && reviews!.y >= nav!.y + nav!.height;
    }).toBe(true);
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

// Regression (owner, 2026-12-15): the header wordmark wrapped to two lines at 320–412 px,
// then clipped at 360 px in CI only (no spare room). The landing and the app pages share one
// header now (K1), so both are measured; the "Pak Usop" caption gives way below 360 px (D1).
for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: header wordmark stays on one line, unclipped, with one theme control`, async ({ page }) => {
    await openLanding(page, theme);
    for (const route of ['/', '/order']) {
      if (route !== '/') await page.goto(`/#${route}`);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const wordmark = page.locator('.customer-page-header .customer-brand-name');
      const theme_ = page.locator('.customer-page-header .customer-theme-toggle');
      for (const width of [320, 340, 359, 360, 375, 390, 412, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const metrics = await wordmark.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const caption = element.parentElement!.querySelector('.customer-brand-caption')!;
          return {
            lines: Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight)),
            clipped: element.scrollWidth > element.clientWidth + 1,
            // Room the bar leaves beside the text: a fit with no spare room clipped in CI,
            // where font metrics differ slightly.
            spare: Math.floor(element.parentElement!.getBoundingClientRect().width - range.getBoundingClientRect().width),
            fontSize: parseFloat(getComputedStyle(element).fontSize),
            caption: getComputedStyle(caption).display !== 'none',
            // The self-hosted face is really in use, not a system fallback.
            uncialLoaded: document.fonts.check(`${getComputedStyle(element).fontSize} "Uncial Antiqua"`),
            overflowX: document.documentElement.scrollWidth > window.innerWidth,
            // From 1024px the links sit beside the brand: they must not overlap it.
            navGap: (() => {
              const nav = document.getElementById('customer-top-navigation');
              if (!nav || getComputedStyle(nav).display === 'none') return null;
              return Math.floor(nav.getBoundingClientRect().left - element.getBoundingClientRect().right);
            })(),
          };
        });
        const where = `${route} ${width}px`;
        expect(metrics, where).toMatchObject({ lines: 1, clipped: false, uncialLoaded: true, overflowX: false, caption: width >= 360 });
        if (metrics.navGap === null) expect(metrics.spare, `${where} spare room`).toBeGreaterThanOrEqual(8);
        else expect(metrics.navGap, `${where} room before the links`).toBeGreaterThanOrEqual(8);
        expect(metrics.fontSize, `${where} font size`).toBeGreaterThanOrEqual(12);
        await expect(theme_).toBeVisible();
      }
    }
    // The small-screen menu reaches Order and carries no second theme control; Sign in sits in the page actions.
    await page.goto('/#/');
    await page.setViewportSize({ width: 390, height: 900 });
    await page.getByRole('button', { name: 'Tindakan halaman', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Tindakan halaman' }).getByRole('button', { name: 'Log masuk / Daftar' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Buka menu', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await expect(menu.getByRole('button', { name: /tema/i })).toHaveCount(0);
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

    const visibleHeaderControls = page.locator('.customer-page-header :is(a, button):visible');
    // The section links scroll sideways inside their own row; the row itself fits the page.
    const sectionRow = await page.locator('.landing-section-nav').boundingBox();
    expect(sectionRow!.x).toBeGreaterThanOrEqual(0);
    expect(sectionRow!.x + sectionRow!.width).toBeLessThanOrEqual(width);
    // The links sit in the middle of the row at every width (they were left-aligned below
    // 560px), and the first link never starts outside the row.
    const linkSpan = await page.locator('.landing-section-nav-list').evaluate(list => {
      const listBox = list.getBoundingClientRect();
      const links = list.querySelectorAll('.landing-section-nav-link');
      const first = links[0].getBoundingClientRect();
      const last = links[links.length - 1].getBoundingClientRect();
      return { listLeft: listBox.left, listRight: listBox.right, first: first.left, last: last.right, overflows: list.scrollWidth > list.clientWidth };
    });
    expect(linkSpan.first).toBeGreaterThanOrEqual(linkSpan.listLeft);
    if (!linkSpan.overflows) {
      expect(Math.abs((linkSpan.first - linkSpan.listLeft) - (linkSpan.listRight - linkSpan.last))).toBeLessThanOrEqual(2);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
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
