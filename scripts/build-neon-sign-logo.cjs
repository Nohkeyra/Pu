#!/usr/bin/env node
// Dark-theme brand logo (owner-supplied neon sign, 2026-12-15).
// Master: assets/brand/neon-sign-logo.webp (exact owner file, hash-checked by
// scripts/neon-sign-logo.test.cjs; ~6 MB, so it is not served). This script
// writes the two served sizes. Never edit the outputs by hand: change the
// master and re-run `node scripts/build-neon-sign-logo.cjs`.
const path = require('node:path');
const fs = require('node:fs');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const MASTER = path.join(ROOT, 'assets/brand/neon-sign-logo.webp');
const OUT_DIR = path.join(ROOT, 'public/assets/brand/neon');
// `mark`: header badges up to 56 CSS px at 3x density. `full`: 96 px and up.
const SIZES = { mark: 192, full: 640 };

async function build() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [variant, size] of Object.entries(SIZES)) {
    const file = path.join(OUT_DIR, `wawasan_neon_sign_${variant}.webp`);
    await sharp(MASTER)
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 90, alphaQuality: 100, effort: 6 })
      .toFile(file);
    console.log(`wrote ${path.relative(ROOT, file)} (${fs.statSync(file).size} bytes)`);
  }
}

if (require.main === module) build().catch(error => { console.error(error); process.exit(1); });
module.exports = { SIZES };
