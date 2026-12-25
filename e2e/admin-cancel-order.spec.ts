import { test, expect, type Page } from '@playwright/test';

// Mounts the production dialog with a local sample order and callbacks that only take notes.
// No authenticated account, live order, mutation or outbound service is involved.
const fixture = `
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <div id="root"></div>
  <script type="module">
    import React from '/node_modules/.vite/deps/react.js';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    import RefreshRuntime from '/@react-refresh';
    import '/src/index.css';
    import '/src/styles/wawasan-four-colour-theme.css';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {};
    window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;
    const [{ CancelOrderDialog }, { LanguageProvider }] = await Promise.all([
      import('/src/components/admin/CancelOrderDialog.tsx'),
      import('/src/context/LanguageContext.tsx'),
    ]);
    window.answers = [];
    const note = answer => window.answers.push(answer);
    const order = { id: 'local-cancel-fixture', to: 'Syarikat Contoh', status: 'cancel_requested' };
    ReactDOM.createRoot(document.getElementById('root')).render(
      React.createElement(LanguageProvider, null, React.createElement(CancelOrderDialog, {
        order, busy: false, onClose: () => note('closed'),
        onCancelOrder: charge => note(charge === undefined ? 'cancelled' : 'cancelled ' + charge),
        onKeepOrder: () => note('kept'),
      })),
    );
  </script>
`;

const answers = (page: Page) => page.evaluate(() => (window as unknown as { answers: string[] }).answers);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('wawasan_language', 'bm'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (url.pathname === '/__admin-cancel-qa') return route.fulfill({ contentType: 'text/html', body: fixture });
    return route.continue();
  });
  await page.goto('/__admin-cancel-qa');
  await expect(page.getByRole('button', { name: 'Batal tanpa caj' })).toBeVisible();
});

test('a cancellation without a charge is asked once more', async ({ page }) => {
  await page.getByRole('button', { name: 'Batal tanpa caj' }).click();
  await expect(page.getByRole('heading', { name: 'Batalkan tempahan Syarikat Contoh?' })).toBeVisible();
  // The way back has the focus, so an Enter too many cancels nothing.
  await expect(page.getByRole('button', { name: 'Kembali' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Batal tanpa caj' })).toBeVisible();
  expect(await answers(page)).toEqual([]);

  await page.getByRole('button', { name: 'Batal tanpa caj' }).click();
  await page.getByRole('button', { name: 'Ya, batalkan' }).click();
  expect(await answers(page)).toEqual(['cancelled']);
});

test('the question names the charge, and going back keeps it', async ({ page }) => {
  await page.getByRole('button', { name: 'Batal dengan caj' }).click();
  await page.getByLabel('Caj bahan atau makanan (RM)').fill('250');
  await page.getByRole('button', { name: 'Batal dengan caj, RM 250.00' }).click();
  await expect(page.getByRole('heading', { name: 'Batalkan tempahan Syarikat Contoh, caj RM 250.00?' })).toBeVisible();
  expect(await answers(page)).toEqual([]);

  await page.getByRole('button', { name: 'Kembali' }).click();
  await expect(page.getByLabel('Caj bahan atau makanan (RM)')).toHaveValue('250');
  await page.getByRole('button', { name: 'Batal dengan caj, RM 250.00' }).click();
  await page.getByRole('button', { name: 'Ya, batalkan' }).click();
  expect(await answers(page)).toEqual(['cancelled 250']);
});

test('keeping the order asks nothing more', async ({ page }) => {
  await page.getByRole('button', { name: 'Teruskan tempahan' }).click();
  expect(await answers(page)).toEqual(['kept']);
});
