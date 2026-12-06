const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const postcss = require('postcss');

/**
 * `transition: all` also animates properties nobody meant to animate, such as
 * a tab's font weight or padding, and it overrides Tailwind's press
 * transition because plain CSS sits outside the utilities layer. Hand-written
 * CSS names the properties that change.
 */
const root = path.resolve(__dirname, '..', 'src');
const cssFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? cssFiles(full) : entry.name.endsWith('.css') ? [full] : [];
});

test('hand-written CSS transitions name their properties', () => {
  const found = [];
  for (const file of cssFiles(root)) {
    postcss.parse(fs.readFileSync(file, 'utf8'), { from: file }).walkDecls(/^transition(-property)?$/, (decl) => {
      if (/(^|[\s,])all(\s|,|$)/.test(decl.value)) found.push(`${path.relative(root, file)}:${decl.source.start.line} ${decl.parent.selector}`);
    });
  }
  assert.deepEqual(found, []);
});
