'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const src = p => fs.readFileSync(path.join(root, p), 'utf8');

function luminance(hex) {
  const rgb = hex.match(/.{2}/g).map(v => parseInt(v, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function rgbHex(r, g, b) {
  return [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}

test('approved light and dark base hues and unchanged brand font token ownership', () => {
  const color = src('tokens/colors.css');
  const typography = src('tokens/typography.css');
  for (const token of ['--ui-orange: #D96519;', '--ui-yellow: #E5C37A;', '--ui-green: #354A32;', '--ui-espresso: #211A19;', '--ui-orange: #E83D20;', '--ui-yellow: #FFB02E;', '--ui-green: #186B45;', '--ui-canvas: var(--ui-espresso);']) {
    assert.ok(color.includes(token), `Missing preserved brand palette value: ${token}`);
  }
  assert.ok(typography.includes('Uncial Antiqua') || src('src/index.css').includes('Uncial Antiqua'));
});

test('Espresso palette text and action accents meet their contrast requirements', () => {
  const theme = src('tokens/colors.css');
  assert.match(theme, /data-wawasan-accent='yellow'\]\s*\{\s*--ui-action: rgb\(from var\(--ui-yellow\) calc\(r \* \.54\)/);
  const [light, dark] = [theme.slice(0, theme.indexOf('.dark {')), theme.slice(theme.indexOf('.dark {'))];
  // Light (Siang) keeps the oatmeal canvas with dark ink; espresso is dark-only (owner correction 2026-12-15).
  for (const token of ['--ui-canvas: #F7F3EE;', '--ui-ink: #222528;', '--ui-muted: #5A626A;', '--ui-surface: #FFFFFF;', '--ui-raised: #F0EBE3;', '--ui-border: #D1C9BC;', '--ui-action-base: #C05712;', '--ui-on-action: #FFFFFF;']) {
    assert.ok(light.includes(token), `Missing light palette token: ${token}`);
  }
  // Dark (Malam) follows the owner's AIDesigner reference palette.
  for (const token of ['--ui-canvas: var(--ui-espresso);', '--ui-surface: #2E2726;', '--ui-border: #4D4643;', '--ui-yellow: #FFB02E;', '--ui-ink: var(--ui-paper);']) {
    assert.ok(dark.includes(token), `Missing dark reference token: ${token}`);
  }
  const yellowAccent = rgbHex(229 * .54, 195 * .54, 122 * .54);
  assert.ok(contrast(yellowAccent, 'F7F3EE') >= 3, 'Selected yellow accent remains distinguishable on the light canvas');
  for (const [foreground, background] of [
    ['222528', 'F7F3EE'], ['5A626A', 'F7F3EE'], ['5A626A', 'FFFFFF'], ['FFFFFF', 'C05712'], ['8C3B0A', 'FFF8EC'], ['354A32', 'FFFFFF'],
    ['FFF8EC', '211A19'], ['FFF8EC', '2E2726'], ['FFB02E', '211A19'], ['FFB02E', '2E2726'], ['211A19', 'FFB02E'],
  ]) {
    assert.ok(contrast(foreground, background) >= 4.5, `${foreground}/${background} contrast`);
  }
});

test('marketing/customer surface text and CTAs inherit semantic ink instead of bright decorative hues', () => {
  const customer = src('src/components/customer-pages.css');
  const landing = src('src/pages/landing-page.css');
  const hero = src('src/pages/heritage-hero.css');
  assert.match(customer, /--customer-muted: var\(--ui-muted\)/);
  assert.match(customer, /--customer-ink: var\(--ui-ink\)/);
  assert.match(customer, /\.customer-next-button\s*\{[^}]*background: var\(--ui-action\);[^}]*color: var\(--ui-on-action\)/s);
  assert.match(landing, /--landing-muted: var\(--ui-muted\)/);
  assert.match(hero, /\.heritage-hero-action-primary\s*\{[^}]*background: var\(--ui-action\); color: var\(--ui-on-action\)/);

});

test('order and operator actions are semantically legible in both themes', () => {
  for (const name of ['src/components/order/Step1EventMeal.tsx', 'src/components/order/Step3ContactDetails.tsx']) {
    const content = src(name);
    assert.match(content, /text-\[var\(--ui-on-action\)\]/, `${name} missing on-action text for filled action`);
  }
  // The last step has no fill of its own: the shared Button brings the on-action text.
  const sent = src('src/components/order/Step5OrderSuccess.tsx');
  assert.match(sent, /<Button asChild size="cta"/);
  assert.doesNotMatch(sent, /text-white/);
  assert.doesNotMatch(src('src/components/admin/AdminOrderRow.tsx'), /variant="default"/);
  assert.match(src('src/components/admin/AdminOrdersTab.tsx'), /id="admin-export-btn" variant="outline"/);
  assert.doesNotMatch(src('src/components/admin/AdminOrdersTab.tsx'), /bg-\[var\(--ui-yellow\)\] text-white/);
  assert.match(src('src/components/system/InAppUpdateBanner.tsx'), /min-h-\[48px\]/);
});

test('small-screen settings tabs, native safe-area dialogs and reduced-motion controls have grounded guards', () => {
  const customer = src('src/components/customer-pages.css');
  // Two tabs per row below 360px; the row wraps instead of clipping long Malay labels.
  assert.match(customer, /\.customer-settings-tabs\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap/);
  assert.match(customer, /@media\(max-width:359px\)\s*\{\s*\.customer-settings-tabs button\s*\{flex-basis:calc\(50% - 2px\)/);
  assert.match(src('src/components/ui/presentation.css'), /max-height:calc\(100dvh - 2rem - var\(--sat, 0px\) - var\(--sab, 0px\)\)/);
  assert.match(src('src/components/ui/dialog.tsx'), /motion-reduce:animate-none/);
  assert.match(src('src/components/layout/CustomerPageHeader.tsx'), /typeof ResizeObserver === 'undefined'/);
  assert.match(src('src/components/app/AppContent.tsx'), /reduceMotion \? \{ duration: 0 \} : undefined/);
});

test('all active page routes and customer-facing screen shells remain present', () => {
  const routes = src('src/components/app/AppContent.tsx');
  for (const p of ['/', '/app', '/order', '/profile', '/calendar', '/settings', '/admin', '/login']) {
    assert.ok(routes.includes(`path="${p}"`), `Missing route ${p}`);
  }
  for (const p of ['OrderPage.tsx', 'CalendarPage.tsx', 'ProfilePage.tsx', 'SettingsPage.tsx']) {
    assert.match(src(`src/pages/${p}`), /CustomerPageHeader/);
    assert.match(src(`src/pages/${p}`), /CustomerPageLayout/);
  }
});
