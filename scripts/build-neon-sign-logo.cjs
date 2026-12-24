#!/usr/bin/env node
// Dark-theme brand logo (owner-supplied neon sign, 2026-12-15).
// The master (2508 px, ~6 MB) is not kept in git: the owner stores it in their Google Drive.
// Only the two served sizes below live in the repository. To regenerate them:
//   node scripts/build-neon-sign-logo.cjs /path/to/neon-sign-logo.webp
// The script refuses any file that is not the approved master (sha256 below). For a new owner
// master, add --new-master and update APPROVED_MASTER_SHA256 and docs/agents/brand-and-ui.md in the same change.
// Never edit the outputs by hand.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public/assets/brand/neon');
const APPROVED_MASTER_SHA256 = 'c3cdf89622ddb376d4af5e1a4a22273e0dbeeaf844097346655540c7f9cccf3e';
// `mark`: header badges up to 56 CSS px at 3x density. `full`: 96 px and up.
const SIZES = { mark: 192, full: 640 };

function checkMaster(masterPath, { allowNewMaster = false } = {}) {
  if (!masterPath) throw new Error('Pass the master file path: node scripts/build-neon-sign-logo.cjs <master.webp>');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(masterPath)).digest('hex');
  if (hash !== APPROVED_MASTER_SHA256 && !allowNewMaster) {
    throw new Error(`${masterPath} is not the approved neon sign master (sha256 ${hash}). Use --new-master only for a new owner-approved file.`);
  }
  return hash;
}

async function build(masterPath, options = {}) {
  const sharp = require('sharp');
  checkMaster(masterPath, options);
  const outDir = options.outDir ?? OUT_DIR;
  fs.mkdirSync(outDir, { recursive: true });
  for (const [variant, size] of Object.entries(SIZES)) {
    const file = path.join(outDir, `wawasan_neon_sign_${variant}.webp`);
    await sharp(masterPath)
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 90, alphaQuality: 100, effort: 6 })
      .toFile(file);
    console.log(`wrote ${path.relative(ROOT, file)} (${fs.statSync(file).size} bytes)`);
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const masterPath = args.find(arg => !arg.startsWith('--'));
  build(masterPath, { allowNewMaster: args.includes('--new-master') }).catch(error => { console.error(error.message); process.exit(1); });
}
module.exports = { SIZES, APPROVED_MASTER_SHA256, checkMaster, build };
