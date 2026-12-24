'use strict';
// Typography rules from docs/agents/brand-and-ui.md: Uncial Antiqua for the brand only and
// Plus Jakarta Sans for every other text (Outfit removed, owner 2026-12-16),
// and no readable text under 12px. The exceptions are brand lockups and
// decorative marks that carry no information on their own.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : [full];
});
const sources = walk(path.join(root, 'src')).filter((file) => /\.(css|tsx?)$/.test(file) && !/\.test\.tsx?$/.test(file));
const rel = (file) => path.relative(root, file);

test('no source names the Outfit typeface', () => {
  const found = sources.filter((file) => /\bOutfit\b/.test(fs.readFileSync(file, 'utf8'))).map(rel);
  assert.deepEqual(found, []);
});

test('Outfit font files and licence are gone', () => {
  const fonts = path.join(root, 'public/assets/fonts');
  assert.ok(!fs.existsSync(path.join(fonts, 'OFL-Outfit.txt')));
  const css = fs.readFileSync(path.join(root, 'src/brand-fonts.css'), 'utf8');
  for (const url of css.matchAll(/url\(\/assets\/fonts\/([^)]+)\)/g)) {
    assert.ok(fs.existsSync(path.join(fonts, url[1])), `missing font file ${url[1]}`);
  }
});

// Brand lockups and decorative marks allowed below 12px: [file, text on the line].
const SMALL_ALLOWED = [
  ['src/components/order/Step5OrderSuccess.tsx', 'WAWASAN'], // rubber-stamp graphic
  ['src/components/order/Step5OrderSuccess.tsx', 'text-[11px] font-black'], // rubber-stamp graphic
  ['src/components/customer-pages.css', '.customer-brand-caption'], // "Pak Usop" wordmark lockup (brand text kept as is)
  ['src/styles/living-canvas-order.css', '.lc-paper-side'], // vertical decorative label
  ['src/index.css', 'font-size: 10px;'], // ✦ ornament between rules
];
const SMALL = /text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]|font-size:\s*(?:(?:[0-9]|1[01])(?:\.\d+)?px|0?\.[0-6]\d*rem|0?\.7[0-4]\d*rem)/;

test('readable text is at least 12px', () => {
  const found = [];
  for (const file of sources) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      if (!SMALL.test(line)) return;
      if (SMALL_ALLOWED.some(([name, text]) => rel(file) === name && line.includes(text))) return;
      found.push(`${rel(file)}:${index + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(found, []);
});
