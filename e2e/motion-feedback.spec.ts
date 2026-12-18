import { test, expect } from '@playwright/test';

// Real order feedback components with a local sample order. A button changes
// the stored values the way a Firestore update would, while the card is open.
// Browser behaviour only; no authenticated session or Android performance claim.
const fixture = `
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <div id="root"></div><script type="module">
  import React from '/node_modules/.vite/deps/react.js';
  import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
  import RefreshRuntime from '/@react-refresh';
  import '/src/index.css';
  RefreshRuntime.injectIntoGlobalHook(window);
  window.$RefreshReg$ = () => {};
  window.$RefreshSig$ = () => type => type;
  window.__vite_plugin_react_preamble_installed__ = true;
  const [{ OrderStatusTracker }, { PaidStamp }, { InvoiceNumberReveal }, { useInvoiceJustIssued }, { OrderListSkeleton }] = await Promise.all([
    import('/src/components/order/OrderStatusTracker.tsx'),
    import('/src/components/order/PaidStamp.tsx'),
    import('/src/components/order/InvoiceNumberReveal.tsx'),
    import('/src/hooks/ui/useInvoiceJustIssued.ts'),
    import('/src/components/ui/Skeleton.tsx'),
  ]);
  const h = React.createElement;
  function Invoice({ invoiceNo }) {
    const revealed = useInvoiceJustIssued(invoiceNo);
    return h('section', { className: 'invoice-issued', 'data-revealed': revealed || undefined },
      invoiceNo ? h(InvoiceNumberReveal, { invoiceNo, revealed }) : null);
  }
  function Fixture() {
    const [order, setOrder] = React.useState({ id: 'local-sample', status: 'approved', paymentStatus: 'unpaid' });
    window.__bill = () => setOrder(o => ({ ...o, status: 'billed', invoiceBatchNo: 'SAMPLE-01' }));
    window.__pay = () => setOrder(o => ({ ...o, paymentStatus: 'paid' }));
    return h('main', { style: { padding: 24, maxWidth: 420 } },
      h(OrderStatusTracker, { order, language: 'en' }),
      h(Invoice, { invoiceNo: order.invoiceBatchNo || '' }),
      h(PaidStamp, { paid: order.paymentStatus === 'paid', language: 'en' }),
      h(OrderListSkeleton, { label: 'Loading orders', count: 2 }));
  }
  ReactDOM.createRoot(document.getElementById('root')).render(h(React.StrictMode, null, h(Fixture)));
  </script>`;

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`order feedback motion plays only on a real change: ${reducedMotion}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({ reducedMotion });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
      if (url.pathname === '/__motion-feedback') return route.fulfill({ contentType: 'text/html', body: fixture });
      return route.continue();
    });
    await page.goto('/__motion-feedback');
    const tracker = page.getByRole('group', { name: 'Order progress' });
    await expect(tracker).toBeVisible();
    // First render is at rest: nothing is marked as newly reached or stamped.
    await expect(page.locator('[data-reached], [data-stamped], [data-revealed]')).toHaveCount(0);
    await expect(page.getByRole('status', { name: 'Loading orders' })).toHaveCount(1);

    await page.evaluate(() => (window as unknown as { __bill: () => void }).__bill());
    const invoiced = tracker.locator('li[data-reached]');
    await expect(invoiced).toHaveCount(1);
    await expect(page.locator('.invoice-number-reveal')).toHaveAttribute('aria-label', 'SAMPLE-01');
    await page.evaluate(() => (window as unknown as { __pay: () => void }).__pay());
    const stamp = page.locator('.paid-stamp');
    await expect(stamp).toHaveAttribute('data-stamped', '');
    await expect(stamp).toHaveAttribute('aria-label', 'Paid');

    // One-off feedback animations still playing. A finished animation with fill
    // stays in getAnimations(), so count only those still running. The active
    // step's soft ring is the one deliberate loop and is checked on its own.
    const running = () => page.evaluate(() => document.getAnimations()
      .filter(a => a instanceof CSSAnimation && /^(order-progress|invoice-|paid-stamp)/.test(a.animationName))
      .filter(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length);
    const loops = () => page.evaluate(() => document.getAnimations()
      .filter(a => a instanceof CSSAnimation && a.effect?.getTiming().iterations === Infinity && /^(order-progress|invoice-|paid-stamp)/.test(a.animationName))
      .map(a => a.animationName));
    if (reducedMotion === 'reduce') {
      expect(await running()).toBe(0);
      await expect(stamp).toHaveCSS('opacity', '1');
    } else {
      // UI feedback stays short: every one-off animation has finished within half a second.
      await expect.poll(running, { timeout: 1000 }).toBe(0);
    }
    expect(await loops()).toEqual(reducedMotion === 'reduce' ? [] : ['order-progress-pulse']);
    await expect(invoiced.locator('.order-progress-check')).toHaveCSS('stroke-dashoffset', '0px');
    await expect(page.locator('.invoice-number-reveal > span').last()).toHaveCSS('opacity', '1');
    expect(errors).toEqual([]);
  });
}
