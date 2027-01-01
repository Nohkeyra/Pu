import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { cutOutDish, menuPicture } from '../server/services/dishCutout';
import { uploadedPicturePath } from '../src/lib/uploadedPicture';

/** A plate at the foot with two things over it, on the blue ground the owner is asked for. */
const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1600"><rect width="900" height="1600" fill="#0047ff"/>
  <ellipse cx="450" cy="1400" rx="380" ry="130" fill="#ececec"/><circle cx="450" cy="1330" r="120" fill="#e0b040"/>
  <ellipse cx="380" cy="300" rx="90" ry="50" fill="#2e7d32"/><circle cx="560" cy="700" r="70" fill="#c62828"/></svg>`;

for (const theme of ['light', 'dark']) {
  test(`a dish with a picture the owner uploaded comes apart in the order, ${theme}`, async ({ page }, info) => {
    test.setTimeout(90_000);
    const { picture, height, rim } = await cutOutDish(await sharp(Buffer.from(DRAWING)).jpeg().toBuffer());
    const card = await menuPicture(picture, rim);
    const image = uploadedPicturePath({ id: '0123456789abcdef01234567', rim, height, pours: false, has: ['flour', 'egg_raw'] });
    const dish = { id: 'own-dish', nameEn: 'Own Dish', nameBm: 'Hidangan Sendiri', price: 12, category: 'lunch', available: true, image };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
      if (url.pathname.startsWith('/api/menu-pictures/')) {
        return route.fulfill({ contentType: 'image/webp', body: url.pathname.endsWith('/menu.webp') ? card : picture });
      }
      if (url.pathname === '/api/menu') return route.fulfill({ json: { success: true, menuItems: [dish] } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], settings: {} } });
      return route.continue();
    });
    await page.addInitScript(({ theme, dish }) => {
      localStorage.setItem('wawasan_language', 'bm');
      localStorage.setItem('app_theme', theme);
      localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
      sessionStorage.setItem('wawasan_guest_allowed', 'true');
      sessionStorage.setItem('wawasan_session_started', 'true');
      localStorage.setItem('wawasan_order_draft_step', '3');
      localStorage.setItem('wawasan_order_draft_state', JSON.stringify({ eventType: 'lain', mealTypes: ['tengahari'], guests: 30, dishes: [dish] }));
    }, { theme, dish });
    await page.goto('/#/order');
    const trigger = page.getByRole('button', { name: /^Buka pratonton tempahan:/ });
    await trigger.click({ timeout: 30_000 });
    const sheet = page.getByRole('dialog', { name: 'Pratonton tempahan', exact: true });
    await expect(sheet.locator('.lc-dish-stage [data-dish]')).toHaveAttribute('data-dish', 'apart', { timeout: 15_000 });
    await expect(sheet.getByText(/^Mengandungi: /)).toHaveText('Mengandungi: Tepung gandum, Telur');
    await sheet.screenshot({ path: info.outputPath(`terurai-${theme}.png`) });
  });
}
