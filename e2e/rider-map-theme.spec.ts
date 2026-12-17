import { test, expect } from '@playwright/test';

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
    address: '2.9305,101.6788', rider: { lat: 2.9301, lng: 101.6781 },
    live: true, bm: true, onDestination: () => {},
  })));
</script>`;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVYQAAAAASUVORK5CYII=', 'base64');

test.describe('rider map follows the theme', () => {
  test.use({ viewport: { width: 393, height: 851 } });

  test.beforeEach(async ({ page }) => {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'tile.openstreetmap.org') return route.fulfill({ contentType: 'image/png', body: PIXEL });
      if (url.hostname === 'router.project-osrm.org') return route.fulfill({ json: { routes: [{ geometry: { coordinates: [[101.6781, 2.9301], [101.6788, 2.9305]] } }] } });
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
      if (url.pathname === '/__rider-map-theme') return route.fulfill({ contentType: 'text/html', body: fixture });
      return route.continue();
    });
  });

  test('dark theme tone-maps the tiles dark orange from the map tokens and draws a gold route', async ({ page }) => {
    await page.goto('/__rider-map-theme?theme=dark');
    const map = page.locator('.rider-map-wrap');
    await expect(map).toHaveClass(/rider-map--dark-tone/);
    await expect(page.locator('.rider-map .leaflet-tile').first()).toHaveCSS('filter', /rider-map-dark-tone/);
    // The table is built from the tokens: the darkest tile ink becomes --ui-map-label (cream #FFF8EC).
    const red = await page.locator('#rider-map-dark-tone feFuncR').getAttribute('tableValues');
    expect(red?.split(' ')).toHaveLength(41);
    expect(red?.split(' ')[0]).toBe('1.000');
    await expect(page.locator('.rider-map')).toHaveCSS('background-color', 'rgb(33, 26, 25)');
    await expect(page.locator('.rider-route-line')).toHaveCSS('stroke', 'rgb(255, 176, 46)');
    await expect(page.locator('.rider-map')).toHaveClass(/leaflet-container/);
  });

  test('light theme keeps the standard tiles, and switching theme follows at once', async ({ page }) => {
    await page.goto('/__rider-map-theme?theme=light');
    const map = page.locator('.rider-map-wrap');
    await expect(page.locator('.rider-route-line')).toHaveCount(1);
    await expect(map).not.toHaveClass(/rider-map--dark-tone/);
    await expect(page.locator('#rider-map-dark-tone')).toHaveCount(0);
    await expect(page.locator('.rider-map .leaflet-tile').first()).toHaveCSS('filter', 'none');

    await page.evaluate(() => { document.documentElement.classList.replace('light', 'dark'); });
    await expect(map).toHaveClass(/rider-map--dark-tone/);
    await page.evaluate(() => { document.documentElement.classList.replace('dark', 'light'); });
    await expect(map).not.toHaveClass(/rider-map--dark-tone/);
    // A theme change must not strip Leaflet's own classes from the map (tiles collapse to 0 px).
    await expect(page.locator('.rider-map')).toHaveClass(/leaflet-container/);
    expect(await page.locator('.rider-map .leaflet-tile').first().evaluate(tile => tile.getBoundingClientRect().width)).toBeGreaterThan(0);
    await expect(page.locator('.rider-map .leaflet-tile').first()).toHaveCSS('filter', 'none');
  });
});
