'use strict';
// Token SSOT for the Admin area (audit G1/O3, third area after Order and
// Profile): admin components colour neutral surfaces, text and borders with the
// semantic utilities (foreground, muted-foreground, card, secondary,
// background, border), which read tokens/colors.css. Raw Tailwind neutrals
// (stone, slate, gray, zinc, neutral, white, black) render Tailwind's own
// palette: nothing maps them to tokens. The classes left are white text on
// fixed coloured fills, the white PDF paper and fixed dark panels.
// Lower the ceiling when one is converted; never raise it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return walk(full);
  return entry.name.endsWith('.tsx') && !entry.name.includes('.test.') ? [full] : [];
});
const files = [...walk(path.join(root, 'src/components/admin')), path.join(root, 'src/pages/AdminPage.tsx')];
const RAW_NEUTRAL = /(?<![\w-])(?:[a-z-]+:)*(?:text|bg|border(?:-[tblrxy])?|ring|divide|from|via|to|fill|stroke|outline)-(?:(?:stone|slate|gray|zinc|neutral)-\d{2,3}|white|black)(?![\w-])/g;
const PALETTE = 'stone|slate|gray|zinc|neutral|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
// Steps outside Tailwind's scale (for example stone-850) generate no CSS at all.
const OFF_SCALE = new RegExp(String.raw`(?<![\w-])(?:[a-z-]+:)*(?:text|bg|border(?:-[tblrxy])?|ring|divide|from|via|to|fill|stroke|outline)-(?:${PALETTE})-(?!(?:50|[1-9]00|950)(?!\d))\d{2,3}(?![\w-])`, 'g');
const CEILING = 37;

const scan = (pattern) => files.flatMap((file) => {
  const source = fs.readFileSync(file, 'utf8');
  return [...source.matchAll(pattern)].map((match) => `${path.relative(root, file)}: ${match[0]}`);
});

test('admin components use semantic colour tokens for neutrals', () => {
  const found = scan(RAW_NEUTRAL);
  assert.ok(found.length <= CEILING, `Raw neutral palette classes in admin components: ${found.length} > ${CEILING}\n${found.join('\n')}`);
});

test('admin components use no colour step outside the Tailwind scale', () => {
  assert.deepEqual(scan(OFF_SCALE), []);
});

test('muted text on shared primitives keeps its muted dark colour', () => {
  // Button and Label variants set their own dark text colour. Muted text on them
  // states dark:text-muted-foreground so tailwind-merge drops the variant's.
  const offenders = files.flatMap((file) => {
    const source = fs.readFileSync(file, 'utf8');
    return [...source.matchAll(/<(Button|Label)\b[^>]*?className="([^"]*)"/gs)]
      .filter(([, , cls]) => cls.split(/\s+/).includes('text-muted-foreground') && !/(^|\s)dark:text-/.test(cls))
      .map(([, tag]) => `${path.relative(root, file)}: <${tag}>`);
  });
  assert.deepEqual(offenders, []);
});
