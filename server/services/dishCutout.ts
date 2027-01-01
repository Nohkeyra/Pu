import sharp from 'sharp';

/**
 * Cuts an uploaded dish picture out of its flat blue ground. Blue is taken away in the share it is there, so oil and
 * soft edges stay see-through instead of keeping a blue rim.
 */
export const PICTURE_WIDTH = 768;
const MAX_HEIGHT = 1600;
const MENU_SIDE = 512;
const MENU_ROOM = 500;

export type CutoutProblem = 'unreadable' | 'not_blue' | 'empty';
export class CutoutError extends Error {
  readonly problem: CutoutProblem;
  constructor(problem: CutoutProblem) {
    super(problem);
    this.problem = problem;
  }
}

interface Blob { area: number; left: number; top: number; right: number; bottom: number }

/** Every connected piece of what is at least `least` opaque (0 to 255). */
function pieces(rgba: Buffer, width: number, height: number, least: number) {
  const label = new Int32Array(width * height).fill(-1);
  const queue = new Int32Array(width * height);
  const found: Blob[] = [];
  for (let start = 0; start < label.length; start++) {
    if (label[start] !== -1 || rgba[start * 4 + 3] < least) continue;
    const blob: Blob = { area: 0, left: width, top: height, right: 0, bottom: 0 };
    let head = 0;
    let tail = 0;
    label[start] = found.length;
    queue[tail++] = start;
    while (head < tail) {
      const at = queue[head++];
      const x = at % width;
      const y = (at - x) / width;
      blob.area++;
      blob.left = Math.min(blob.left, x);
      blob.right = Math.max(blob.right, x);
      blob.top = Math.min(blob.top, y);
      blob.bottom = Math.max(blob.bottom, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (label[next] !== -1 || rgba[next * 4 + 3] < least) continue;
          label[next] = found.length;
          queue[tail++] = next;
        }
      }
    }
    found.push(blob);
  }
  return { label, found };
}

function median(values: number[]): number {
  return values.sort((a, b) => a - b)[values.length >> 1];
}

/** Turns the blue into nothing, in place. */
function removeBlue(rgba: Buffer, width: number, height: number) {
  const edge: number[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (y < 6 || x < 6 || x >= width - 6) edge.push((y * width + x) * 4);
  }
  const ground = [0, 1, 2].map(channel => median(edge.map(at => rgba[at + channel])));
  const depth = ground[2] - Math.max(ground[0], ground[1]);
  const flat = edge.filter(at => [0, 1, 2].every(channel => Math.abs(rgba[at + channel] - ground[channel]) < 40)).length / edge.length;
  if (depth < 90 || flat < 0.9) throw new CutoutError('not_blue');
  for (let at = 0; at < rgba.length; at += 4) {
    const [red, green, blue] = [rgba[at], rgba[at + 1], rgba[at + 2]];
    const share = 1 - Math.max(0, blue - Math.max(red, green)) / depth;
    // The faintest veil (steam, a shadow, noise of a JPEG) goes; what is nearly whole becomes whole.
    const alpha = Math.min(1, Math.max(0, (share - 0.14) / 0.8));
    const own = (channel: number) => Math.min(255, Math.max(0, (rgba[at + channel] - (1 - alpha) * ground[channel]) / Math.max(alpha, 0.05)));
    const r = own(0);
    const g = own(1);
    rgba[at] = alpha && r;
    rgba[at + 1] = alpha && g;
    rgba[at + 2] = alpha && Math.min(own(2), Math.max(r, g));
    rgba[at + 3] = alpha * 255;
  }
}

/** Where the dish begins: the top of the largest piece, or its first wide row when something hangs onto it. */
function findRim(rgba: Buffer, width: number, height: number): number {
  const { label, found } = pieces(rgba, width, height, 128);
  const dish = found.reduce((best, blob, index) => blob.area > (found[best]?.area ?? 0) ? index : best, -1);
  if (dish < 0 || found[dish].area < width * 20) throw new CutoutError('empty');
  const { top, bottom } = found[dish];
  if (bottom - top < height * 0.45) return top;
  const wide = Array.from({ length: bottom - top + 1 }, (_, row) => {
    let count = 0;
    for (let x = 0; x < width; x++) if (label[(top + row) * width + x] === dish) count++;
    return count;
  });
  const widest = Math.max(...wide);
  // Up from its widest row to where it has become narrow.
  let row = wide.indexOf(widest);
  while (row > 0 && wide[row] > widest * 0.35) row--;
  return top + row;
}

export interface DishCutout { picture: Buffer; height: number; rim: number }

export async function cutOutDish(photo: Buffer): Promise<DishCutout> {
  let data: Buffer;
  let width: number;
  let height: number;
  let wasCut: boolean;
  try {
    const source = sharp(photo, { limitInputPixels: 40_000_000 }).rotate();
    const resized = await source.resize({ width: PICTURE_WIDTH, height: MAX_HEIGHT, fit: 'contain', position: 'bottom', background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: false })
      .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // `contain` pads to the full height; only the picture's own rows are kept.
    const meta = await sharp(photo).metadata();
    const turned = (meta.orientation ?? 1) >= 5;
    const ratio = turned ? meta.width! / meta.height! : meta.height! / meta.width!;
    width = resized.info.width;
    height = Math.min(MAX_HEIGHT, Math.round(PICTURE_WIDTH * ratio));
    if (ratio > MAX_HEIGHT / PICTURE_WIDTH) throw new CutoutError('unreadable');
    data = Buffer.from(resized.data.subarray((resized.info.height - height) * width * 4));
    wasCut = Boolean(meta.hasAlpha) && data[3] < 10 && data[(width - 1) * 4 + 3] < 10;
  } catch (error) {
    if (error instanceof CutoutError) throw error;
    throw new CutoutError('unreadable');
  }
  if (!wasCut) removeBlue(data, width, height);
  const { label, found } = pieces(data, width, height, 64);
  const isKept = (x: number, y: number) => {
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
        const own = label[ny * width + nx];
        if (own >= 0 && found[own].area >= 14) return true;
      }
    }
    return false;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = (y * width + x) * 4;
    if (data[at + 3] && !isKept(x, y)) data.fill(0, at, at + 4);
  }
  const rim = findRim(data, width, height);
  const picture = await sharp(data, { raw: { width, height, channels: 4 } }).webp({ quality: 86, alphaQuality: 92, effort: 5 }).toBuffer();
  return { picture, height, rim };
}

/** The dish by itself for the menu card, as the menu's own pictures are: square, with the dish as wide as it can be. */
export async function menuPicture(picture: Buffer, rim: number): Promise<Buffer> {
  const { data, info: { width, height } } = await sharp(picture).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  data.fill(0, 0, Math.min(rim, height - 1) * width * 4);
  const { label, found } = pieces(data, width, height, 24);
  const dish = found.reduce((best, blob, index) => blob.area > (found[best]?.area ?? 0) ? index : best, -1);
  if (dish < 0) throw new CutoutError('empty');
  for (let at = 0; at < label.length; at++) if (label[at] !== dish) data[at * 4 + 3] = 0;
  const { left, top, right, bottom } = found[dish];
  const art = await sharp(data, { raw: { width, height, channels: 4 } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .resize({ width: MENU_ROOM, height: MENU_ROOM, fit: 'inside' }).png().toBuffer();
  return sharp({ create: { width: MENU_SIDE, height: MENU_SIDE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: art, gravity: 'centre' }]).webp({ quality: 86, alphaQuality: 92 }).toBuffer();
}
