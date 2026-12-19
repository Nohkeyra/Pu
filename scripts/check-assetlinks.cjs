#!/usr/bin/env node
// Fails the release build when Android App Links would not verify: the
// assetlinks.json that Vercel serves, and that server/assetLinks.ts bundles
// for Render, must list exactly the SHA-256 of the key that signs the release APK.
const fs = require('node:fs');
const path = require('node:path');

const PACKAGE = 'com.wawasanpakusop.app';
const root = path.resolve(__dirname, '..');
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

function readServedFingerprints() {
  const json = JSON.parse(fs.readFileSync(path.join(root, 'public/.well-known/assetlinks.json'), 'utf8'));
  const entry = json.find(item => item?.target?.package_name === PACKAGE);
  if (!entry) throw new Error(`public/.well-known/assetlinks.json has no entry for ${PACKAGE}.`);
  return entry.target.sha256_cert_fingerprints.map(value => String(value).toUpperCase());
}

function readServerFingerprints() {
  // Render must serve the same file, not a second hand-kept copy of the key.
  const source = fs.readFileSync(path.join(root, 'server/assetLinks.ts'), 'utf8');
  if (!/from '\.\.\/public\/\.well-known\/assetlinks\.json'/.test(source)) {
    throw new Error('server/assetLinks.ts must import public/.well-known/assetlinks.json.');
  }
  if (/sha256_cert_fingerprints|([0-9A-F]{2}:){31}[0-9A-F]{2}/i.test(source)) {
    throw new Error('server/assetLinks.ts must not keep its own fingerprint list.');
  }
  return readServedFingerprints();
}

function checkAssetLinks(releaseSha256) {
  const expected = String(releaseSha256 || '').trim().toUpperCase();
  if (!FINGERPRINT.test(expected)) throw new Error('Pass the release certificate SHA-256 as AA:BB:... (32 bytes).');
  for (const [label, fingerprints] of [['public/.well-known/assetlinks.json', readServedFingerprints()], ['server/assetLinks.ts', readServerFingerprints()]]) {
    if (fingerprints.length !== 1 || fingerprints[0] !== expected) {
      throw new Error(`${label} lists ${fingerprints.join(', ') || 'nothing'}, but the release APK is signed with ${expected}. App Links will not verify.`);
    }
  }
}

module.exports = { checkAssetLinks, readServedFingerprints, readServerFingerprints };

if (require.main === module) {
  try {
    checkAssetLinks(process.argv[2]);
    console.log('assetlinks.json matches the release signing certificate.');
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
