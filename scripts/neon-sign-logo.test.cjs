const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { SIZES, APPROVED_MASTER_SHA256, checkMaster } = require('./build-neon-sign-logo.cjs');
const root = path.resolve(__dirname, '..');

test('the approved neon sign master hash stays pinned (owner file, 2026-12-15)', () => {
  assert.equal(APPROVED_MASTER_SHA256, 'c3cdf89622ddb376d4af5e1a4a22273e0dbeeaf844097346655540c7f9cccf3e');
});

test('the 6 MB master is not kept in the repository (owner, 2026-12-15)', () => {
  assert.equal(fs.existsSync(path.join(root, 'assets/brand/neon-sign-logo.webp')), false);
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^assets\/brand\/neon-sign-logo\.webp$/m);
});

test('the build script requires a master path and refuses a file that is not the approved master', () => {
  assert.throws(() => checkMaster(undefined), /Pass the master file path/);
  const other = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'neon-')), 'other.webp');
  fs.writeFileSync(other, 'not the master');
  assert.throws(() => checkMaster(other), /not the approved neon sign master/);
  assert.doesNotThrow(() => checkMaster(other, { allowNewMaster: true }));
});

for (const [variant, size] of Object.entries(SIZES)) {
  test(`the served ${variant} logo is ${size} px WebP with transparency`, async () => {
    const meta = await sharp(path.join(root, `public/assets/brand/neon/wawasan_neon_sign_${variant}.webp`)).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.width, size);
    assert.equal(meta.height, size);
    assert.equal(meta.hasAlpha, true);
  });
}
