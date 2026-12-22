import { test, expect, type Page } from '@playwright/test';

async function openMenuStep(page: Page, rejectPlayback = false) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"orders":[]}' });
    return route.continue();
  });
  await page.addInitScript((reject) => {
    localStorage.setItem('wawasan_order_draft_step', '2');
    localStorage.setItem('wawasan_order_draft_state', JSON.stringify({ eventType: 'lain', mealTypes: ['sarapan'], guests: 10, dishes: [], veggies: [], customMenu: '' }));
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    localStorage.setItem('wawasan_ghost_demo_seen_v1', 'true');
    sessionStorage.setItem('wawasan_privacy_completed', 'true');
    if (reject) HTMLMediaElement.prototype.play = () => Promise.reject(new Error('Simulated video failure'));
  }, rejectPlayback);
  await page.goto('/#/order');
  const splash = page.locator('[aria-label="Restoran Wawasan opening screen"]');
  await expect(splash).toBeHidden({ timeout: 15_000 });
  await expect(page.getByLabel('Find a dish or drink')).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => ((document.querySelector('video[src*="daun_penarik"]') as HTMLVideoElement | null)?.readyState ?? 0) >= 2);
}

/** The installed clock keeps running until paused. Reading the page clock and then
 *  pausing takes two round trips, and on a slow CI runner more than a second can pass
 *  in between, so the target is already in the past ("Cannot fast-forward to the past",
 *  PR 218). Read the clock again and retry instead of widening the jump, which would
 *  fire unrelated timers before the click. */
async function pauseSoon(page: Page) {
  for (let attempt = 0; ; attempt++) {
    const target = await page.evaluate(() => Date.now()) + 1_000;
    try {
      await page.clock.pauseAt(target);
      return;
    } catch (error) {
      if (attempt >= 4 || !String(error).includes('fast-forward to the past')) throw error;
    }
  }
}

async function expectStepThree(page: Page) {
  await expect.poll(() => page.evaluate(() => localStorage.getItem('wawasan_order_draft_step'))).toBe('3');
  const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('wawasan_order_draft_state') || '{}'));
  expect(draft.customMenu).toBe('Set Box Makanan dan Minuman');
}

test.use({ viewport: { width: 375, height: 812 } });

test('maskot and page move together and selection step completes', async ({ page }) => {
  await openMenuStep(page);
  const video = page.locator('video[src*="daun_penarik"]');
  // The asset is decoded by the setup above. Model successful playback for
  // this motion check so the decoder's watchdog cannot bypass the animation.
  await video.evaluate(mascot => {
    (mascot as HTMLVideoElement).play = () => Promise.resolve();
  });
  await page.clock.install({ time: Date.now() });
  await pauseSoon(page);
  await page.locator('[data-tour="step2-next"]').click();
  await expect(page.locator('.customer-step-content')).toHaveAttribute('aria-busy', 'true');
  // Advance through the windup into the pull, leaving the handoff timer paused.
  await page.clock.runFor(650);
  const motion = await page.waitForFunction(() => {
    const mascot = document.querySelector('video[src*="daun_penarik"]');
    const sheet = document.querySelector('.customer-step-content[aria-busy="true"] > div');
    if (!mascot || !sheet) return null;
    const mascotStyle = getComputedStyle(mascot);
    const videoX = new DOMMatrix(mascotStyle.transform).m41;
    if (mascotStyle.visibility !== 'visible' || videoX <= 10) return null;
    const sheetStyle = getComputedStyle(sheet);
    return { videoX, sheetX: new DOMMatrix(sheetStyle.transform).m41, pointerEvents: sheetStyle.pointerEvents };
  });
  const position = (await motion.jsonValue())!;
  expect(position.pointerEvents).toBe('none');
  expect(Math.abs(position.videoX - position.sheetX)).toBeLessThan(8);
  await page.clock.resume();
  await expectStepThree(page);
  await expect(video).toBeHidden();
});

test('reduced motion proceeds without waiting for animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openMenuStep(page);
  await page.locator('[data-tour="step2-next"]').click();
  await expectStepThree(page);
  await expect(page.locator('video[src*="daun_penarik"]')).toBeHidden();
});

test('playback failure never blocks the form', async ({ page }) => {
  await openMenuStep(page, true);
  await page.locator('[data-tour="step2-next"]').click();
  await expectStepThree(page);
});
