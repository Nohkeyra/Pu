import { test, expect, type Page } from '@playwright/test';

// Step 3's organization field: the list still scrolls, and typing narrows it.
const STEP_CHANGE = { timeout: 15_000 };

async function openDetails(page: Page, theme: string) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], menuItems: [], settings: {} } });
    return route.continue();
  });
  await page.addInitScript(value => {
    localStorage.setItem('app_theme', value); localStorage.setItem('wawasan_language', 'en');
    localStorage.setItem('wawasan_order_tip_dismissed_v1', '1'); localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true'); sessionStorage.setItem('wawasan_guest_allowed', 'true');
  }, theme);
  await page.goto('/#/order');
  await expect(page.locator('[aria-label="Restoran Wawasan opening screen"]')).toBeHidden({ timeout: 15_000 });
  await page.locator('[data-tour="step1-event-type"] button').first().click();
  await page.locator('[data-tour="step1-meal-tengahari"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  await page.locator('[data-tour="step2-next"]').click(STEP_CHANGE);
  await expect(page.locator('#order-company-select')).toBeVisible(STEP_CHANGE);
}

for (const theme of ['dark', 'light']) {
  test(`${theme}: typing narrows the organization list and choosing fills the billing address`, async ({ page }, info) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await openDetails(page, theme);
    const field = page.locator('#order-company-select');
    await field.click();
    const search = page.getByRole('combobox', { name: 'Search organizations' });
    await expect(search).toBeFocused();
    const options = page.getByRole('listbox', { name: 'Organizations' }).getByRole('option');
    const all = await options.count();
    expect(all).toBeGreaterThan(140);

    // The full list still scrolls without typing.
    const list = page.getByRole('listbox', { name: 'Organizations' });
    expect(await list.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);

    await search.fill('suasana');
    await expect(options).toHaveCount(2); // one panel and the "Other" entry
    await page.screenshot({ path: info.outputPath(`organization-search-${theme}.png`) });
    await options.first().click();
    await expect(field).toHaveText(/Putrajaya Holdings Sdn Bhd/);
    await expect(field).toBeFocused();
    await expect(page.getByPlaceholder('Address printed on the invoice')).toHaveValue(/Suasana PjH/);
  });
}

test('PETRONAS entities are found by company code and chosen with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await openDetails(page, 'dark');
  const field = page.locator('#order-company-select');
  await field.click();
  const search = page.getByRole('combobox', { name: 'Search organizations' });
  // Arrow keys scroll only the list: the page, and the option under a finger, stay put.
  const pageY = await page.evaluate(() => scrollY);
  for (let step = 0; step < 12; step++) await search.press('ArrowDown');
  const list = page.getByRole('listbox', { name: 'Organizations' });
  expect(await list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(pageY);
  const activeInView = await list.evaluate(element => {
    const option = element.querySelector('[data-active]')!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return option.top >= box.top - 1 && option.bottom <= box.bottom + 1;
  });
  expect(activeInView).toBe(true);

  await search.fill('0002');
  const first = page.getByRole('option').first();
  await expect(first).toContainText('0002');
  await expect(search).toHaveAttribute('aria-activedescendant', (await first.getAttribute('id'))!);
  await search.press('Enter');
  await expect(field).toContainText('0002');
  await expect(page.getByRole('listbox')).toHaveCount(0);

  // Escape closes without changing the choice; no match still offers "Other".
  await field.click();
  await search.fill('no such organization');
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByText('No organization matches. Choose “Other” to type it.')).toBeVisible();
  await search.press('Escape');
  await expect(field).toContainText('0002');
  await field.click();
  await search.fill('zzz');
  await search.press('Enter');
  await expect(page.locator('#custom-company-input')).toBeVisible();
});
