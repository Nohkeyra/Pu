import { expect, test } from '@playwright/test';
import { DEFAULT_MENU_ITEMS } from '../src/constants/menu';

test.use({ reducedMotion: 'reduce' });

for (const width of [320, 390]) {
  test(`kuih asks for pieces per pax inside its own box at ${width}px, and the review names them`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
      if (url.pathname === '/api/menu') return route.fulfill({ json: { success: true, menuItems: DEFAULT_MENU_ITEMS } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], settings: {} } });
      return route.continue();
    });
    await page.addInitScript(() => {
      localStorage.setItem('wawasan_language', 'bm');
      localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
      sessionStorage.setItem('wawasan_guest_allowed', 'true');
      sessionStorage.setItem('wawasan_session_started', 'true');
      // A choice kept by an older version has no number yet.
      if (!localStorage.getItem('wawasan_order_draft_state')) {
        localStorage.setItem('wawasan_order_draft_step', '2');
        localStorage.setItem('wawasan_order_draft_state', JSON.stringify({ eventType: 'lain', mealTypes: ['sarapan'], guests: 30,
          dishes: [{ id: 'kuih_muih_campur_sarapan', nameEn: 'Kuih Muih Campur', nameBm: 'Kuih Muih Campur', category: 'breakfast' }] }));
      }
    });
    await page.goto('/#/order');
    const box = page.locator('.customer-menu-pcs');
    const card = page.locator('.customer-menu-card', { hasText: 'Kuih Muih Campur' });
    await expect(box).toHaveCount(1, { timeout: 20_000 });
    await expect(box).toContainText('2 pcs per pax');

    await card.click();
    await expect(box).toHaveCount(0);
    await card.click();
    const less = box.getByRole('button', { name: 'Kurangkan pcs: Kuih Muih Campur' });
    const more = box.getByRole('button', { name: 'Tambah pcs: Kuih Muih Campur' });
    for (const button of [less, more]) {
      const size = (await button.boundingBox())!;
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
    }
    await less.click();
    await expect(box).toContainText('1 pcs per pax');
    await expect(less).toBeDisabled();
    for (let pcs = 2; pcs <= 10; pcs++) await more.click();
    await expect(box).toContainText('10 pcs per pax');
    await expect(more).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (let pcs = 9; pcs >= 4; pcs--) await less.click();

    // The box beside it keeps its own height.
    const height = async (name: string) => (await page.locator('.customer-menu-card', { hasText: name }).first().boundingBox())!.height;
    expect(Math.abs((await height('Roti Canai')) - (await height('Roti Boom')))).toBeLessThanOrEqual(1);

    // Any other dish stays a plain box.
    await page.locator('.customer-menu-card', { hasText: 'Nasi Lemak Biasa' }).click();
    await expect(box).toHaveCount(1);

    await page.locator('[data-tour="step2-next"]').click();
    await expect(page.locator('.customer-order-note-list')).toContainText('Kuih Muih Campur (4 pcs per pax)');
  });
}
