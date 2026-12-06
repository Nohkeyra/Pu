const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const postcss = require('postcss');

/**
 * On a touch screen `:hover` stays on after a tap. A hover style that is not
 * behind `@media (hover: hover)` then sticks: a deselected menu card keeps
 * its selected border, a tapped button stays dark or lifted. Tailwind 4's
 * `hover:` variant is already gated; this covers hand-written CSS.
 * Scrollbar thumbs are exempt, because touch screens draw no scrollbar.
 */
const root = path.resolve(__dirname, '..', 'src');
const cssFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? cssFiles(full) : entry.name.endsWith('.css') ? [full] : [];
});

const isGated = (node) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && /\(\s*hover:\s*hover\s*\)/.test(parent.params)) return true;
  }
  return false;
};

test('hand-written hover styles only apply on pointers that can hover', () => {
  const ungated = [];
  let hoverRules = 0;
  for (const file of cssFiles(root)) {
    postcss.parse(fs.readFileSync(file, 'utf8'), { from: file }).walkRules((rule) => {
      if (!rule.selectors.some((selector) => selector.includes(':hover'))) return;
      if (rule.selectors.every((selector) => selector.includes('scrollbar'))) return;
      hoverRules += 1;
      if (!isGated(rule)) ungated.push(`${path.relative(root, file)}:${rule.source.start.line} ${rule.selector}`);
    });
  }
  assert.ok(hoverRules > 20, 'expected to find the app hover rules');
  assert.deepEqual(ungated, [], 'wrap these in @media (hover: hover)');
});
