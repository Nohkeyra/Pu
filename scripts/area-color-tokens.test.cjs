'use strict';
// Token SSOT for the remaining areas (audit G1/O3, after Order, Profile and
// Admin): Settings, Calendar and Login pages, layout, calendar, auth, system
// and app components colour neutral surfaces, text and borders with the
// semantic utilities (foreground, muted-foreground, card, secondary,
// background, border) that read tokens/colors.css. Raw Tailwind neutrals
// (stone, slate, gray, zinc, neutral, white, black) render Tailwind's own
// palette. The classes left are white text on fixed coloured or photo fills,
// scrims and the espresso footer. Lower the ceiling when one is converted;
// never raise it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const tsx = (dir) => fs.readdirSync(path.join(root, dir))
  .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
  .map((name) => path.join(root, dir, name));
const files = [
  ...['SettingsPage', 'CalendarPage', 'LoginPage'].map((name) => path.join(root, `src/pages/${name}.tsx`)),
  ...['layout', 'calendar', 'auth', 'system', 'app'].flatMap((dir) => tsx(`src/components/${dir}`)),
];
const RAW_NEUTRAL = /(?<![\w-])(?:[a-z-]+:)*(?:text|bg|border(?:-[tblrxy])?|ring|divide|from|via|to|fill|stroke|outline)-(?:(?:stone|slate|gray|zinc|neutral)-\d{2,3}|white|black)(?![\w-])/g;
const CEILING = 52;

test('remaining customer areas use semantic colour tokens for neutrals', () => {
  const found = files.flatMap((file) => [...fs.readFileSync(file, 'utf8').matchAll(RAW_NEUTRAL)]
    .map((match) => `${path.relative(root, file)}: ${match[0]}`));
  assert.ok(found.length <= CEILING, `Raw neutral palette classes: ${found.length} > ${CEILING}\n${found.join('\n')}`);
});
