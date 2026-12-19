const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { DENSITIES, leavesCircuitMask } = require('./regenerate-icons.cjs');
const root = path.resolve(__dirname, '..');
const res = path.join(root, 'android/app/src/main/res');

async function pixels(file) {
  return sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}
function brightRadius(data, info, useAlpha = false) {
  let radius = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const i = (y * info.width + x) * 4;
    if ((useAlpha ? data[i + 3] : Math.max(data[i], data[i + 1], data[i + 2])) > 110) {
      radius = Math.max(radius, Math.hypot(x - info.width / 2, y - info.height / 2));
    }
  }
  return radius;
}

test('the launcher master remains the exact owner-supplied RWPU monogram (2026-12-12)', () => {
  const source = fs.readFileSync(path.join(root, 'assets/launcher-logo.webp'));
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'),
    '9765c2500f5e1ab8fea2134247ca012307909e8e1a351fb46f276c0fc0a09c4f');
});

for (const [density, legacy, adaptive] of DENSITIES) {
  test(`${density}: legacy, adaptive and themed icons retain full artwork inside masks`, async () => {
    const dir = path.join(res, `mipmap-${density}`);
    for (const [name, size] of [['ic_launcher', legacy], ['ic_launcher_round', legacy],
      ['ic_launcher_foreground', adaptive], ['ic_launcher_background', adaptive], ['ic_launcher_monochrome', adaptive]]) {
      const meta = await sharp(path.join(dir, name + '.png')).metadata();
      assert.equal(meta.width, size, name);
      assert.equal(meta.height, size, name);
      assert.equal(meta.format, 'png', name);
    }
    const fg = await pixels(path.join(dir, 'ic_launcher_foreground.png'));
    assert.ok(brightRadius(fg.data, fg.info) <= adaptive * 33 / 108 + 1.5, 'luminous contour must fit Android safe circle');
    const mono = await pixels(path.join(dir, 'ic_launcher_monochrome.png'));
    assert.equal(mono.data[3], 0, 'themed icon cannot be an opaque photo rectangle');
    const visible = [...mono.data].filter((v, i) => i % 4 === 3 && v > 110).length;
    assert.ok(visible > adaptive * adaptive * .08 && visible < adaptive * adaptive * .4, 'visible logo stencil, not empty or solid');
    assert.ok(brightRadius(mono.data, mono.info, true) <= adaptive * 33 / 108 + 1.5);
    const round = await pixels(path.join(dir, 'ic_launcher_round.png'));
    assert.equal(round.data[3], 0, 'round legacy corners must be transparent');
  });
}

test('PWA maskable icons are opaque and retain the luminous logo inside their safe circle', async () => {
  for (const size of [48, 72, 96, 128, 192, 256, 512]) {
    const icon = await pixels(path.join(root, `public/assets/icons/icon-${size}.webp`));
    assert.equal(icon.info.width, size);
    assert.equal(icon.info.height, size);
    assert.equal(icon.data[3], 255, 'the browser supplies the mask, not baked transparent corners');
    assert.ok(brightRadius(icon.data, icon.info) <= size * .4 + 1.5);
  }
});

test('Android adaptive resources use their separate alpha stencil for themed icons', () => {
  for (const name of ['ic_launcher', 'ic_launcher_round']) {
    assert.match(fs.readFileSync(path.join(res, `mipmap-anydpi-v26/${name}.xml`), 'utf8'),
      /<monochrome android:drawable="@mipmap\/ic_launcher_monochrome"/);
  }
});

test('onboarding mask preserves the closed logo body while removing its photographed wall', async () => {
  const mask = await pixels(path.join(root, 'public/assets/illustrations/wawasan-native-neon-mask.webp'));
  assert.equal(mask.data[3], 0);
  const center = (Math.floor(mask.info.height / 2) * mask.info.width + Math.floor(mask.info.width / 2)) * 4;
  assert.ok(mask.data[center + 3] > 245, 'the body remains opaque behind the tubes');
  const source = await sharp(path.join(root, 'assets/onboarding-sign-night.webp')).resize(mask.info.width, mask.info.height).removeAlpha().raw().toBuffer();
  let bright = 0, cut = 0;
  for (let i = 0; i < mask.info.width * mask.info.height; i++) {
    if (Math.min(source[i * 3], source[i * 3 + 1], source[i * 3 + 2]) > 210) {
      bright++;
      if (mask.data[i * 4 + 3] < 180) cut++;
    }
  }
  assert.ok(bright > 1000);
  assert.ok(cut / bright < .001, 'retain the owner-supplied tube cores, not detached wall reflections');
});

// FCM's status-bar icon is checked in notification-icon.test.cjs.

// 2026-12-20 (owner's pick, "Neon baru"): night = the owner's photographed sign, grid and frame
// outside the rim replaced by the light the sign throws on a dark wall (2 cm standoff),
// framed like the previous plate, leaves recoloured to the old sign's green and the geometric
// panel calmed and the coconut's tubes redrawn in the old
// sign's strokes (owner, 2026-12-20);
// day = its unlit version derived from that photo.
for (const [name, expected] of [
  ['day', '5ab63c146801bd184e582e76f8e72690dc1c3c6319b95401a50d1c69db48d663'],
  ['night', '2aa838fe11c483f236dcbe5a173cef3c4e2b794af2eeb8c8b8821de535fef88a'],
]) {
  test(`welcome ${name} master is the approved 2026-12-20 sign`, () => {
    const source = fs.readFileSync(path.join(root, `assets/onboarding-sign-${name}.webp`));
    assert.equal(crypto.createHash('sha256').update(source).digest('hex'), expected);
  });
}

test('day mask keeps the supplied neutral glass tubes, not the warm cream wall', async () => {
  const mask = await pixels(path.join(root, 'public/assets/illustrations/wawasan-native-neon-day-mask.webp'));
  const source = await sharp(path.join(root, 'assets/onboarding-sign-day.webp')).resize(mask.info.width, mask.info.height).removeAlpha().raw().toBuffer();
  let tube = 0, cut = 0;
  for (let i = 0; i < mask.info.width * mask.info.height; i++) {
    const values = [source[i * 3], source[i * 3 + 1], source[i * 3 + 2]];
    const low = Math.min(...values), high = Math.max(...values);
    if (low > 210 && high - low < 30) {
      tube++;
      if (mask.data[i * 4 + 3] < 180) cut++;
    }
  }
  assert.ok(tube > 1000);
  assert.ok(cut / tube < .001, 'do not clip the original grey/white glass');
  assert.equal(mask.data[3], 0);
});

test('leaf circuit mask selects the green tubes and none of the orange lettering', async () => {
  const file = path.join(root, 'public/assets/illustrations/wawasan-native-neon-leaves-mask.webp');
  const mask = await pixels(file);
  const source = await sharp(path.join(root, 'assets/onboarding-sign-night.webp')).resize(mask.info.width, mask.info.height).removeAlpha().raw().toBuffer();
  let green = 0, greenCut = 0, orange = 0, orangeKept = 0;
  for (let i = 0; i < mask.info.width * mask.info.height; i++) {
    const [r, g, b] = [source[i * 3], source[i * 3 + 1], source[i * 3 + 2]];
    const alpha = mask.data[i * 4 + 3];
    if (g > 120 && g > r + 40 && g > b + 60) { green++; if (alpha < 200) greenCut++; }
    if (r > 200 && r > g + 60 && b < 80) { orange++; if (alpha > 128) orangeKept++; }
  }
  assert.ok(green > 1000, 'the night plate has a visible leaf circuit');
  assert.ok(greenCut / green < .01, 'every bright leaf tube is in the leaf circuit');
  assert.ok(orange > 10000);
  assert.ok(orangeKept / orange < .02, 'the orange lettering stays on its own circuit');
  // The committed mask is exactly what the export script produces.
  const regenerated = await (await leavesCircuitMask(path.join(root, 'assets/onboarding-sign-night.webp'))).raw().toBuffer();
  const committed = await sharp(file).raw().toBuffer();
  assert.ok(regenerated.equals(committed));
});
