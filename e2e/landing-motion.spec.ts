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

/** Scrolls to a point of the Nasi Lemak scene: 0 is the start, 1 the end. */
const scrollScene = (page: Page, amount: number) =>
  page.evaluate((part) => {
    const track = document.querySelector<HTMLElement>('.dish-assembly-track')!;
    const stage = document.querySelector<HTMLElement>('.dish-assembly-stage')!;
    const top = track.getBoundingClientRect().top + window.scrollY - 105;
    window.scrollTo({ top: top + part * (track.offsetHeight - stage.offsetHeight), behavior: 'instant' });
  }, amount);
const labelOpacity = (page: Page) =>
  page.locator('.dish-assembly-label').evaluateAll((labels) => labels.map((label) => Number(getComputedStyle(label).opacity)));

for (const width of [360, 412, 1280]) {
  test.describe(`Nasi Lemak scene at ${width}px`, () => {
    test.use({ viewport: { width, height: width === 360 ? 640 : 800 }, reducedMotion: 'no-preference' });

    test('comes apart with its labels, then ends in the box before the menu', async ({ page }) => {
      await openLanding(page);
      await scrollScene(page, 0.5);
      await expect.poll(async () => Math.min(...(await labelOpacity(page)))).toBe(1);
      const inside = await page.locator('.dish-assembly-label').evaluateAll((labels) =>
        labels.every((label) => {
          const box = label.getBoundingClientRect();
          return box.left >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight && box.height >= 13;
        })
      );
      expect(inside).toBe(true);
      await scrollScene(page, 1);
      await expect.poll(async () => Math.max(...(await labelOpacity(page)))).toBe(0);
      await expect(page.locator('.dish-assembly-box').last()).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect(await pageTopOf(page, '.dish-assembly')).toBeLessThan(await pageTopOf(page, '#menu'));
    });
  });
}

test.describe('Nasi Lemak scene with reduced motion', () => {
  test.use({ viewport: { width: 412, height: 800 }, reducedMotion: 'reduce' });

  test('shows the labelled parts without any extra scrolling', async ({ page }) => {
    await openLanding(page);
    await expect.poll(async () => Math.min(...(await labelOpacity(page)))).toBe(1);
    const extra = await page.evaluate(
      () => document.querySelector<HTMLElement>('.dish-assembly-track')!.offsetHeight - document.querySelector<HTMLElement>('.dish-assembly-stage')!.offsetHeight
    );
    expect(extra).toBe(0);
  });
});
