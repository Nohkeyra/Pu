import { test, expect, type Page } from '@playwright/test';

/** Landing motion (owner request 2026-12-23): reveal once, drawn title line, lower header, mouse tilt. */
async function openLanding(page: Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, items: [] }) });
    return route.continue();
  });
  await page.addInitScript(() => {
    localStorage.setItem('wawasan_language', 'bm');
    localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    sessionStorage.setItem('wawasan_privacy_completed', 'true');
  });
  await page.goto('/#/');
  await expect(page.locator('.landing-hero')).toBeVisible({ timeout: 20_000 });
}

const headerHeight = (page: Page) =>
  page.locator('.customer-page-header').evaluate((header) => header.getBoundingClientRect().height);
const pageTopOf = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => element.getBoundingClientRect().top + window.scrollY);

test.describe('with motion', () => {
  test.use({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference' });

  test('a section rises in when reached and stays when it is reached again', async ({ page }) => {
    await openLanding(page);
    const story = page.locator('.landing-story-grid');
    const parts = page.locator('.landing-visit .content-container > *');
    await expect(parts.first()).toHaveAttribute('data-reveal', 'waiting');
    await expect(parts.first()).toHaveCSS('opacity', '0');
    // A jump to the end also shows what was passed on the way.
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    await expect(parts.last()).toHaveCSS('opacity', '1');
    await expect(page.locator('[data-reveal="waiting"]')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(parts.first()).toHaveAttribute('data-reveal', 'shown');
    await expect(page.locator('.landing-menu-grid')).toHaveCSS('opacity', '1');
    await expect(story).toHaveCSS('opacity', '1');
  });

  test('the title ends sharp with its line drawn', async ({ page }) => {
    await openLanding(page);
    await expect(page.locator('#landing-brand-title')).toHaveCSS('filter', 'none');
    await expect(page.locator('.heritage-hero-underline path')).toHaveCSS('stroke-dashoffset', '0px');
  });

  test('the header gets lower without moving the page, and the section links stay attached', async ({ page }) => {
    await openLanding(page);
    const rest = await headerHeight(page);
    const menuTop = await pageTopOf(page, '#menu');
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
    await expect.poll(() => headerHeight(page)).toBeCloseTo(rest - 12, 0);
    expect(await pageTopOf(page, '#menu')).toBeCloseTo(menuTop, 0);
    await expect
      .poll(() => page.locator('.landing-section-nav').evaluate((nav) => nav.getBoundingClientRect().top))
      .toBeCloseTo(rest - 12, 0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect.poll(() => headerHeight(page)).toBeCloseTo(rest, 0);
  });

  test('a menu card turns towards the mouse and lies flat again', async ({ page }) => {
    await openLanding(page);
    const card = page.locator('.landing-menu-card').nth(1);
    await card.scrollIntoViewIfNeeded();
    await expect(page.locator('.landing-menu-grid')).toHaveCSS('opacity', '1');
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2, { steps: 4 });
    await expect(card).toHaveAttribute('data-tilting', '');
    expect(await card.evaluate((element) => parseFloat(element.style.getPropertyValue('--tilt-y')))).toBeGreaterThan(2);
    await page.mouse.move(2, box.y);
    await expect(card).not.toHaveAttribute('data-tilting', '');
    await expect(card).toHaveCSS('transform', /^matrix3d\(1, 0, 0, 0, 0, 1, 0/);
  });
});

test('Reduce Motion shows everything at once', async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
  await openLanding(page);
  await expect(page.locator('[data-reveal]')).toHaveCount(0);
  await expect(page.locator('#landing-brand-title')).toHaveCSS('animation-name', 'none');
  const card = page.locator('.landing-menu-card').nth(1);
  await card.hover();
  await expect(card).not.toHaveAttribute('data-tilting', '');
  await page.close();
});

test('between phone and desktop, Our Story fills the row and the page keeps one background', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openLanding(page);
  const [photo, copy] = await Promise.all(
    ['.landing-story-media', '.landing-story-copy'].map(async (part) => (await page.locator(part).boundingBox())!)
  );
  expect(copy.x).toBeGreaterThan(photo.x + photo.width);
  expect(Math.abs(copy.width - photo.width)).toBeLessThan(2);
  // The same margin on both sides.
  expect(820 - copy.x - copy.width).toBeCloseTo(photo.x, 0);
  const colours = await page
    .locator('main > section')
    .evaluateAll((sections) => new Set(sections.map((section) => getComputedStyle(section).backgroundColor)).size);
  expect(colours).toBe(1);
});

test('the section on screen is marked in the section links, and the contacts can be tapped', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await openLanding(page);
  const sections = page.getByRole('navigation', { name: 'Di halaman ini' });
  await expect(sections.locator('[aria-current]')).toHaveCount(0);
  for (const [id, name] of [['menu', 'Menu'], ['reviews', 'Ulasan'], ['story', 'Kisah']] as const) {
    await page.locator(`#${id}`).evaluate((section) => section.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await expect(sections.locator('[aria-current]')).toHaveText(name);
  }
  // The current link stays inside the row, also where the row is wider than the screen.
  const [row, link] = await Promise.all([sections.boundingBox(), sections.locator('[aria-current]').boundingBox()]);
  expect(link!.x).toBeGreaterThanOrEqual(row!.x);
  expect(link!.x + link!.width).toBeLessThanOrEqual(row!.x + row!.width);

  // Measured at rest: while the section rises in, rounding of the moving box can read 43.9998 for 44.
  const visit = page.locator('.landing-visit-info');
  await visit.scrollIntoViewIfNeeded();
  await expect(visit.locator('xpath=ancestor-or-self::*[@data-reveal]')).toHaveAttribute('data-reveal', 'shown');
  await page.evaluate(() => Promise.allSettled(document.getAnimations()
    .filter((motion) => Number.isFinite(Number(motion.effect?.getComputedTiming().endTime)))
    .map((motion) => motion.finished)));
  for (const start of ['tel:+60', 'https://wa.me/60', 'mailto:']) {
    const contact = visit.locator(`a[href^="${start}"]`);
    await expect(contact).toHaveCount(1);
    expect((await contact.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test('the splash opens straight onto the landing: no loader and no empty screen between them', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __opening: string[] }).__opening = seen;
    const look = () => {
      const splash = document.querySelector('.splash-welcome');
      const landing = document.querySelector('.landing-hero');
      const loader = document.querySelector('img[alt="Loading"]');
      const state = loader ? 'loader' : landing ? 'landing' : splash ? 'splash' : 'empty';
      if (seen.at(-1) !== state) seen.push(state);
      if (!landing || splash) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await openLanding(page);
  await expect(page.locator('.splash-welcome')).toHaveCount(0, { timeout: 15_000 });
  const opening = await page.evaluate(() => (window as unknown as { __opening: string[] }).__opening);
  // Before React starts the document is empty; from the splash on, every frame shows something.
  expect(opening.slice(opening.indexOf('splash'))).toEqual(['splash', 'landing']);
});
