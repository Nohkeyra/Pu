const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * One press feel across the app: buttons, icon buttons, chips and tabs scale
 * to 0.96 when pressed. Large selectable cards and full-width menu rows scale
 * to 0.99, because 4% of a screen-wide card is too much movement.
 * `scale-100` only switches the press off (selected tab, reduced motion).
 */
const root = path.resolve(__dirname, '..', 'src');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? files(full) : /\.(tsx|ts|css)$/.test(entry.name) ? [full] : [];
});
const sources = files(root).map((file) => ({ file: path.relative(root, file), text: fs.readFileSync(file, 'utf8') }));
const PRESS = new Set(['0.96', '0.99', '1', '100']);

test('every press scale is the button value or the large-card value', () => {
  const found = [];
  for (const { file, text } of sources) {
    for (const match of text.matchAll(/active:scale-\[?([\d.]+)\]?/g)) found.push([file, match[1]]);
    for (const match of text.matchAll(/whileTap=\{[^}]*scale:\s*([\d.]+)/g)) found.push([file, match[1]]);
    for (const match of text.matchAll(/:active[^{]*\{[^}]*(?:transform:\s*scale\(|[^-]scale:\s*)([\d.]+)/g)) {
      found.push([file, match[1].replace(/^\./, '0.')]);
    }
  }
  assert.ok(found.length > 20, 'expected to find the app press scales');
  const stray = found.filter(([, value]) => !PRESS.has(value));
  assert.deepEqual(stray, [], `press scales must be 0.96 (buttons) or 0.99 (large cards): ${JSON.stringify(stray)}`);
});

test('CSS press rules use the scale property, so they never compound with Tailwind scale', () => {
  const transforms = sources.filter(({ text }) => /:active[^{]*\{[^}]*transform:\s*scale\(/.test(text)).map(({ file }) => file);
  assert.deepEqual(transforms, []);
});

test('pressing never nudges a control down instead of scaling it', () => {
  const nudges = sources.filter(({ text }) => /:active[^{]*\{[^}]*transform:\s*translateY/.test(text)).map(({ file }) => file);
  assert.deepEqual(nudges, []);
});
