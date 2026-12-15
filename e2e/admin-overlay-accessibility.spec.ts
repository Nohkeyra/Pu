import { test, expect } from '@playwright/test';

// Mount the production components with local-only sample data and inert callbacks.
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
    import '/src/components/ui/presentation.css';
    import '/src/components/admin/admin-panel.css';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {};
    window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;

    // Use the same React default export as the fixture renderer. Vite's
    // optimized React entry exposes hooks on the default React object; its
    // namespace shape is not a stable source for named hook destructuring.
    const { useState } = React;
    const [{ AdminOrderSearch }, { AdminTablesTab }, { OrderDetailModal }, { ToastProvider }, { LanguageProvider }] =
      await Promise.all([
        import('/src/components/admin/AdminOrderSearch.tsx'),
        import('/src/components/admin/AdminTablesTab.tsx'),
        import('/src/components/admin/OrderDetailModal.tsx'),
        import('/src/components/ui/Toast.tsx'),
        import('/src/context/LanguageContext.tsx'),
      ]);
    const noop = () => {};
    const t = key => ({
      admin_filters: 'Filters', admin_search: 'Search orders', admin_search_placeholder: 'Search',
      admin_layout: 'Layout', admin_list: 'List', admin_table: 'Table',
      admin_filter_status: 'Status', admin_filter_client: 'Client',
      admin_client: 'Client', admin_all_clients: 'All clients',
      admin_date_from: 'From', admin_date_to: 'To',
      admin_filter_all: 'All', admin_filter_pending: 'Pending',
      admin_filter_approved: 'Approved', admin_filter_billed: 'Billed',
      admin_filter_completed: 'Completed', admin_filter_cancelled: 'Cancelled',
      admin_result_single: 'result', admin_results: 'results',
      admin_clear_filter: 'Clear filter', order_details: 'Order details',
      price_pax: 'Price per pax', grand_total: 'Grand total',
      close: 'Close', admin_breakfast: 'Breakfast', admin_lunch: 'Lunch',
      admin_dinner: 'Dinner', admin_hi_tea: 'Hi-tea',
    }[key] || key);
    const order = {
      id: 'local-overlay-fixture', name: 'Sample Customer', company: 'Sample Company',
      email: 'sample@example.invalid', status: 'pending', eventDate: '2026-12-20',
      date: '2026-12-20', meals: ['lunch'], menu: 'Sample menu', quantity: 20,
      guests: 20, delivery: 'pickup', preparationType: 'packed', lang: 'en',
    };
    function Fixture() {
      const [filters, setFilters] = useState({ search: '', status: 'all', client: 'all', from: '', to: '' });
      const [layout, setLayout] = useState('table');
      const [selectedIds, setSelectedIds] = useState(new Set());
      const [modalOpen, setModalOpen] = useState(false);
      const [prices, setPrices] = useState({ lunch: '9' });
      return React.createElement(LanguageProvider, null,
        React.createElement(ToastProvider, null,
        React.createElement('main', { style: { minHeight: '100vh', padding: 24, background: 'var(--ui-canvas)', color: 'var(--ui-ink)' } },
          React.createElement(AdminOrderSearch, {
            filters, onChange: patch => setFilters(current => ({ ...current, ...patch })),
            clients: ['Sample Company'], resultCount: 1, layout, onLayoutChange: setLayout,
          }),
          React.createElement(AdminTablesTab, {
            orders: [order], filteredOrders: [order], selectedIds, setSelectedIds,
            currentPage: 1, setCurrentPage: noop, language: 'en',
            openOrderDetail: () => setModalOpen(true), handlePreviewPDF: noop,
            handleDownloadPDF: noop, handleDelete: noop, fetchOrders: async () => {},
            authHeaders: () => ({}), getApiUrl: value => value, toast: noop,
          }),
          React.createElement('button', { type: 'button', onClick: () => setModalOpen(true) }, 'Open sample details'),
          React.createElement(OrderDetailModal, {
            isOpen: modalOpen, onClose: () => setModalOpen(false), selectedOrder: order,
            t, language: 'en', prices, setPrices, getStatusBadge: () => 'Pending',
            isApproving: false, handleCancelOrderAdmin: noop, handleRejectCancellation: noop,
            handleApprove: noop, handleRejectOrder: noop, openSendDialog: noop,
          })
        )
      ));
    }
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Fixture));
  </script>`;

async function openFixture(page, theme: 'light' | 'dark', width: number) {
  const browserErrors: string[] = [];
  page.on('pageerror', error => browserErrors.push(`pageerror: ${error.stack || error.message}`));
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`);
  });
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (url.pathname === '/__admin-overlay-qa') {
      return route.fulfill({ contentType: 'text/html', body: fixture });
    }
    return route.continue();
  });
  await page.goto('/__admin-overlay-qa');
  await page.evaluate(selected => {
    document.documentElement.classList.toggle('dark', selected === 'dark');
    document.documentElement.classList.toggle('light', selected === 'light');
  }, theme);
  const filterButton = page.getByRole('button', { name: 'Filters' });
  try {
    await expect(filterButton).toBeVisible({ timeout: 5_000 });
  } catch (error) {
    const diagnostics = await page.locator('#root').innerText().catch(() => '<root unavailable>');
    throw new Error([
      `Admin fixture did not render the Filters button (${theme}, ${width}px).`,
      `Root text: ${diagnostics || '<empty>'}`,
      `Browser errors:\n${browserErrors.join('\n') || '<none captured>'}`,
      `HTML: ${(await page.locator('#root').innerHTML().catch(() => '<unavailable>')).slice(0, 4_000)}`,
      `Original assertion: ${String(error)}`,
    ].join('\n\n'));
  }
}

for (const theme of ['light', 'dark'] as const) {
  for (const width of [390, 1024, 1280]) {
    test(`${theme}: admin filters, column picker and order dialog at ${width}px`, async ({ page }) => {
      await openFixture(page, theme, width);

      const filterTrigger = page.getByRole('button', { name: 'Filters' });
      await filterTrigger.click();
      const filterPanel = page.locator('#admin-filter-dropdown-panel');
      await expect(filterPanel).toBeVisible();
      await expect(filterPanel.getByLabel('Status')).toBeVisible();
      const filterStyle = await filterPanel.evaluate(el => {
        const s = getComputedStyle(el);
        const label = el.querySelector('label');
        const ls = label ? getComputedStyle(label) : null;
        const surface = getComputedStyle(el.parentElement!);
        const select = el.querySelector('select');
        const selectStyle = select ? getComputedStyle(select) : null;
        const rgb = (value: string) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        const luminance = (value: number[]) => value.map(v => v / 255)
          .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
          .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        const contrast = (fg: string, bg: string) => {
          const a = luminance(rgb(fg)), b = luminance(rgb(bg));
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        };
        return {
          color: s.color, background: s.backgroundColor, labelColor: ls?.color,
          labelRatio: ls ? contrast(ls.color, surface.backgroundColor) : 0,
          selectRatio: selectStyle ? contrast(selectStyle.color, selectStyle.backgroundColor) : 0,
        };
      });
      expect(filterStyle.color).not.toBe(filterStyle.background);
      expect(filterStyle.labelColor).toBeTruthy();
      expect(filterStyle.labelRatio, 'filter label contrast').toBeGreaterThanOrEqual(4.5);
      expect(filterStyle.selectRatio, 'filter select contrast').toBeGreaterThanOrEqual(4.5);
      await page.keyboard.press('Escape');
      await expect(filterPanel).toBeHidden();
      await expect(filterTrigger).toBeFocused();
      await filterTrigger.click();
      await page.mouse.click(width - 8, 8);
      await expect(filterPanel).toBeHidden();

      const columnTrigger = page.getByRole('button', { name: 'Columns' });
      await columnTrigger.click();
      const columnPanel = page.getByRole('group', { name: 'Customize Columns' });
      await expect(columnPanel).toBeVisible();
      const panelStyles = await columnPanel.evaluate(el => {
        const s = getComputedStyle(el);
        const text = el.querySelector('span');
        const ts = text ? getComputedStyle(text) : null;
        const input = el.querySelector('input[type="checkbox"]');
        const is = input ? getComputedStyle(input) : null;
        const rgb = (value: string) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        const luminance = (value: number[]) => value.map(v => v / 255)
          .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
          .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
        const ratio = ts ? (() => {
          const a = luminance(rgb(ts.color)), b = luminance(rgb(s.backgroundColor));
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        })() : 0;
        return {
          background: s.backgroundColor, border: s.borderTopColor,
          text: ts?.color, inputAccent: is?.accentColor, textRatio: ratio,
          width: el.getBoundingClientRect().width,
        };
      });
      expect(panelStyles.background).not.toBe('rgba(0, 0, 0, 0)');
      expect(panelStyles.text).toBeTruthy();
      expect(panelStyles.textRatio, 'column picker text contrast').toBeGreaterThanOrEqual(4.5);
      expect(panelStyles.width).toBeLessThanOrEqual(width - 40);
      await page.keyboard.press('Escape');
      await expect(columnPanel).toHaveCount(0);
      await expect(columnTrigger).toBeFocused();
      await columnTrigger.click();
      await page.mouse.click(width - 8, 8);
      await expect(columnPanel).toHaveCount(0);

      await page.getByRole('button', { name: 'Open sample details' }).click();
      const dialog = page.getByRole('dialog', { name: 'Order details' });
      await expect(dialog).toBeVisible();
      const backdrop = page.locator('#order-detail-dialog-overlay > div').first();
      const backdropStyle = await backdrop.evaluate(el => {
        const s = getComputedStyle(el);
        const raw = s.backgroundColor.match(/[\\d.]+/g)?.map(Number) || [];
        const pageBg = getComputedStyle(document.querySelector('main')!).backgroundColor.match(/[\\d.]+/g)?.map(Number) || [];
        const alpha = raw[3] ?? 1;
        const composite = [0, 1, 2].map(i => Math.round((raw[i] ?? 0) * alpha + (pageBg[i] ?? 0) * (1 - alpha)));
        return { color: s.backgroundColor, alpha, composite, blur: s.backdropFilter };
      });
      expect(backdropStyle.alpha).toBeGreaterThan(0.5);
      expect(backdropStyle.alpha).toBeLessThanOrEqual(0.71);
      expect(backdropStyle.blur).not.toBe('none');
      expect(backdropStyle.composite).toHaveLength(3);
      const dialogSurface = dialog.locator('#order-detail-dialog-container');
      const dialogStyle = await dialogSurface.evaluate(el => {
        const s = getComputedStyle(el);
        const title = el.querySelector('h2');
        const header = el.querySelector('#order-detail-header');
        const titleStyle = title ? getComputedStyle(title) : null;
        const headerStyle = header ? getComputedStyle(header) : null;
        return {
          color: s.color, background: s.backgroundColor,
          titleColor: titleStyle?.color,
          titleBackground: headerStyle?.backgroundColor,
          bounds: el.getBoundingClientRect().toJSON(),
        };
      });
      expect(dialogStyle.color).not.toBe(dialogStyle.background);
      expect(dialogStyle.titleColor).toBeTruthy();
      const titleContrast = await dialogSurface.evaluate(el => {
        const title = el.querySelector('h2')!;
        const header = el.querySelector('#order-detail-header')!;
        const lum = (v: number[]) => v.map(x => x / 255)
          .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
          .reduce((sum, x, i) => sum + x * [.2126, .7152, .0722][i], 0);
        const rgba = (value: string) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          const pixel = [...ctx.getImageData(0, 0, 1, 1).data];
          return { rgb: pixel.slice(0, 3), alpha: pixel[3] / 255 };
        };
        const foreground = rgba(getComputedStyle(title).color).rgb;
        const headerColor = rgba(getComputedStyle(header).backgroundColor);
        const surfaceColor = rgba(getComputedStyle(el).backgroundColor);
        const background = [0, 1, 2].map(i => Math.round(
          headerColor.rgb[i] * headerColor.alpha + surfaceColor.rgb[i] * (1 - headerColor.alpha)
        ));
        const a = lum(foreground);
        const b = lum(background);
        return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      });
      expect(titleContrast, 'order dialog title contrast').toBeGreaterThanOrEqual(4.5);
      expect(dialogStyle.bounds.width).toBeLessThanOrEqual(width);
      expect(dialogStyle.bounds.height).toBeLessThanOrEqual(900);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Open sample details' })).toBeFocused();
    });
  }
}
