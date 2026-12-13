// Source-contract regression tests for shared visual layers (no app runtime needed).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const css = read('src/components/ui/shared-interface.css');
function tokenNumber(name) {
  const match = css.match(new RegExp(`--${name}:\\s*(\\d+)\\s*;`));
  assert.ok(match, `CSS token --${name} must exist`);
  return Number(match[1]);
}

test('shared overlay elevation stays above mobile menu and header', () => {
  const backdrop = tokenNumber('rw-z-dialog-backdrop');
  const panel = tokenNumber('rw-z-dialog');
  const dropdown = tokenNumber('rw-z-popover');
  const tooltip = tokenNumber('rw-z-tooltip');
  assert.ok(backdrop > 1100, 'mobile menu currently uses z 1100');
  assert.ok(panel > backdrop && dropdown > panel && tooltip >= dropdown);
  assert.ok(tooltip < 2000, 'invoice overlays currently use z 2000');
  assert.match(read('src/components/ui/dialog.tsx'), /z-\[var\(--rw-z-dialog\)\]/);
  assert.match(read('src/components/ui/select.tsx'), /z-\[var\(--rw-z-popover\)\]/);
});

test('portal primitives expose stable semantic slots for visual QA', () => {
  assert.match(read('src/components/ui/select.tsx'), /data-slot="select-content"/);
  assert.match(read('src/components/ui/tooltip.tsx'), /data-slot="tooltip-content"/);
  assert.match(css, /\[data-slot='dialog-content'\] \{ z-index: var\(--rw-z-dialog\); \}/);
});

test('redesign preserves original branding and business boundaries', () => {
  assert.match(read('src/components/layout/CustomerPageHeader.tsx'), /font-artistic customer-brand-name/);
  assert.match(read('src/pages/CustomerDashboard.tsx'), /customer-dashboard-welcome/);
  assert.match(read('src/components/admin/AdminPanel.tsx'), /font-artistic">Restoran Wawasan/);
  assert.match(read('src/components/admin/AdminHeader.tsx'), /font-artistic">Restoran Wawasan/);
  assert.match(read('src/components/admin/AdminOverview.tsx'), /<h1>\{t\('admin_today'\)\}<\/h1>/);
  assert.match(read('src/main.tsx'), /components\/ui\/shared-interface\.css/);
  const ambient = read('src/wawasan-page-backgrounds.css');
  assert.match(ambient, /\.customer-page::before\s*\{[^}]*background-image:\s*url\('\/assets\/heritage\/botanical-espresso\.webp'\)/);
  assert.match(ambient, /\.dark\s+\.customer-page::before\s*\{[^}]*background-image:\s*url\('\/assets\/heritage\/botanical-espresso\.webp'\)/);
  assert.doesNotMatch(ambient, /batik_vector_pattern\.jpg/, 'Old wallpaper must not return as the ambient background');
  for (const name of ['botanical-oatmeal.webp', 'botanical-espresso.webp']) {
    const asset = fs.readFileSync(path.join(root, 'public/assets/heritage', name));
    assert.equal(asset.subarray(0, 4).toString('ascii'), 'RIFF', name + ' must be a real WebP');
    assert.equal(asset.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  assert.match(read('src/components/ui/presentation.css'), /batik_pattern\.jpg\?inline/, 'Preserve the original batik label mask');
  assert.match(read('src/components/layout/CustomerFooter.tsx'), /HERITAGE_BATIK_PATTERN_URL/, 'Preserve footer heritage batik');
  assert.match(read('src/lib/utils.ts'), /HERITAGE_BATIK_PATTERN_URL = '\/assets\/heritage\/batik_vector_pattern\.jpg'/, 'Components share the plain batik URL used by CSS and the preload');
});

test('responsive and reduced motion controls remain explicit', () => {
  assert.match(read('src/components/customer-pages.css'), /max-width:359px/);
  const admin = read('src/components/admin/admin-panel.css');
  assert.match(admin, /\.wawasan-admin-shell\s*\{[^}]*grid-template: "rail header" auto "rail content"/);
  assert.match(admin, /@media \(max-width: 767px\)\s*\{\s*\.wawasan-admin-shell\s*\{\s*display: block;/);
  assert.match(admin, /\.admin-bottom-nav\s*\{[^}]*position: fixed;[^}]*var\(--sab,/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  const dashboard = read('src/pages/customer-dashboard.css');
  // Grouped selectors still need a visible keyboard-focus indicator on every action.
  const focusRule = dashboard.match(/\.customer-dashboard-page\s+:is\(([^)]+)\):focus-visible\s*\{([^}]+)\}/);
  assert.ok(focusRule, 'Dashboard actions must have a shared focus-visible rule');
  const focusTargets = focusRule[1].split(',').map(selector => selector.trim());
  for (const target of ['.customer-dashboard-action', '.customer-dashboard-account', '.customer-dashboard-primary', '.customer-dashboard-retry-button']) {
    assert.ok(focusTargets.includes(target), 'Missing keyboard focus target: ' + target);
  }
  assert.match(focusRule[2], /outline:\s*2px solid var\(--ui-action\)/);
  assert.match(focusRule[2], /outline-offset:\s*2px/);
});


test('superseded style layers cannot return to the runtime imports', () => {
  const main = read('src/main.tsx');
  const legacyRefs = [];
  const legacyNames = ['wawasan-editorial-v2.css', 'wawasan-creative-v6.css', 'wawasan-refinement-v5.css'];

  function inspect(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) inspect(file);
      else if (/\.(?:[cm]?[jt]sx?|css|html)$/.test(entry.name) && legacyNames.some(name => fs.readFileSync(file, 'utf8').includes(name))) {
        legacyRefs.push(path.relative(root, file));
      }
    }
  }

  for (const legacy of legacyNames) {
    assert.ok(!main.includes(legacy), `Runtime imports still reference legacy stylesheet ${legacy}`);
  }

  inspect(path.join(root, 'src'));
  assert.deepEqual(legacyRefs, [], `Legacy stylesheet references still exist in source: ${legacyRefs.join(', ')}`);
  assert.doesNotMatch(read('src/pages/LandingPage.tsx'), /living-canvas-v31\.css/);
});

test('removed lunchbox asset has no remaining runtime source references', () => {
  const removedAsset = 'kraft-lunchbox.svg';
  const references = [];
  function inspect(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) inspect(file);
      else if (/\.(?:[cm]?[jt]sx?|css|html)$/.test(entry.name) && fs.readFileSync(file, 'utf8').includes(removedAsset)) {
        references.push(path.relative(root, file));
      }
    }
  }
  inspect(path.join(root, 'src'));
  assert.deepEqual(references, [], `Deleted lunchbox asset is still referenced: ${references.join(', ')}`);
});

test('shared interface geometry has a single stylesheet owner', () => {
  const owner='src/components/ui/shared-interface.css';
  const offenders=[];
  function scan(dir){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const file=path.join(dir,entry.name);
      if(entry.isDirectory())scan(file);
      else if(entry.name.endsWith('.css')){
        const rel=path.relative(root,file).split(path.sep).join('/');
        if(rel!==owner && /--rw-z-(?:dialog(?:-backdrop)?|popover|tooltip)\s*:/.test(fs.readFileSync(file,'utf8')))offenders.push(rel);
      }
    }
  }
  scan(path.join(root,'src'));
  assert.deepEqual(offenders,[]);
  const main=read('src/main.tsx');
  assert.ok(main.indexOf("wawasan-four-colour-theme.css") < main.indexOf("components/ui/shared-interface.css"));
});
