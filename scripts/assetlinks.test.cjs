const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { checkAssetLinks, readServedFingerprints, readServerFingerprints } = require('./check-assetlinks.cjs');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('Vercel and Render serve the same single release fingerprint', () => {
  const served = readServedFingerprints();
  assert.deepEqual(readServerFingerprints(), served);
  assert.equal(served.length, 1);
  assert.doesNotThrow(() => checkAssetLinks(served[0]));
  assert.throws(() => checkAssetLinks('14:6D:E9:7C:1E:51:B2:7D:66:6A:11:DA:26:FA:F8:78:E8:B8:31:8B:25:A8:1A:EB:6E:CE:C4:4E:91:DE:30:FE'), /will not verify/);
  assert.throws(() => checkAssetLinks('not-a-fingerprint'), /SHA-256/);
});

test('App Links only claim hosts that serve assetlinks.json', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const hosts = [...manifest.matchAll(/android:scheme="https" android:host="([^"]+)"/g)].map(match => match[1]).sort();
  assert.deepEqual(hosts, ['restoran-wawasan-bio.onrender.com', 'wawasanhub.vercel.app']);
  assert.doesNotMatch(read('src/lib/appEntryRoutes.ts'), /wawasan\.web\.app/);
});

test('release workflow checks assetlinks against the signing certificate', () => {
  assert.match(read('.github/workflows/build-apk.yml'), /node scripts\/check-assetlinks\.cjs "\$SHA256"/);
});
