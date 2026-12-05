import { test, expect, type Locator } from '@playwright/test';
// Next/Back play the mascot step transition (~1.2s by design, longer on a loaded CPU),
// so the checks that follow a step change get more than the default 5s.
const STEP_CHANGE = { timeout: 15_000 };
for (const theme of ['light', 'dark']) {
  test(`${theme}: custom menu stays editable without the duplicate estimate card`, async ({page}, info)=>{
    await page.setViewportSize({width:390,height:844});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(!['localhost','127.0.0.1'].includes(url.hostname))return route.abort();
      if(url.pathname.startsWith('/api/'))return route.fulfill({json:{success:true,orders:[],sessions:{},items:[],menuItems:[],settings:{}}});
      return route.continue();
    });
    await page.addInitScript(theme=>{
      localStorage.setItem('app_theme',theme);localStorage.setItem('CapacitorStorage.app_theme',theme);
      localStorage.setItem('wawasan_language','en');localStorage.setItem('wawasan_order_tip_dismissed_v1','1');
      localStorage.setItem('wawasan_ghost_demo_seen_v1','1');localStorage.setItem('wawasan_privacy_acknowledged','true');
      sessionStorage.setItem('wawasan_session_started','true');sessionStorage.setItem('wawasan_guest_allowed','true');
    },theme);
    // A scroll that docks the progress bar shrinks it a frame later and moves the page;
    // on a busy CPU that landed between pointerdown and click. Scroll first and wait until
    // the dock state matches the scroll position, as a user would. On tall phones the step
    // button is pinned above the navigation, so it may need no scroll and no dock at all.
    const tapStepButton = async (button: Locator) => {
      await button.scrollIntoViewIfNeeded();
      await expect.poll(() => page.evaluate(() => {
        const nav = document.querySelector('.customer-order-progress');
        const anchor = document.querySelector('.customer-order-preview-anchor');
        if (!nav || !anchor) return true;
        const headerBottom = document.querySelector('.customer-page-header')?.getBoundingClientRect().bottom ?? 0;
        const shouldDock = anchor.getBoundingClientRect().bottom <= headerBottom + 6;
        return nav.getAttribute('data-preview-docked') === String(shouldDock);
      })).toBe(true);
      await button.click();
    };
    await page.goto('/#/order');
    await expect(page.locator('[aria-label="Restoran Wawasan opening screen"]')).toBeHidden({timeout:15000});
    await page.locator('[data-tour="step1-event-type"] button').last().click();
    await page.locator('[data-tour="step1-meal-tengahari"]').click();
    await tapStepButton(page.locator('[data-tour="step1-next"]'));
    const custom=page.getByPlaceholder('e.g. Nasi Minyak dengan Ayam Masak Merah...');
    await expect(custom).toBeVisible(STEP_CHANGE);
    await custom.fill('Custom menu example');
    await expect(page.getByText('Price Estimation:',{exact:true})).toHaveCount(0);
    await expect(page.getByText('Dishes Selected:',{exact:true})).toHaveCount(0);
    await expect(page.locator('.customer-order-summary')).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({path:info.outputPath('custom-menu.png'),fullPage:true});
    await tapStepButton(page.locator('[data-tour="step2-next"]'));
    await expect(page.locator('#event-date')).toBeVisible(STEP_CHANGE);
    await tapStepButton(page.getByRole('button',{name:'Back',exact:true}));
    await expect(custom).toHaveValue('Custom menu example', STEP_CHANGE);
  });
}
