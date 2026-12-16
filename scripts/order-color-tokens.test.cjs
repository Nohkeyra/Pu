'use strict';
// Token SSOT for the Order area (audit G1/O3): order components colour neutral
// surfaces, text and borders with the semantic utilities (foreground,
// muted-foreground, card, secondary, background, border), which read
// tokens/colors.css. Raw Tailwind neutrals (stone, slate, gray, zinc, neutral,
// white, black) render Tailwind's own palette, because the compatibility block
// in src/styles/wawasan-four-colour-theme.css is not processed by Tailwind.
// The classes left are single classes that mean a different role per theme
// (for example text-white on a fixed dark panel); each needs a design decision.
// Lower the ceiling when one is converted; never raise it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.resolve(__dirname, '..', 'src/components/order');
const RAW_NEUTRAL = /(?<![\w-])(?:[a-z-]+:)*(?:text|bg|border(?:-[tblrxy])?|ring|divide|from|via|to|fill|stroke|outline)-(?:(?:stone|slate|gray|zinc|neutral)-\d{2,3}|white|black)(?![\w-])/g;
const CEILING = 32;

test('order components use semantic colour tokens for neutrals', () => {
  const found = [];
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.tsx'))) {
    const source = fs.readFileSync(path.join(dir, name), 'utf8');
    for (const match of source.matchAll(RAW_NEUTRAL)) found.push(`${name}: ${match[0]}`);
  }
  assert.ok(found.length <= CEILING, `Raw neutral palette classes in order components: ${found.length} > ${CEILING}\n${found.join('\n')}`);
});
