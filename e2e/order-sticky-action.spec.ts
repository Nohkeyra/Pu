import { test, expect, type Page } from '@playwright/test';

async function openOrder(page: Page, theme: string) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], menuItems: [], settings: {} } });
    return route.continue();
  });
  await page.addInitScript(value => {
    localStorage.setItem('app_theme', value); localStorage.setItem('wawasan_language', 'bm');
    localStorage.setItem('wawasan_order_tip_dismissed_v1', '1'); localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true'); sessionStorage.setItem('wawasan_guest_allowed', 'true');
  }, theme);
  await page.goto('/#/order');
  await expect(page.locator('[aria-label="Restoran Wawasan opening screen"]')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('[data-tour="step1-next"]')).toBeVisible({ timeout: 20_000 });
}

const geometry = (page: Page) => page.evaluate(() => {
  const next = document.querySelector('[data-tour="step1-next"]')!.getBoundingClientRect();
  const dock = document.querySelector('#bottom-navigation')?.getBoundingClientRect();
  return { nextTop: next.top, nextBottom: next.bottom, dockTop: dock?.top ?? innerHeight, height: innerHeight };
});

for (const theme of ['dark', 'light']) {
  test(`${theme}: the step action stays reachable above the navigation on a tall phone`, async ({ page }, info) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await openOrder(page, theme);
    // Without scrolling, the action sits fully on screen and clear of the navigation.
    await expect.poll(async () => {
      const box = await geometry(page);
      return box.nextTop >= 0 && box.nextBottom <= box.dockTop;
    }).toBe(true);
    const next = page.locator('[data-tour="step1-next"]');
    await expect.poll(() => next.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    })).toBe(true);
    await page.screenshot({ path: info.outputPath('sticky-step-action.png') });
  });
}

test('a short viewport keeps the step action inline with the form', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 520 });
  await openOrder(page, 'dark');
  await expect(page.locator('[data-tour="step1-next"]')).toHaveCSS('position', 'static');
});
