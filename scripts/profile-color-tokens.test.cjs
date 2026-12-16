'use strict';
// Token SSOT for the Profile area (audit G1/O3, second area after Order):
// profile components colour neutral surfaces, text and borders with the
// semantic utilities (foreground, muted-foreground, card, secondary,
// background, border), which read tokens/colors.css. Raw Tailwind neutrals
// (stone, slate, gray, zinc, neutral, white, black) render Tailwind's own
// palette: nothing maps them to tokens. The classes left are white text on a
// fixed coloured fill and the transparent black hover overlay.
// Lower the ceiling when one is converted; never raise it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const profileDir = path.join(root, 'src/components/profile');
const files = [
  ...fs.readdirSync(profileDir).filter((file) => file.endsWith('.tsx') && !file.includes('.test.')).map((file) => path.join(profileDir, file)),
  path.join(root, 'src/pages/ProfilePage.tsx'),
];
const RAW_NEUTRAL = /(?<![\w-])(?:[a-z-]+:)*(?:text|bg|border(?:-[tblrxy])?|ring|divide|from|via|to|fill|stroke|outline)-(?:(?:stone|slate|gray|zinc|neutral)-\d{2,3}|white|black)(?![\w-])/g;
// Steps outside Tailwind's scale (for example stone-850) generate no CSS at all.
const PALETTE = 'stone|slate|gray|zinc|neutral|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const OFF_SCALE = new RegExp(String.raw`(?<![\w-])(?:[a-z-]+:)*(?:text|bg|border(?:-[tblrxy])?|ring|divide|from|via|to|fill|stroke|outline)-(?:${PALETTE})-(?!(?:50|[1-9]00|950)(?!\d))\d{2,3}(?![\w-])`, 'g');
const CEILING = 5;

const scan = (pattern) => files.flatMap((file) => {
  const source = fs.readFileSync(file, 'utf8');
  return [...source.matchAll(pattern)].map((match) => `${path.relative(root, file)}: ${match[0]}`);
});

test('profile components use semantic colour tokens for neutrals', () => {
  const found = scan(RAW_NEUTRAL);
  assert.ok(found.length <= CEILING, `Raw neutral palette classes in profile components: ${found.length} > ${CEILING}\n${found.join('\n')}`);
});

test('profile components use no colour step outside the Tailwind scale', () => {
  assert.deepEqual(scan(OFF_SCALE), []);
});

test('profile text never uses the border tone', () => {
  // --ui-border is a decorative line colour (about 1.5:1 on white), never text.
  const found = files.flatMap((file) => [...fs.readFileSync(file, 'utf8').matchAll(/(?<![\w-])(?:[a-z-]+:)*text-border(?![\w-])/g)]
    .map((match) => `${path.relative(root, file)}: ${match[0]}`));
  assert.deepEqual(found, []);
});
