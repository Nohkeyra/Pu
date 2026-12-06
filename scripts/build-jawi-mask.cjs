#!/usr/bin/env node
/**
 * Builds the luminance mask used by `.jawi-calligraphy` from the owner's
 * Jawi calligraphy artwork. Run: node scripts/build-jawi-mask.cjs
 *
 * Source: public/assets/heritage/Jawi.jpg (ochre strokes on white).
 * Output: public/assets/heritage/jawi-calligraphy-mask.jpg (white strokes on
 * black). CSS tints it with a theme colour, so the artwork itself is not changed.
 */
const path = require('node:path');
const sharp = require('sharp');

const heritage = path.join(__dirname, '..', 'public', 'assets', 'heritage');
const source = path.join(heritage, 'Jawi.jpg');
const output = path.join(heritage, 'jawi-calligraphy-mask.jpg');

async function buildJawiMask() {
  const { data, info } = await sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const mask = Buffer.alloc(info.width * info.height);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 1) {
    // Ochre strokes are darkest in blue; the paper is near white in every channel.
    const ink = 255 - Math.min(data[i + 2], data[i + 1] + 40);
    mask[j] = Math.max(0, Math.min(255, ink * 2.2 - 40));
  }
  await sharp(mask, { raw: { width: info.width, height: info.height, channels: 1 } })
    .resize({ width: 1000 })
    .jpeg({ quality: 55, mozjpeg: true })
    .toFile(output);
  console.log(`Wrote ${path.relative(process.cwd(), output)}`);
}

if (require.main === module) {
  buildJawiMask().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { buildJawiMask };
