import { RESTORAN_COORDS } from '../src/lib/riderTracking';
import { expect, test, type Page, type Route } from '@playwright/test';

const pickerFixture = `<!doctype html><meta charset="utf-8">
<div id="root"></div><script type="module">
import React from '/node_modules/.vite/deps/react.js';
import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
import '/src/index.css';
import LocationAutocompletePicker from '/src/components/order/LocationAutocompletePicker.tsx';
function Fixture() {
  const [venue, setVenue] = React.useState({ address: '' });
  return React.createElement(React.Fragment, null,
    React.createElement(LocationAutocompletePicker, {
      value: venue.address, coordinates: venue.coordinates,
      onChange: (address, coordinates) => setVenue({ address, coordinates }),
      onDetectLocation: async () => ({ lat: 2.9, lng: 101.7 }),
      isDetectingLocation: false, tText: en => en,
    }),
    React.createElement('output', { id: 'saved-venue' }, JSON.stringify(venue)));
}
ReactDOM.createRoot(document.querySelector('#root')).render(React.createElement(Fixture));
</script>`;

async function openPicker(page: Page, search: (route: Route) => unknown, reverse: (route: Route) => unknown) {
  // Exercise the same URL resolution used by the APK without contacting a live service.
  await page.addInitScript(() => { Object.assign(window, { androidBridge: {}, Capacitor: {} }); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/locations/search') { void search(route); return; }
    if (url.pathname === '/api/locations/reverse') { void reverse(route); return; }
    // The map library draws an empty ground without its tiles.
    if (url.hostname === 'tiles.openfreemap.org') return route.fulfill(url.pathname.endsWith('.pbf')
      ? { body: '' }
      : { json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], maxzoom: 14 } });
    if (url.hostname !== 'localhost') return route.abort();
    if (url.pathname === '/__venue-picker') return route.fulfill({ contentType: 'text/html', body: pickerFixture });
    return route.continue();
  });
  await page.goto('/__venue-picker');
}

test('Android searches through the configured API on demand and clears a pin after editing its address', async ({ page }) => {
  let searchCount = 0;
  const searchRequests: URL[] = [];
  await openPicker(page, route => {
    searchCount++;
    searchRequests.push(new URL(route.request().url()));
    return route.fulfill({ json: { suggestions: [{
      id: 'hall-a', title: 'Hall A', displayName: 'Hall A', subtitle: '', lat: 2.9, lng: 101.7,
    }] } });
  }, route => route.abort());

  const address = page.locator('#contact-location');
  await address.fill('Hall A');
  // The previous autocomplete debounce was 320 ms.
  await page.waitForTimeout(450);
  expect(searchCount).toBe(0);
  await page.getByRole('button', { name: 'Search address' }).click();
  await page.getByRole('option', { name: 'Hall A' }).click();
  expect(searchRequests).toHaveLength(1);
  expect(searchRequests[0].protocol).toBe('https:');
  expect(searchRequests[0].hostname).not.toBe('localhost');
  await expect(page.locator('#saved-venue')).toHaveText(JSON.stringify({
    address: 'Hall A', coordinates: { lat: 2.9, lng: 101.7 },
  }));

  await address.fill('Different Hall B');
  await expect(page.locator('#saved-venue')).toHaveText(JSON.stringify({ address: 'Different Hall B' }));
});

test('a response for an earlier address or pin cannot overwrite a later selection', async ({ page }) => {
  const searches: Route[] = [];
  const lookups: Route[] = [];
  await openPicker(page, route => searches.push(route), route => lookups.push(route));
  const address = page.locator('#contact-location');

  await address.fill('Old query');
  await page.getByRole('button', { name: 'Search address' }).click();
  await expect.poll(() => searches.length).toBe(1);
  await address.fill('X');
  await searches[0].fulfill({ json: { suggestions: [{
    id: 'old', title: 'Stale suggestion', displayName: 'Stale suggestion', subtitle: '', lat: 2.9, lng: 101.7,
  }] } }).catch(() => undefined);
  await expect(page.getByRole('listbox')).toHaveCount(0);

  // A move of the map asks for the address under the pin; a later move wins.
  await page.getByRole('button', { name: 'Choose on the map' }).click();
  const picker = page.getByRole('dialog');
  const map = picker.locator('.wawasan-picker-map canvas');
  await expect(map).toBeVisible();
  // The picker covers the whole screen: no strip kept free for a scrollbar beside it.
  await expect(picker).toHaveCSS('scrollbar-gutter', 'auto');
  // The map credit is in the app's colours in the dark theme too, not light words on a white strip.
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  const credit = picker.locator('.maplibregl-ctrl-attrib');
  const ink = await picker.evaluate(element => {
    const probe = element.appendChild(document.createElement('span'));
    probe.style.color = 'var(--ui-ink)';
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await expect(credit).toHaveCSS('color', ink);
  await expect(credit).not.toHaveCSS('background-color', 'rgba(255, 255, 255, 0.5)');
  const drag = async (dx: number) => {
    const box = (await map.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + 40, { steps: 8 });
    await page.mouse.up();
  };
  await drag(90);
  await expect.poll(() => lookups.length).toBe(1);
  await drag(-160);
  await expect.poll(() => lookups.length).toBe(2);
  await lookups[1].fulfill({ json: { displayName: 'New pin, Presint 2' } });
  await expect(picker).toContainText('New pin');
  await lookups[0].fulfill({ json: { displayName: 'Old pin' } }).catch(() => undefined);
  await expect(picker).not.toContainText('Old pin');
  await picker.getByRole('button', { name: 'Deliver here' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(address).toHaveValue('New pin, Presint 2');
  const latest = new URL(lookups[1].request().url());
  await expect(page.locator('#saved-venue')).toHaveText(JSON.stringify({
    address: 'New pin, Presint 2',
    coordinates: { lat: Number(latest.searchParams.get('lat')), lng: Number(latest.searchParams.get('lon')) },
  }));
});

test('a mouse wheel zooms the picker and leaves the pin on its place', async ({ page }) => {
  const lookups: URL[] = [];
  const zooms: number[] = [];
  page.on('request', request => {
    const tile = /\/t\/(\d+)\/\d+\/\d+\.pbf$/.exec(request.url());
    if (tile) zooms.push(Number(tile[1]));
  });
  await openPicker(page, route => route.abort(), route => {
    lookups.push(new URL(route.request().url()));
    return route.fulfill({ json: { displayName: 'Under the pin' } });
  });
  await page.getByRole('button', { name: 'Choose on the map' }).click();
  const picker = page.getByRole('dialog');
  const map = picker.locator('.wawasan-picker-map canvas');
  await expect(map).toBeVisible();
  await expect.poll(() => zooms.length).toBeGreaterThan(0);
  expect(Math.min(...zooms)).toBe(14);

  // Away from the middle: the map zooms around the pin, not around the pointer.
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + box.width / 4, box.y + box.height * 0.7);
  for (let turn = 0; turn < 12; turn++) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(60);
  }
  await expect.poll(() => Math.min(...zooms)).toBeLessThan(14);
  await expect(picker).toContainText('Under the pin');
  const { lat, lng } = RESTORAN_COORDS;
  expect(Number(lookups.at(-1)!.searchParams.get('lat'))).toBeCloseTo(lat, 3);
  expect(Number(lookups.at(-1)!.searchParams.get('lon'))).toBeCloseTo(lng, 3);
});
