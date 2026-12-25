'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('master colors, semantic values and compatibility scales have one runtime owner', () => {
  const palette = read('tokens/colors.css');
  const index = read('src/index.css');
  const adapter = read('src/styles/wawasan-four-colour-theme.css');
  assert.doesNotMatch(index, /--(?:ui-[\w-]+|wawasan-source-color-[\w-]+)\s*:/);
  assert.doesNotMatch(adapter, /--(?:ui-[\w-]+|wawasan-source-color-[\w-]+)\s*:/);
  assert.match(read('styles.css'), /@import '\.\/tokens\/colors\.css';/);
  // Corners are owned by tokens/radius.css, colours by tokens/colors.css.
  const declared = new Set([...(palette + read('tokens/radius.css')).matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1]));
  for (const css of [palette, index, adapter]) {
    for (const [, token] of css.matchAll(/var\((--(?:ui-|wawasan-source-color-)[\w-]+)\)/g)) {
      assert.ok(declared.has(token), 'Missing canonical token: ' + token);
    }
  }
});

test('theme exposure uses semantic colors rather than a second fixed HSL palette', () => {
  const palette = read('tokens/colors.css');
  const index = read('src/index.css');
  const adapter = read('src/styles/wawasan-four-colour-theme.css');
  for (const css of [palette, index, adapter, read('src/components/profile/profile-dashboard.css')]) {
    assert.doesNotMatch(css, /hsl\(var\(--(?:background|foreground|card|popover|primary|secondary|muted|accent|destructive|border|input|ring)(?:-foreground)?\)\)/);
    assert.doesNotMatch(css, /--(?:background|foreground|card|popover|primary|secondary|muted|accent|destructive|border|input|ring)(?:-foreground)?:\s*\d/);
  }
  for (const [token, source] of [
    ['primary', 'action'], ['primary-foreground', 'on-action'], ['ring', 'action'],
    ['card', 'surface'], ['background', 'canvas'], ['foreground', 'ink'],
    ['destructive', 'danger'], ['border', 'border'],
  ]) {
    const declaration = '--color-' + token + ': var(--ui-' + source + ');';
    assert.ok(palette.includes(declaration), 'Missing semantic alias ' + declaration);
  }
  assert.match(palette, /--ui-danger: var\(--ui-action-base\);/);
  assert.doesNotMatch(palette, /--ui-danger: var\(--ui-action\);/);
});

test('no @theme block outside the Tailwind entry', () => {
  // A file imported from main.tsx is not processed by Tailwind, so an @theme
  // block there is emitted literally and ignored by browsers (it silently left
  // raw palette classes on Tailwind's default colours until 2026-12-16).
  for (const name of ['src/styles/wawasan-four-colour-theme.css', 'tokens/colors.css']) {
    assert.doesNotMatch(read(name), /@theme\b/, name + ' must not declare @theme');
  }
});
