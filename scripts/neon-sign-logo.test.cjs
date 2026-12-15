const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { SIZES } = require('./build-neon-sign-logo.cjs');
const root = path.resolve(__dirname, '..');

test('the dark-theme logo master remains the exact owner-supplied neon sign (2026-12-15)', () => {
  const source = fs.readFileSync(path.join(root, 'assets/brand/neon-sign-logo.webp'));
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'),
    'c3cdf89622ddb376d4af5e1a4a22273e0dbeeaf844097346655540c7f9cccf3e');
});

for (const [variant, size] of Object.entries(SIZES)) {
  test(`the served ${variant} logo is generated from the master at ${size} px with transparency`, async () => {
    const meta = await sharp(path.join(root, `public/assets/brand/neon/wawasan_neon_sign_${variant}.webp`)).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.width, size);
    assert.equal(meta.height, size);
    assert.equal(meta.hasAlpha, true);
  });
}
