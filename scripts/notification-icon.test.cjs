const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const icon = read('android/app/src/main/res/drawable/ic_stat_wawasan.xml');

test('notifications use the configured default status-bar icon, not the generic system one', () => {
  assert.match(read('capacitor.config.ts'), /LocalNotifications:\s*{[^}]*smallIcon:\s*'ic_stat_wh'/);
  assert.match(read('android/app/src/main/AndroidManifest.xml'),
    /default_notification_icon"\s*android:resource="@drawable\/ic_stat_wh"/);
  for (const name of ['ic_stat_wh', 'ic_stat_rider', 'ic_stat_invoice']) {
    assert.ok(fs.existsSync(path.join(root, 'android/app/src/main/res/drawable', name + '.png')),
      `missing Android notification icon: ${name}.png`);
  }
});

test('the status-bar icon is an opaque white silhouette inside the 24 dp frame', async () => {
  assert.match(icon, /android:viewportWidth="24"\s+android:viewportHeight="24"/);
  const fills = [...icon.matchAll(/android:fillColor="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(fills, ['#FFFFFFFF']);
  const pathData = icon.match(/android:pathData="([^"]+)"/)[1];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24"><path fill="#fff" d="${pathData}"/></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width, maxX = -1, minY = info.height, maxY = -1, covered = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] < 128) continue;
    covered++;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  // A 2 dp margin on every side (8 px at this scale), and enough ink to read at 24 dp.
  assert.ok(minX >= 7 && minY >= 7 && maxX <= 88 && maxY <= 88, `bounds ${minX},${minY}-${maxX},${maxY}`);
  assert.ok(maxX - minX >= 70, 'the glyph spans the live area');
  assert.ok(covered / (info.width * info.height) > 0.12, 'the glyph is solid enough to read');
});

test('status-bar icons ship at every density as white-on-transparent silhouettes', async () => {
  const sizes = { mdpi: 24, hdpi: 36, xhdpi: 48, xxhdpi: 72, xxxhdpi: 96 };
  for (const name of ['ic_stat_wh', 'ic_stat_rider', 'ic_stat_invoice']) {
    for (const [density, size] of Object.entries(sizes)) {
      const file = path.join(root, 'android/app/src/main/res', `drawable-${density}`, name + '.png');
      assert.ok(fs.existsSync(file), `missing ${density} ${name}.png`);
      const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.equal(info.width, size, `${density} ${name} width`);
      assert.equal(info.height, size, `${density} ${name} height`);
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        ink++;
        // Android tints status icons from alpha only; colour must stay white.
        assert.ok(data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240, `${density} ${name} has non-white pixels`);
      }
      assert.ok(ink / (size * size) > 0.2, `${density} ${name} is too faint`);
    }
  }
});
