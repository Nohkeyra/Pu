import { test, expect, type Page } from '@playwright/test';

// The actual RiderRouteMap with local test doubles for tiles and routes; no live
// GPS, address lookup or map service is contacted.
const fixture = `
<meta name="viewport" content="width=device-width, initial-scale=1" />
<div id="root"></div><script type="module">
import React from '/node_modules/.vite/deps/react.js';
import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
import RefreshRuntime from '/@react-refresh';
import '/src/index.css';
import '/src/styles/wawasan-four-colour-theme.css';
import '/src/components/delivery/rider-tracking.css';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {};
window.$RefreshSig$ = () => type => type;
window.__vite_plugin_react_preamble_installed__ = true;
document.documentElement.classList.add(new URLSearchParams(location.search).get('theme') || 'dark');
const { RiderRouteMap } = await import('/src/components/delivery/RiderRouteMap.tsx');
ReactDOM.createRoot(document.getElementById('root')).render(React.createElement('div', { style: { height: '600px' } },
  React.createElement(RiderRouteMap, {
    address: '2.9305,101.6788', rider: { lat: 2.9301, lng: 101.6781, heading: 90 },
    live: true, bm: true, onDestination: () => {},
  })));
</script>`;

/** The colour of the ground, read from the drawn map itself. */
const ground = async (page: Page) => {
  const shot = await page.screenshot({ clip: { x: 40, y: 150, width: 1, height: 1 } });
  return page.evaluate(async data => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1; canvas.height = 1;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, shot.toString('base64'));
};

test.describe('rider map follows the theme', () => {
  test.use({ viewport: { width: 393, height: 851 } });

  test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/locations/route') return route.fulfill({ json: { provider: 'openrouteservice', routes: [{ geometry: { coordinates: [[101.6781, 2.9301], [101.6788, 2.9305]] }, duration: 60, distance: 90 }] } });
      if (url.hostname === 'tiles.openfreemap.org') return route.fulfill(url.pathname.endsWith('.pbf')
        ? { body: '' }
        : { json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], maxzoom: 14 } });
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
      if (url.pathname === '/__rider-map-theme') return route.fulfill({ contentType: 'text/html', body: fixture });
      return route.continue();
    });
  });

  test('draws the ground in the theme colour, and follows a change of theme at once', async ({ page }) => {
    await page.goto('/__rider-map-theme?theme=dark');
    await expect(page.locator('.rider-pin--live')).toHaveCount(1);
    await expect(page.locator('.rider-map-credit')).toContainText('openrouteservice');
    await expect.poll(() => ground(page)).toEqual([33, 26, 25]);
    await page.evaluate(() => { document.documentElement.classList.replace('dark', 'light'); });
    await expect.poll(() => ground(page)).toEqual([246, 239, 227]);
  });

  test('says the map is missing only when nothing of it arrives', async ({ page }) => {
    const notice = page.getByText('Peta tidak dapat dimuatkan');
    let tiles = 0;
    await page.route(/openfreemap\.org\/t\//, route => {
      tiles++;
      // The first tile arrives, every other one is lost on a weak line.
      return tiles === 1 ? route.fulfill({ body: '' }) : new Promise(resolve => setTimeout(resolve, 300)).then(() => route.abort());
    });
    await page.goto('/__rider-map-theme?theme=light');
    await expect.poll(() => tiles).toBeGreaterThan(1);
    await page.waitForTimeout(900);
    await expect(notice).toHaveCount(0);

    await page.unroute(/openfreemap\.org\/t\//);
    await page.route(/openfreemap\.org\/t\//, route => route.abort());
    await page.reload();
    await expect(notice).toBeVisible();
  });
});
