/**
 * Static guardrails for visual ownership. Run: node scripts/check-visual-architecture.cjs
 * This is NOT a pixel/screenshot regression test.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const index = read('src/index.css');
const customer = read('src/components/customer-pages.css');
const background = read('src/wawasan-page-backgrounds.css');
const tokenFiles = ['tokens/colors.css', 'tokens/radius.css', 'tokens/shadows.css'].map(read);
const theme = index.split('@layer base')[0];
const mappings = [...theme.matchAll(/(--(?:color|radius|shadow)-[\w-]+):\s*var\((--wawasan-source-[\w-]+)\);/g)];
assert.ok(mappings.length >= 30, 'Expected canonical Tailwind token mappings');
for (const [, exposed, source] of mappings) {
  assert.notEqual(exposed, source, `Circular theme alias: ${exposed}`);
  assert.ok([index, ...tokenFiles].some((content) => new RegExp(`${source}:\\s*[^;]+;`).test(content)), `Missing independent token source: ${source}`);
  assert.doesNotMatch(theme, new RegExp(`${exposed}:\\s*var\\(${exposed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`), `Self-referential token: ${exposed}`);
}
assert.doesNotMatch(customer, /\.customer-page::before\s*\{/, 'Customer page canvas must be owned by src/wawasan-page-backgrounds.css');
assert.match(background, /\.customer-page::before\s*\{/, 'Missing central customer canvas');
assert.match(customer, /\.customer-order-page \.customer-botanical-decoration/, 'Missing order ornament container');
assert.match(customer, /\.customer-order-page \.wawasan-order-footer-flower/, 'Missing footer ornament');

// One look for one thing (owner 2026-12-25, "Cari juga yang tak sekata"). A button's or field's
// corner, height and weight come from its component; a date on screen comes from dateUtils.
const uneven = [];
const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]);
// The landing page, the live map and the animated demo keep a drawing style of their own.
const ownStyle = /landing|heritage|delivery\/|ghost\/|NativeWelcome|living-canvas|brand-fonts|\.test\./i;
for (const file of walk('src').filter((name) => !ownStyle.test(name))) {
  const source = read(file);
  if (file.endsWith('.css')) {
    for (const [, weight] of source.matchAll(/font-weight:\s*(\d+)/g)) {
      if (!['400', '500', '600', '700'].includes(weight)) uneven.push(`${file}: font-weight ${weight}`);
    }
  }
  if (file.endsWith('.tsx') && !file.startsWith('src/components/ui/')) {
    for (const [tag] of source.matchAll(/<(?:Button|Input|SelectTrigger|Textarea)\b[^>]*?className="[^"]*"/g)) {
      const corner = tag.match(/\brounded-(?:sm|md|lg|xl|2xl|3xl|\[(?!var)[^\]]+\])/);
      if (corner) uneven.push(`${file}: ${corner[0]} on ${tag.match(/^<\w+/)[0]}>`);
    }
  }
}
assert.deepEqual(uneven, [], `Use the shared button, field and text styles:\n${uneven.join('\n')}`);
console.log(`PASS: ${mappings.length} independent Tailwind tokens; one customer ambient canvas owner; Order decorations preserved.`);
