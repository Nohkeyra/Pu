import { test, expect, type Page } from '@playwright/test';
import { installAndroidShell } from './support/androidShell';

// Isolated API responses: no real account, order, location or outbound action.
async function openScreen(page: Page, path: string, theme: string, native: boolean) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, orders: [], sessions: {}, items: [], menuItems: [], settings: {} } });
    return route.continue();
  });
  if (native) await installAndroidShell(page);
  await page.addInitScript(({ theme, native }) => {
    localStorage.setItem('app_theme', theme);
    localStorage.setItem('CapacitorStorage.app_theme', theme);
    if (!localStorage.getItem('wawasan_language')) localStorage.setItem('wawasan_language', 'bm');
    if (!sessionStorage.getItem('wawasan_visual_test_bootstrapped')) {
      localStorage.setItem('wawasan_order_tip_dismissed_v1', '1');
      sessionStorage.setItem('wawasan_visual_test_bootstrapped', 'true');
    }
    localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    sessionStorage.setItem('wawasan_session_started', 'true');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    document.addEventListener('DOMContentLoaded', () => {
      if (native) {
        // Exercise the production presentation marker, not the native bridge.
        document.documentElement.classList.add('wawasan-native');
        document.documentElement.style.setProperty('--sat', '24px');
        document.documentElement.style.setProperty('--sab', '24px');
      }
    });
  }, { theme, native });
  await page.goto(`/#${path}`);
  await expect(page.locator('[aria-label="Restoran Wawasan opening screen"]')).toBeHidden({ timeout: 15_000 });
}

test.use({ reducedMotion: 'reduce' });
const screens = [
  ['/', '.heritage-hero'], ['/login', '.login-card'], ['/order', '.customer-step-one'],
  ['/profile', '.customer-profile-access'], ['/calendar', '.customer-calendar-day'],
  ['/settings', '.customer-settings-tabs'], ['/admin', '.wawasan-login-shell'],
] as const;
for (const theme of ['light', 'dark']) {
  for (const device of [
    { name: 'desktop', width: 1280, height: 900, native: false },
    { name: 'tablet-768', width: 768, height: 900, native: false },
    { name: 'tablet-1024', width: 1024, height: 900, native: false },
    { name: 'tablet-1279', width: 1279, height: 900, native: false },
    { name: 'mobile-web', width: 390, height: 844, native: false },
    { name: 'compact-apk', width: 320, height: 640, native: true },
    { name: 'phone-apk', width: 390, height: 844, native: true },
    { name: 'landscape-apk', width: 844, height: 390, native: true },
  ]) {
    test(`${theme} ${device.name}: pages remain reachable without horizontal overflow`, async ({ page }, info) => {
      await page.setViewportSize(device);
      await openScreen(page, '/order', theme, device.native);
      for (const [path, selector] of screens) {
        await page.goto(`/#${path}`);
        // The APK has no landing page: '/' is its entry gate, which sends a guest to sign in.
        const expected = device.native && path === '/' ? '.login-card' : selector;
        await expect(page.locator(expected).first()).toBeVisible({ timeout: 20_000 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
        const customerPage = !['/', '/login', '/admin'].includes(path);
        if (device.native && customerPage) {
          await expect(page.locator('.customer-brand-footer')).toBeHidden();
        }
        // APK: bottom tab bar only. Web: top navigation only, never a bottom bar.
        if (customerPage) await expect(page.locator('#bottom-navigation')).toHaveCount(device.native ? 1 : 0);
        await page.screenshot({ path: info.outputPath(`${path.slice(1) || 'landing'}.png`), fullPage: true });
      }
    });
  }
  test(`${theme}: one progression action per order step and accessible header dialog`, async ({ page }) => {
    // The form books 2026-12-15; pin the browser clock so the date never expires into the past.
    await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
    await page.setViewportSize({ width: 390, height: 844 });
    await openScreen(page, '/order', theme, true);
    await expect(page.locator('[data-tour="step1-next"]')).toBeVisible();
    await page.locator('[data-tour="step1-event-type"] button').last().click();
    await page.locator('[data-tour="step1-meal-tengahari"]').click();
    await page.locator('[data-tour="step1-next"]').click();
    await expect(page.locator('[data-tour="step2-next"]')).toBeVisible();
    await expect(page.locator('.lc-preview-mini-copy')).toContainText(/(Langkah|Step) 2\/4/);
    await page.locator('[data-tour="step2-next"]').click();
    await expect(page.locator('#event-date')).toBeVisible();
    await page.locator('.customer-page-header').getByRole('button', { name: 'Tindakan halaman' }).click();
    const dialog = page.getByRole('dialog', { name: 'Tindakan halaman' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.locator('#contact-name').fill('Contoh Ujian');
    await page.locator('#contact-phone').fill('0100000000');
    await page.locator('#contact-email').fill('visual@example.invalid');
    await page.locator('#event-date').fill('2099-12-15');
    await page.locator('#event-time').fill('09:00');
    await page.locator('#contact-location').fill('Lokasi simulasi');
    await page.getByRole('radio', { name: /Ambil sendiri/ }).click();
    await page.locator('[data-tour="step3-next"]').click();
    // A guest gets the sign-in choices where Submit will be, Google first.
    const signIn = page.locator('[data-tour="step4-sign-in"]');
    await expect(signIn.getByRole('button')).toHaveText(['Teruskan dengan Google', 'Guna kod e-mel']);
    await expect(page.locator('[data-tour="step4-submit"]')).toHaveCount(0);
    // The review already holds every fact, so the summary under it stays folded (owner, 2026-12-25).
    await expect(page.locator('.customer-order-summary')).toBeVisible();
    await expect(page.locator('.customer-order-summary')).not.toHaveAttribute('open', '');
    await page.setViewportSize({ width: 320, height: 640 });
    await expect.poll(() => signIn.getByRole('button').evaluateAll(buttons =>
      Math.min(...buttons.map(button => button.getBoundingClientRect().height))
    )).toBeGreaterThanOrEqual(44);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    // The two-button action row, checked where a guest still has one.
    await page.locator('.customer-review-actions').getByRole('button').click();
    const next = page.locator('[data-tour="step3-next"]');
    await expect(next).toBeVisible();
    await expect(page.locator('.customer-next-button')).toHaveCount(1);
    const reviewActions = page.locator('.customer-sticky-action').getByRole('button');
    await expect(reviewActions).toHaveCount(2);
    await expect.poll(() => reviewActions.evaluateAll(buttons =>
      new Set(buttons.map(button => Math.round(button.getBoundingClientRect().top))).size
    )).toBe(1);
    await expect.poll(() => reviewActions.first().evaluate(button => {
      const label = [...button.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
      if (!label) return 0;
      const range = document.createRange();
      range.selectNodeContents(label);
      return range.getClientRects().length;
    })).toBe(1);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const colors = await next.evaluate(element => {
      const style = getComputedStyle(element);
      return { ink: style.color, fill: style.backgroundColor };
    });
    expect(colors.ink).not.toBe(colors.fill);
    // Stop at review. No request is submitted.
  });
}

for (const theme of ['light', 'dark']) {
  test(`${theme}: enlarged English text and a shortened viewport keep fields reachable`, async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openScreen(page, '/order', theme, true);
    await page.evaluate(() => {
      localStorage.setItem('wawasan_language_choice', 'en');
      localStorage.setItem('app_custom_font_size_px', '22');
      localStorage.setItem('CapacitorStorage.app_custom_font_size_px', '22');
    });
    await page.reload();
    await expect(page.locator('[data-tour="step1-next"]')).toBeVisible({ timeout: 20_000 });
    await page.locator('[data-tour="step1-event-type"] button').first().click();
    await page.locator('[data-tour="step1-meal-tengahari"]').click();
    await page.locator('[data-tour="step1-next"]').click();
    await page.locator('[data-tour="step2-next"]').click();
    await page.setViewportSize({ width: 320, height: 390 });
    const date = page.locator('#event-date');
    await date.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(date).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    const geometry = await page.evaluate(() => {
      const field = document.querySelector('#event-date')!.getBoundingClientRect();
      const header = document.querySelector('.customer-page-header')!.getBoundingClientRect();
      const dock = document.querySelector('#bottom-navigation')!.getBoundingClientRect();
      return { fieldTop: field.top, fieldBottom: field.bottom, headerBottom: header.bottom, dockTop: dock.top };
    });
    expect(geometry.fieldTop).toBeGreaterThanOrEqual(geometry.headerBottom);
    expect(geometry.fieldBottom).toBeLessThanOrEqual(geometry.dockTop);
    const dateLabel = page.getByLabel('Event date *', { exact: true });
    await expect(dateLabel).toHaveAttribute('id', 'event-date');
    const label = page.locator('label[for="event-date"]');
    await expect(label).toBeInViewport({ ratio: 1 });
    for (const target of [label, date]) {
      await expect.poll(() => target.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      })).toBe(true);
    }
    await page.screenshot({ path: info.outputPath('enlarged-text-short-viewport.png') });
  });
}

for (const theme of ['light', 'dark']) {
  test(`${theme}: APK order intro stays compact in BM and EN without clipping large text`, async ({ page }, info) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await openScreen(page, '/order', theme, true);
      for (const language of ['bm', 'en']) {
        await page.evaluate(value => {
          localStorage.setItem('wawasan_language_choice', value);
          localStorage.removeItem('wawasan_order_tip_dismissed_v1');
        }, language);
        await page.reload();
        // The APK opens on its compact progress bar; the large Living Paper scene is web-only.
        const progress = page.locator('.customer-order-progress');
        await expect(progress).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('.customer-step-one')).toBeVisible();
        await expect(page.locator('.lc-paper-scene')).toHaveCount(0);
        await expect.poll(async () => (await progress.boundingBox())!.height).toBeLessThanOrEqual(110);
        await expect(page.locator('[data-tour="step1-next"]')).toBeVisible();
        await expect(page.getByRole('note')).toBeHidden();
        // In the APK, Help sits behind the compact progress bar's actions button.
        await page.getByRole('button', { name: /Tindakan kemajuan tempahan|Order progress actions/ }).click();
        await page.getByRole('button', { name: /^(Bantuan|Help)$/ }).click();
        await expect(page.getByRole('note')).toBeVisible();
        await expect(page.getByRole('button', { name: /Watch demo|Tonton demo/ })).toBeVisible();
        await page.getByRole('button', { name: /^(Bantuan|Help)$/ }).click();
        await page.getByRole('button', { name: /Tindakan kemajuan tempahan|Order progress actions/ }).click();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
        await page.screenshot({ path: info.outputPath(`compact-${width}-${language}.png`) });
      }
    }
    await page.evaluate(() => {
      localStorage.setItem('app_custom_font_size_px', '22');
      localStorage.setItem('CapacitorStorage.app_custom_font_size_px', '22');
    });
    await page.reload();
    // With 22px system text the compact progress keeps its copy whole and inside the bar.
    const progress = page.locator('.customer-order-progress');
    await expect(progress).toBeVisible({ timeout: 20_000 });
    const geometry = await page.evaluate(() => {
      const bar = document.querySelector('.customer-order-progress')!.getBoundingClientRect();
      const copy = document.querySelector('.lc-preview-mini-copy')!;
      const box = copy.getBoundingClientRect();
      return { barTop: bar.top, barBottom: bar.bottom, copyTop: box.top, copyBottom: box.bottom, clipped: copy.scrollWidth > copy.clientWidth + 1 };
    });
    expect(geometry.copyTop).toBeGreaterThanOrEqual(geometry.barTop);
    expect(geometry.copyBottom).toBeLessThanOrEqual(geometry.barBottom);
    expect(geometry.clipped).toBe(false);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    await page.locator('[data-tour="step1-event-type"] button').last().click();
    await page.locator('[data-tour="step1-meal-tengahari"]').click();
    await page.locator('[data-tour="step1-next"]').click();
    await expect(page.locator('.lc-preview-mini-copy')).toContainText(/(Langkah|Step) 2\/4/);
  });
}


// Test the actual computed styles, not a detached copy of the palette.
for (const theme of ['light', 'dark']) {
  for (const accent of ['orange', 'yellow', 'green']) {
    test(`${theme}/${accent}: semantic colors follow the active palette`, async ({ page }) => {
      await page.addInitScript(role => {
        localStorage.setItem('app_custom_main_color', role);
        localStorage.setItem('CapacitorStorage.app_custom_main_color', role);
      }, accent);
      await openScreen(page, '/order', theme, false);
      await expect(page.locator('html')).toHaveClass(new RegExp('(?:^|\\s)' + theme + '(?:\\s|$)'));
      await expect(page.locator('html')).toHaveAttribute('data-wawasan-accent', accent);
      const colors = await page.evaluate(() => {
        const probe = document.createElement('div');
        document.body.append(probe);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        const read = (token: string) => {
          probe.style.backgroundColor = '';
          probe.style.backgroundColor = `var(${token})`;
          const value = getComputedStyle(probe).backgroundColor;
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          const rgba = [...ctx.getImageData(0, 0, 1, 1).data];
          return rgba;
        };
        const pairs = [
          ['--color-primary', '--ui-action'], ['--color-sunshine-cta', '--ui-action'],
          ['--color-primary-foreground', '--ui-on-action'], ['--color-ring', '--ui-action'],
          ['--color-background', '--ui-canvas'], ['--color-card', '--ui-surface'],
          ['--color-foreground', '--ui-ink'], ['--color-destructive', '--ui-danger'],
          ['--color-input-border', '--ui-border'],
        ].map(([alias, source]) => ({ alias, value: read(alias), source: read(source) }));
        const action = read('--ui-action');
        const ink = read('--ui-on-action');
        const danger = read('--ui-danger');
        const dangerBase = read('--ui-action-base');
        const canvasColor = read('--ui-canvas');
        probe.remove();
        const lum = (rgb: number[]) => rgb.slice(0, 3).map(v => v / 255)
          .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
          .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        const a = lum(action), b = lum(ink);
        return { pairs, action, danger, dangerBase, canvasColor, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
      });
      for (const pair of colors.pairs) {
        expect(pair.value, pair.alias).toEqual(pair.source);
        expect(pair.value[3], pair.alias + ' must be opaque').toBe(255);
      }
      // Light keeps the oatmeal canvas; dark uses the AIDesigner reference espresso #211A19.
      expect(colors.canvasColor).toEqual(theme === 'dark' ? [33, 26, 25, 255] : [247, 243, 238, 255]);
      expect(colors.contrast).toBeGreaterThanOrEqual(4.5);
      if (theme === 'light') expect(colors.danger).toEqual(colors.dangerBase);
      if (accent === 'orange') expect(colors.action).toEqual(colors.dangerBase);
      if (accent === 'green') expect(colors.action).not.toEqual(colors.danger);
    });
  }
}


// WCAG 2.2 AA regression: resolve semantic token pairs against the
// explicitly selected theme. This is a token-level guard; component-layer
// contrast still requires separate checks on rendered controls and overlays.
for (const theme of ['light', 'dark']) {
  test(`${theme}: semantic token contrast pairs meet WCAG thresholds`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openScreen(page, '/order', theme, false);
    const pairs = await page.evaluate((selectedTheme) => {
      // ThemeProvider may hydrate a durable preference asynchronously. Pin the
      // theme for this isolated palette test so the test name matches the CSS.
      document.documentElement.classList.toggle('dark', selectedTheme === 'dark');
      document.documentElement.classList.toggle('light', selectedTheme === 'light');
      const probe = document.createElement('span');
      probe.style.cssText = 'position:fixed;left:-10000px;top:0;color:transparent;background:transparent';
      document.body.append(probe);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d')!;
      const read = (property: 'color' | 'backgroundColor', token: string) => {
        probe.style[property] = '';
        probe.style[property] = `var(${token})`;
        const value = getComputedStyle(probe)[property];
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = value;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const combinations = [
        ['primary text / canvas', '--ui-ink', '--ui-canvas', 4.5],
        ['primary text / card', '--ui-ink', '--ui-surface', 4.5],
        ['primary text / raised card', '--ui-ink', '--ui-raised', 4.5],
        ['secondary text / canvas', '--ui-muted', '--ui-canvas', 4.5],
        ['secondary text / card', '--ui-muted', '--ui-surface', 4.5],
        ['action text / canvas', '--ui-action-text', '--ui-canvas', 4.5],
        ['action text / card', '--ui-action-text', '--ui-surface', 4.5],
        ['button label / action fill', '--ui-on-action', '--ui-action', 4.5],
        ['success fill / paper label', '--ui-paper', '--ui-green', 4.5],
        ['success status / canvas', '--ui-success', '--ui-canvas', 4.5],
        ['success status / card', '--ui-success', '--ui-surface', 4.5],
        ['success status / raised card', '--ui-success', '--ui-raised', 4.5],
        ['order success status / card', '--ui-order-status-success', '--ui-surface', 4.5],
        ['order success status / raised card', '--ui-order-status-success', '--ui-raised', 4.5],
        ['danger label / canvas', '--ui-danger-text', '--ui-canvas', 4.5],
        ['danger label / card', '--ui-danger-text', '--ui-surface', 4.5],
        ['delete label / card', '--ui-delete-text', '--ui-surface', 4.5],
        ['keyboard focus / canvas', '--color-ring', '--ui-canvas', 3],
        ['keyboard focus / card', '--color-ring', '--ui-surface', 3],
      ] as const;
      const luminance = (rgb: number[]) => rgb.map(v => v / 255)
        .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const result = combinations.map(([label, foreground, background, minimum]) => {
        const fg = read('color', foreground);
        const bg = read('backgroundColor', background);
        const a = luminance(fg), b = luminance(bg);
        return { label, foreground, background, minimum, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
      });
      probe.remove();
      return result;
    }, theme);
    for (const pair of pairs) {
      expect(pair.ratio, `${pair.label}: ${pair.ratio.toFixed(2)}:1 (minimum ${pair.minimum}:1)`).toBeGreaterThanOrEqual(pair.minimum);
    }
  });
}


// Verify the actual approved local assets, not just the existence of color tokens.
for (const theme of ['light', 'dark']) {
  test(`${theme}: approved botanical artwork loads independently of label batik`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openScreen(page, '/order', theme, true);
    await expect(page.locator('.customer-step-one')).toBeVisible();
    const name = theme === 'dark' ? 'botanical-espresso.webp' : 'botanical-oatmeal.webp';
    const canvas = await page.locator('.customer-order-page').evaluate(el => {
      const style = getComputedStyle(el, '::before');
      return { image: style.backgroundImage, opacity: Number(style.opacity), filter: style.filter,
        mask: style.maskImage, pointerEvents: style.pointerEvents, size: style.backgroundSize };
    });
    expect(canvas.image).toContain(name);
    expect(canvas.opacity).toBeCloseTo(theme === 'dark' ? .28 : .40, 2);
    expect(canvas.filter).toBe('none');
    expect(canvas.mask).toBe('none');
    expect(canvas.pointerEvents).toBe('none');
    expect(canvas.size).toBe('cover');
    const dimensions = await page.evaluate(async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, '/assets/heritage/' + name);
    expect(dimensions[0]).toBeGreaterThan(700);
    expect(dimensions[1]).toBeGreaterThan(1400);
    const labelMask = await page.locator('.customer-step-heading').evaluate(el => getComputedStyle(el, '::before').maskImage);
    expect(labelMask).toContain('data:image/');
    expect(await page.locator('.customer-form-panel').evaluate(el => getComputedStyle(el).boxShadow)).not.toBe('none');
    await page.screenshot({ path: info.outputPath('botanical-reference.png') });
  });
}

// Regression: at the common 360px Android width, four equal tab tracks split
// "Notifications" mid-word. Each label must stay on a single line, whole.
for (const [width, language, fontSize] of [[320, 'en', null], [360, 'en', null], [360, 'bm', null], [390, 'en', '22']] as const) {
  test(`settings section tabs keep whole labels at ${width}px (${language}${fontSize ? `, ${fontSize}px text` : ''})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(({ language, fontSize }) => {
      localStorage.setItem('wawasan_language', language);
      if (fontSize) {
        localStorage.setItem('app_custom_font_size_px', fontSize);
        localStorage.setItem('CapacitorStorage.app_custom_font_size_px', fontSize);
      }
    }, { language, fontSize });
    await openScreen(page, '/settings', 'light', false);
    const tabs = page.locator('.customer-settings-tabs button');
    await expect(tabs).toHaveCount(4);
    const labels = await tabs.evaluateAll(buttons => buttons.map(button => {
      const range = document.createRange();
      range.selectNodeContents(button);
      const lineTops = new Set([...range.getClientRects()].filter(rect => rect.width > 1).map(rect => Math.round(rect.top)));
      return { text: button.textContent?.trim(), lines: lineTops.size, clipped: button.scrollWidth > button.clientWidth + 1 };
    }));
    for (const label of labels) expect(label, JSON.stringify(label)).toMatchObject({ lines: 1, clipped: false });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
