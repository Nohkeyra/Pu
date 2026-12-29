import { test, expect, type Page } from '@playwright/test';

// The actual welcome screen and artwork, with local theme/language/loading
// controls. No authenticated app session or physical Android performance claim.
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
const { default: NativeWelcomeScreen } = await import('/src/components/brand/NativeWelcomeScreen.tsx');
function Fixture() {
  const [theme, setTheme] = React.useState('dark');
  const [loading, setLoading] = React.useState(true);
  const [language, setLanguage] = React.useState('en');
  const [complete, setComplete] = React.useState(0);
  window.__welcomeTheme = { theme, setThemeFromWelcome: setTheme };
  window.__welcomeLanguage = { language };
  window.__welcomeReady = () => setLoading(false);
  window.__welcomeMalay = () => setLanguage('bm');
  return React.createElement('div', { 'data-completed': complete },
    React.createElement(NativeWelcomeScreen, { isLoading: loading, onComplete: () => setComplete(n => n + 1) }));
}
ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(React.StrictMode, null, React.createElement(Fixture)));
</script>`;

async function openWelcome(page: Page) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
    if (url.pathname === '/__welcome-light') return route.fulfill({ contentType: 'text/html', body: fixture });
    if (url.pathname === '/src/context/ThemeContext.tsx') return route.fulfill({ contentType: 'application/javascript', body: 'export const useTheme = () => window.__welcomeTheme;' });
    if (url.pathname === '/src/context/LanguageContext.tsx') return route.fulfill({ contentType: 'application/javascript', body: 'export const useLanguage = () => window.__welcomeLanguage;' });
    return route.continue();
  });
  await page.goto('/__welcome-light');
  await expect(page.locator('.native-welcome')).toHaveAttribute('data-sign-ready', 'true');
  // The readiness gate must warm the very resources CSS will render, rather
  // than a different URL with the same pathname but a different cache key.
  const maskResources = await page.locator('.native-welcome__sign-stage').evaluate(stage => {
    const warmed = [...stage.querySelectorAll<HTMLImageElement>('.native-welcome__mask-source')].map(img => img.currentSrc);
    const rendered = [...stage.querySelectorAll('.native-welcome__sign, .native-welcome__neon-tubes')].map(el => {
      const mask = getComputedStyle(el).maskImage;
      return mask.slice(5, -2);
    });
    return { warmed: warmed.sort(), rendered: rendered.sort() };
  });
  expect(maskResources.rendered).toEqual(maskResources.warmed);
}

test.use({ viewport: { width: 393, height: 851 }, video: { mode: 'on', size: { width: 393, height: 851 } } });

test('night ignition runs once, stays lit, and a locale rerender never restarts it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openWelcome(page);
  const screen = page.locator('.native-welcome');
  const power = page.locator('.native-welcome__neon-power');
  await expect(page.getByRole('button', { name: 'Get Started' })).toBeDisabled();
  await expect(power).toHaveCSS('opacity', '0');
  await page.evaluate(() => (window as unknown as { __welcomeReady: () => void }).__welcomeReady());
  await expect(page.getByRole('button', { name: 'Get Started' })).toBeEnabled();
  const lettering = power.locator('.native-welcome__neon-tubes--lettering');
  await expect(lettering).toHaveCSS('animation-duration', '0.9s');
  await expect(lettering).toHaveCSS('animation-iteration-count', '1');
  await expect(power.locator('.native-welcome__neon-tubes--leaves')).toHaveCSS('animation-iteration-count', '1');
  await expect.poll(() => power.evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length), { timeout: 4500 }).toBe(0);
  for (const circuit of await power.locator('.native-welcome__neon-tubes').all()) await expect(circuit).toHaveCSS('opacity', '1');
  await expect(power).toHaveCSS('opacity', '1');
  await page.screenshot({ path: test.info().outputPath('sign-night-steady.png') });
  await page.evaluate(() => (window as unknown as { __welcomeMalay: () => void }).__welcomeMalay());
  await expect(page.getByRole('heading', { name: 'Selamat Datang!' })).toBeVisible();
  await expect(power).toHaveCSS('opacity', '1');
  expect(await screen.evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length)).toBe(0);
  expect(errors).toEqual([]);
});

test('the leaf circuit lights before the lettering, and the wall reflection follows the lettering', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openWelcome(page);
  await page.evaluate(() => (window as unknown as { __welcomeReady: () => void }).__welcomeReady());
  const power = page.locator('.native-welcome__neon-power');
  const leaves = power.locator('.native-welcome__neon-tubes--leaves');
  await expect(leaves).toHaveCSS('animation-name', 'native-wawasan-neon-leaves');
  await expect(power.locator('.native-welcome__neon-tubes--lettering')).toHaveCSS('animation-name', 'native-wawasan-neon-lettering');
  await expect(page.locator('.native-welcome__neon-spill')).toHaveCSS('animation-name', 'native-wawasan-neon-lettering');
  // DOM order: reflection, lettering, leaves. All three start together.
  const lights = page.locator(':is(.native-welcome__neon-tubes--leaves, .native-welcome__neon-tubes--lettering, .native-welcome__neon-spill)');
  const startTimes = await lights.evaluateAll(async (elements) => {
    const animations = elements.map((element) => element.getAnimations()[0]);
    await Promise.all(animations.map((animation) => animation.ready));
    return animations.map((animation) => animation.startTime);
  });
  expect(startTimes).toHaveLength(3);
  expect(new Set(startTimes).size).toBe(1);
  const shadow = await page.locator('.native-welcome__board').evaluate(el => getComputedStyle(el).filter);
  expect(shadow).toContain('drop-shadow');
  // The lit sign is the room's only light, so its shadow on the wall has no offset in any direction.
  const offsets = [...shadow.matchAll(/\) (-?[\d.]+)px (-?[\d.]+)px/g)];
  expect(offsets.length).toBeGreaterThan(0);
  expect(offsets.every(([, x, y]) => Number(x) === 0 && Number(y) === 0)).toBe(true);
  // In dark mode the neon flow traces the tubes first, so ignition waits for it (animation-delay).
  // The sample times below are relative to ignition, so seek past that shared delay.
  const delays = await lights.evaluateAll(elements => elements.map(element => Number(element.getAnimations()[0].effect?.getTiming().delay ?? 0)));
  expect(new Set(delays).size).toBe(1);
  const flowOn = (await page.locator('.native-welcome').getAttribute('data-flow')) === 'on';
  expect(delays[0]).toBe(flowOn ? 1700 : 0);
  const seek = (time: number) => lights.evaluateAll(async (elements, ms) => {
    for (const element of elements) {
      const animation = element.getAnimations()[0];
      animation.pause();
      animation.currentTime = ms + Number(animation.effect?.getTiming().delay ?? 0);
    }
    await new Promise(requestAnimationFrame);
    return elements.map((element) => Number(getComputedStyle(element).opacity));
  }, time);
  // [leaves, lettering] on both sides of every edge; the reflection follows the lettering. Neon lights
  // crisply: a smooth ramp, or the lettering lighting with the leaves, fails.
  const samples: Array<[number, number, number]> = [
    [0, 0, 0], [116, 0, 0], [118, 1, 0], [179, 1, 0], [181, .55, 0], [215, .55, 0],
    [217, 1, 0], [377, 1, 0], [379, 1, 1], [467, 1, 1], [469, 1, .6], [503, 1, .6],
    [505, 1, 1], [900, 1, 1], [4000, 1, 1],
  ];
  for (const [time, leaf, letters] of samples) {
    expect(await seek(time)).toEqual([letters, letters, leaf]);
    expect(await page.locator('.native-welcome__board').evaluate(el => getComputedStyle(el).filter)).toBe(shadow);
    expect(await page.locator('.native-welcome__wall').evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  }
  // Pixel check outside the board: the real rendered reflection brightens with
  // its emitter. The wall texture is the same fixture in both captures.
  const sign = (await page.locator('.native-welcome__sign-stage').boundingBox())!;
  // The physical top rim sits at about 9% of the square plate. Sample the
  // nearby wall just above that arc, not beyond the image's empty right margin.
  const clip = { x: Math.ceil(sign.x + sign.width * .42), y: Math.ceil(sign.y + sign.height * .035), width: Math.floor(sign.width * .16), height: Math.floor(sign.height * .035) };
  const belowSign = {
    left: Math.ceil(sign.x + sign.width * .38),
    top: Math.ceil(sign.y + sign.height * .88),
    width: Math.floor(sign.width * .24),
    height: Math.floor(sign.height * .03),
  };
  await seek(0);
  const off = await page.screenshot({ clip });
  const offFrame = await page.screenshot({ path: test.info().outputPath('sign-ignition-off.png') });
  await seek(150);
  const leavesOnly = await page.screenshot({ clip });
  await page.screenshot({ path: test.info().outputPath('sign-ignition-leaves.png') });
  await seek(480);
  const flutter = await page.screenshot({ clip });
  await seek(900);
  const on = await page.screenshot({ clip });
  const onFrame = await page.screenshot({ path: test.info().outputPath('sign-ignition-on.png') });
  const sharp = (await import('sharp')).default;
  const brightness = async (buffer: Buffer) => {
    const { data } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return data.reduce((sum, value) => sum + value, 0) / data.length;
  };
  const [offLight, leavesLight, flutterLight, steadyLight] =
    await Promise.all([off, leavesOnly, flutter, on].map(brightness));
  // The top rim belongs to the lettering circuit: the leaves alone barely
  // touch it, its flutter dims it, and it is brightest once steady.
  expect(leavesLight).toBeLessThan(offLight + 3);
  expect(flutterLight).toBeGreaterThan(leavesLight + .5);
  expect(steadyLight).toBeGreaterThan(flutterLight + .5);
  const [unlitWall, illuminatedWall] = await Promise.all(
    [offFrame, onFrame].map(async (frame) =>
      sharp(frame).extract(belowSign).removeAlpha().raw().toBuffer()
    )
  );
  // The reflection should add light to the wall, including where the board
  // casts its shadow. Allow a small difference for compositor rounding.
  expect(illuminatedWall.every((value, i) => value >= unlitWall[i] - 2)).toBe(true);
  const gain = illuminatedWall.reduce((sum, value, i) => sum + value - unlitWall[i], 0);
  expect(gain / illuminatedWall.length).toBeGreaterThan(20);
});

test('daylight has no powered tubes, spill, flicker or hidden delayed relight', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openWelcome(page);
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await page.evaluate(() => (window as unknown as { __welcomeReady: () => void }).__welcomeReady());
  await expect(page.locator('.native-welcome__neon-power')).toBeHidden();
  await expect(page.locator('.native-welcome__neon-spill')).toBeHidden();
  await expect(page.locator('.native-welcome__sign')).toHaveAttribute('src', /neon-unlit\.webp(?:\?|$)/);
  expect(await page.locator('.native-welcome').evaluate(el => el.getAnimations({ subtree: true }).some(a => a instanceof CSSAnimation && a.animationName.startsWith('native-wawasan-neon')))).toBe(false);
  await expect(page.locator('.native-welcome__wall-image--night')).toHaveCSS('opacity', '0');
  await page.screenshot({ path: test.info().outputPath('sign-day-off.png') });
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('.native-welcome__neon-tubes--lettering')).toHaveCSS('animation-name', 'native-wawasan-neon-lettering');
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('.native-welcome__neon-power')).toBeHidden();
  await expect(page.locator('.native-welcome__neon-spill')).toBeHidden();
  await page.getByRole('button', { name: 'Get Started' }).click();
  await expect(page.locator('[data-completed]')).toHaveAttribute('data-completed', '1');
});

test('Reduced Motion gives steady night light and still keeps daylight off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWelcome(page);
  await page.evaluate(() => (window as unknown as { __welcomeReady: () => void }).__welcomeReady());
  await expect(page.locator('.native-welcome__neon-power')).toHaveCSS('opacity', '1');
  await expect(page.locator('.native-welcome__neon-spill')).toHaveCSS('opacity', '1');
  // The sign's light on the room is centred on the sign and goes out with the night.
  const room = page.locator('.native-welcome__room-light');
  await expect(room).toHaveCount(2);
  await expect(room.first()).toHaveCSS('opacity', '1');
  const stage = (await page.locator('.native-welcome__sign-stage').boundingBox())!;
  const centre = `circle at ${Math.round(stage.x + stage.width / 2)}px ${Math.round(stage.y + stage.height * .55)}px`;
  for (const layer of await room.all()) expect(await layer.evaluate(el => (el as HTMLElement).style.background)).toContain(centre);
  expect(await page.locator('.native-welcome').evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length)).toBe(0);
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('.native-welcome__neon-power')).toBeHidden();
  await expect(room.first()).toBeHidden();
  await page.getByRole('button', { name: 'Get Started' }).click();
  await expect(page.locator('[data-completed]')).toHaveAttribute('data-completed', '1');
});

for (const viewport of [{ width: 320, height: 568 }, { width: 851, height: 393 }]) {
  test(`${viewport.width}x${viewport.height} retains the whole sign and reachable controls`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize(viewport);
    await openWelcome(page);
    await page.evaluate(() => (window as unknown as { __welcomeReady: () => void }).__welcomeReady());
    const sign = await page.locator('.native-welcome__sign').boundingBox();
    for (const circuit of await page.locator('.native-welcome__neon-tubes').all()) {
      expect(await circuit.boundingBox()).toEqual(sign);
    }
    await expect(page.getByRole('button', { name: 'Get Started' })).toBeInViewport();
    const geometry = await page.locator('.native-welcome__scroll').evaluate(el => ({ scroll: el.scrollHeight, client: el.clientHeight }));
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.client + 1);
    await page.screenshot({ path: test.info().outputPath('sign-layout.png') });
  });
}

test('the welcome words come in after the neon has lit, and Reduce Motion shows them at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openWelcome(page);
  const screen = page.locator('.native-welcome');
  const heading = page.locator('.native-welcome__heading');
  // While the app prepares, the words wait with the unlit sign.
  await expect(screen).toHaveAttribute('data-intro', 'waiting');
  await expect(heading).toHaveCSS('opacity', '0');
  await page.evaluate(() => (window as unknown as { __welcomeReady: () => void }).__welcomeReady());
  await expect(screen).toHaveAttribute('data-intro', 'play');
  // The neon tube flow still runs in full along the tubes; the words wait for it.
  await expect(screen).toHaveAttribute('data-flow', 'on');
  await expect(page.locator('.native-welcome__flow path').first()).toHaveCSS('animation-name', 'native-wawasan-flow-draw');
  expect(await page.locator('.native-welcome__flow path').count()).toBeGreaterThan(0);
  const delays = await page.locator(':is(.native-welcome__heading, .native-welcome__tagline, .native-welcome__button)').evaluateAll(elements =>
    elements.map(element => Number(element.getAnimations()[0]?.effect?.getTiming().delay ?? -1)));
  // Words start as the lettering lights, after the 1.7 s flow, in order.
  expect(delays[0]).toBeGreaterThan(1700);
  expect(delays[1]).toBeGreaterThan(delays[0]);
  expect(delays[2]).toBeGreaterThan(delays[1]);
  await expect.poll(() => heading.evaluate(el => Number(getComputedStyle(el).opacity)), { timeout: 4500 }).toBe(1);
  await expect(page.getByRole('button', { name: 'Get Started' })).toHaveCSS('opacity', '1');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('.native-welcome')).toHaveAttribute('data-sign-ready', 'true');
  await expect(heading).toHaveCSS('opacity', '1');
  await expect(page.locator('.native-welcome__tagline')).toHaveCSS('opacity', '1');
});
