/**
 * Draws one dish on a flat canvas: whole on its plate, or opened, its ingredients hovering low
 * over the plate. Everything is measured in layout units; the canvas is scaled per frame.
 */
import { CENTRE, PICTURE, type DishRise, type EggCrack, type PartName, type Rect } from './dishRiseLayout';
import type { DishFlow } from './dishFlow';

export interface DishLabel {
  /** Centre of the part to be named and half its width, in canvas CSS pixels. */
  x: number;
  y: number;
  half: number;
  opacity: number;
}

export interface DishScene {
  /** Every picture the dish is drawn from. */
  images: readonly string[];
  /** Names of the parts, in the order `paint` places them. */
  labels: readonly PartName[];
  /** The plain colour behind the picture, when it brings its own. */
  ground?: string;
  /** Moves time on by `seconds` towards apart or whole; true while something still moves. */
  advance: (seconds: number, apart: boolean, instant: boolean) => boolean;
  /** True once every part is back in its place. */
  isWhole: () => boolean;
  paint: (context: CanvasRenderingContext2D, pictures: ReadonlyMap<string, CanvasImageSource>, width: number, height: number, ratio: number, shadow: string) => DishLabel[];
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
/** Leaves gently and arrives gently: the view drawing back, and nothing that should bounce. */
const glide = (value: number) => {
  const t = clamp01(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** The part of the picture in view: its middle and size. */
interface Camera { x: number; y: number; width: number; height: number }

function view(context: CanvasRenderingContext2D, camera: Camera, width: number, height: number, ratio: number) {
  const zoom = zoomFor(camera, width, height);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * (width / 2 - camera.x * zoom), ratio * (height / 2 - camera.y * zoom));
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return (x: number, y: number) => ({ x: width / 2 + (x - camera.x) * zoom, y: height / 2 + (y - camera.y) * zoom });
}

const zoomFor = (camera: Camera, width: number, height: number) => Math.min(width / camera.width, height / camera.height);

/** The one soft shadow that stands the plate on the surface. */
function softShadow(context: CanvasRenderingContext2D, x: number, y: number, radiusX: number, radiusY: number, alpha: number, colour: string) {
  context.save();
  context.translate(x, y);
  context.scale(1, radiusY / radiusX);
  const fade = context.createRadialGradient(0, 0, radiusX * 0.45, 0, 0, radiusX);
  fade.addColorStop(0, colour);
  fade.addColorStop(1, 'transparent');
  context.globalAlpha = alpha;
  context.fillStyle = fade;
  context.fillRect(-radiusX, -radiusX, radiusX * 2, radiusX * 2);
  context.restore();
}

function drawPart(
  context: CanvasRenderingContext2D, sheet: CanvasImageSource, [left, top, sourceWidth, sourceHeight]: Rect,
  x: number, y: number, width: number, height: number, alpha = 1, turn = 0,
) {
  if (alpha <= 0.004) return;
  context.save();
  context.globalAlpha = Math.min(1, alpha);
  context.translate(x, y);
  if (turn) context.rotate(turn);
  context.drawImage(sheet, left, top, sourceWidth, sourceHeight, -width / 2, -height / 2, width, height);
  context.restore();
}

/** The loose bits thrown out from where the parts lift: they arc, spin, fall a little and go. */
function drawCrumbs(context: CanvasRenderingContext2D, sheet: CanvasImageSource, dish: DishRise, now: number) {
  // Each bit is thrown twice, along two paths, so a small sheet still fills the burst.
  for (let index = 0; index < dish.crumbs.length * 2; index += 1) {
    const crumb = dish.crumbs[index % dish.crumbs.length];
    const t = (now - 0.2 - 0.03 * (index % 4)) / FLIGHT;
    if (t <= 0 || t >= 1) continue;
    const [fromX, fromY] = dish.pieces[index % dish.pieces.length].rest;
    const angle = index * SPREAD;
    const out = 1 - (1 - t) ** 3;
    const reach = 70 + (index * 37) % 90;
    drawPart(context, sheet, crumb.rect,
      fromX + Math.cos(angle) * reach * out,
      // Mostly upwards, then a little weight.
      fromY + (Math.sin(angle) * 0.6 - 0.9) * reach * out + 90 * t * t,
      crumb.size[0] * 1.4, crumb.size[1] * 1.4, (1 - t) / 0.35, angle + t * (index % 2 ? 5 : -5));
  }
}

/** The burst: off fast, a little past its place, then back to rest. */
const burst = (value: number) => {
  const t = clamp01(value) - 1;
  return 1 + 2.2 * t * t * t + 1.2 * t * t;
};

/** The gravy falling into its bowl: the stream comes down from the top, then stands. */
function drawPour(context: CanvasRenderingContext2D, sheet: CanvasImageSource, pour: NonNullable<DishRise['pour']>, now: number) {
  const fallen = glide((now - 0.25) / 0.8);
  if (fallen <= 0) return;
  const [left, top, sourceWidth, sourceHeight] = pour.rect;
  const [x, foot] = pour.foot;
  const [width, height] = pour.size;
  context.save();
  context.globalAlpha = Math.min(1, fallen * 3);
  context.drawImage(sheet, left, top, sourceWidth, sourceHeight * fallen, x - width / 2, foot - height, width, height * fallen);
  context.restore();
}

/* ---- A dish that opens into its ingredients ---- */

/** Seconds for the view to draw back and make room above the dish. The plate never tips or turns. */
const ROOM = 0.6;
/** Seconds for the menu picture to give way to what stays and what lifts. */
const SWAP = 0.35;
/** Seconds one part takes to burst to its place. */
const TRAVEL = 0.85;
/** Seconds a loose bit flies before it is gone. */
const FLIGHT = 0.9;
/** Turns the golden angle: neighbours in the list fly well apart. */
const SPREAD = 2.39996;
const WHOLE: Rect = [0, 0, PICTURE, PICTURE];

/* ---- A fried egg: the raw one above it cracks open ---- */

/** Seconds from the tap to the cracked egg at rest. */
const CRACKED = 1.65;

function drawEgg(context: CanvasRenderingContext2D, sheet: CanvasImageSource, egg: EggCrack, now: number) {
  const [x, y] = egg.at;
  const [width, height] = egg.size;
  // The halves fly apart and settle; the yolk falls with a little weight and stretches on the way.
  const split = burst((now - 0.7) / 0.55);
  const halves = smooth((now - 0.69) / 0.06);
  for (const half of egg.halves) {
    drawPart(context, sheet, half.rect,
      mix(half.closed[0], half.open[0], split), mix(half.closed[1], half.open[1], split),
      half.size[0], half.size[1], halves, half.turn * (1 - split));
  }
  const fall = clamp01((now - 0.74) / 0.45);
  const drop = fall * fall;
  const settle = clamp01((now - 1.19) / 0.2);
  const bounce = Math.sin(settle * Math.PI) * -7;
  const grown = mix(0.6, 1, glide(fall));
  const stretch = 1 + 0.12 * Math.sin(Math.PI * fall);
  const { yolk } = egg;
  // The white below the yolk runs down after it.
  const run = mix(0.7, 1, glide((now - 1.05) / 0.6));
  const [left, top, sourceWidth, sourceHeight] = yolk.rect;
  const wide = yolk.size[0] * grown;
  const tall = yolk.size[1] * grown * stretch;
  const yolkAlpha = smooth((now - 0.72) / 0.08);
  if (yolkAlpha > 0.004) {
    context.save();
    context.globalAlpha = yolkAlpha;
    context.drawImage(sheet, left, top, sourceWidth, sourceHeight * run,
      mix(yolk.closed[0], yolk.open[0], drop) - wide / 2,
      mix(yolk.closed[1], yolk.open[1], drop) + bounce - tall / 2,
      wide, tall * run);
    context.restore();
  }
  // The closed egg: it comes up from the fried one, shakes, shows its crack and gives way to the halves.
  const rise = glide(now / 0.4);
  const closed = smooth(now / 0.18) * (1 - smooth((now - 0.7) / 0.08));
  const shake = now > 0.4 && now < 0.68 ? Math.sin(((now - 0.4) / 0.28) * Math.PI * 4) * 0.08 : 0;
  const size = mix(0.7, 1, rise);
  const lifted = y + (1 - rise) * 110;
  drawPart(context, sheet, egg.whole, x, lifted, width * size, height * size, closed, shake);
  drawPart(context, sheet, egg.cracked, x, lifted, width * size, height * size, closed * smooth((now - 0.52) / 0.06), shake);
}

function crackScene(dish: DishRise, egg: EggCrack): DishScene {
  let now = 0;
  return {
    images: [dish.image, dish.whole],
    labels: [],
    advance(seconds, apart, instant) {
      now = instant ? (apart ? CRACKED : 0) : Math.min(CRACKED, Math.max(0, now + (apart ? seconds : -seconds)));
      return apart ? now < CRACKED : now > 0;
    },
    isWhole: () => now === 0,
    paint(context, pictures, width, height, ratio, shadow) {
      const back = glide(now / ROOM);
      const [frameX, frameY, frameWidth, frameHeight] = dish.frame;
      const rest = PICTURE * 1.04;
      view(context, {
        x: mix(CENTRE, frameX, back), y: mix(CENTRE, frameY, back),
        width: mix(rest, frameWidth, back), height: mix(rest, frameHeight, back),
      }, width, height, ratio);
      softShadow(context, CENTRE, CENTRE + PICTURE * 0.3, PICTURE * 0.5, PICTURE * 0.3, 0.24, shadow);
      // The fried egg stays on its plate the whole time.
      drawPart(context, pictures.get(dish.whole)!, WHOLE, CENTRE, CENTRE, PICTURE, PICTURE);
      // Faint and high on the white, so it never dirties the fried yolk.
      softShadow(context, CENTRE, CENTRE - PICTURE * 0.2, egg.size[0] * 0.42, egg.size[0] * 0.13, 0.16 * smooth(now / 0.5), shadow);
      if (now > 0) drawEgg(context, pictures.get(dish.image)!, egg, now);
      return [];
    },
  };
}

export function riseScene(dish: DishRise): DishScene {
  if (dish.crack) return crackScene(dish, dish.crack);
  const end = Math.max(ROOM, dish.pour ? 1.1 : 0, ...dish.pieces.map(piece => piece.start + TRAVEL * 1.4));
  let now = 0;
  let opening = false;

  return {
    images: [dish.image, dish.plate, dish.whole],
    labels: [...dish.stays.map(({ label }) => label), ...dish.pieces.map(({ label }) => label)],
    advance(seconds, apart, instant) {
      opening = apart && !instant;
      now = instant ? (apart ? end : 0) : Math.min(end, Math.max(0, now + (apart ? seconds : -seconds)));
      return apart ? now < end : now > 0;
    },
    isWhole: () => now === 0,
    paint(context, pictures, width, height, ratio, shadow) {
      const back = glide(now / ROOM);
      const [frameX, frameY, frameWidth, frameHeight] = dish.frame;
      const rest = PICTURE * 1.04;
      const toCanvas = view(context, {
        x: mix(CENTRE, frameX, back), y: mix(CENTRE, frameY, back),
        width: mix(rest, frameWidth, back), height: mix(rest, frameHeight, back),
      }, width, height, ratio);
      const shown = smooth(now / SWAP);
      // What lifts is solid over its place before the picture under it has changed.
      const there = smooth(now / (SWAP * 0.45));

      softShadow(context, CENTRE, CENTRE + PICTURE * 0.3, PICTURE * 0.5, PICTURE * 0.3, 0.24, shadow);
      // Both halves of the change stay near solid, so the plate never looks see-through.
      drawPart(context, pictures.get(dish.whole)!, WHOLE, CENTRE, CENTRE, PICTURE, PICTURE, (1 - shown) * 2);
      drawPart(context, pictures.get(dish.plate)!, WHOLE, CENTRE, CENTRE, PICTURE, PICTURE, shown * 2);

      const sheet = pictures.get(dish.image)!;
      // Roti, egg and kuih rise calmly, and so do the things beside a pour; the rest burst.
      const lively = dish.style === 'layered' || dish.style === 'burst';
      const placed = dish.pieces.map(piece => {
        const done = lively ? burst((now - piece.start) / TRAVEL) : glide((now - piece.start) / (TRAVEL * 1.4));
        const [restX, restY] = piece.rest;
        const grown = mix(piece.restScale, 1, done);
        return { piece, done, x: mix(restX, piece.apart[0], done), y: mix(restY, piece.apart[1], done), width: piece.size[0] * grown, height: piece.size[1] * grown };
      });
      // Each lifted part throws a soft shadow just under itself, so it reads as hovering, not lying.
      for (const { done, x, y, width: wide, height: tall } of placed) {
        softShadow(context, x, y + tall * 0.5, wide * 0.42, wide * 0.14, 0.3 * clamp01(done), shadow);
      }
      if (dish.pour) drawPour(context, sheet, dish.pour, now);
      // Bits fly only on the way out; closing is a quiet settling back.
      if (opening) drawCrumbs(context, sheet, dish, now);
      placed.forEach(({ piece, done, x, y, width: wide, height: tall }, index) => {
        drawPart(context, sheet, piece.rect, x, y, wide, tall, there, lively ? (index % 2 ? -0.5 : 0.5) * (1 - done) : 0);
      });
      const opacity = smooth((now / end - 0.85) / 0.15);
      const zoom = zoomFor({ x: frameX, y: frameY, width: frameWidth, height: frameHeight }, width, height);
      return [
        ...dish.stays.map(({ at: [x, y], half }) => ({ ...toCanvas(x, y), half: half * zoom, opacity })),
        ...dish.pieces.map(({ apart: [x, y], size: [partWidth], labelHalf }) => ({ ...toCanvas(x, y), half: (labelHalf ?? partWidth * 0.4) * zoom, opacity })),
      ];
    },
  };
}

/* ---- A drink shown being made, from one full picture ---- */

/** Seconds from the tap to the full glass. */
const MADE = 5.2;
/** Seconds in which the glass empties and the view draws back, before the first drop falls. */
const EMPTY = 0.6;
/** How long one spot takes to appear, as a share of the whole. */
const EDGE = 0.045;

export function flowScene(flow: DishFlow): DishScene {
  let now = 0;
  let times: Uint8ClampedArray | undefined;
  let cover: HTMLCanvasElement | undefined;
  let layer: HTMLCanvasElement | undefined;
  const [pictureWidth, pictureHeight] = flow.size;
  const [glassLeft, glassTop, glassRight, glassBottom] = flow.glass;
  const glassWidth = (glassRight - glassLeft) * 1.16;
  const glassHeight = (glassBottom - glassTop) * 1.16;

  /** What has appeared by now, laid over the picture. */
  const reveal = (picture: CanvasImageSource, map: CanvasImageSource) => {
    if (!cover || !layer || !times) {
      const { naturalWidth, naturalHeight } = map as HTMLImageElement;
      cover = Object.assign(document.createElement('canvas'), { width: naturalWidth, height: naturalHeight });
      layer = Object.assign(document.createElement('canvas'), { width: pictureWidth, height: pictureHeight });
      const reader = cover.getContext('2d', { willReadFrequently: true })!;
      reader.drawImage(map, 0, 0);
      times = reader.getImageData(0, 0, naturalWidth, naturalHeight).data;
    }
    const mask = cover.getContext('2d', { willReadFrequently: true })!;
    const data = mask.createImageData(cover.width, cover.height);
    const share = (now - EMPTY) / (MADE - EMPTY);
    // One look-up for each of the map's 256 moments.
    const shown = Uint8ClampedArray.from({ length: 256 }, (_, at) => at === 0 ? 255 : 255 * smooth((share * (1 + EDGE) - at / 250) / EDGE));
    for (let spot = 0; spot < times.length; spot += 4) data.data[spot + 3] = shown[times[spot]];
    mask.putImageData(data, 0, 0);
    const paper = layer.getContext('2d')!;
    paper.globalCompositeOperation = 'copy';
    paper.drawImage(picture, 0, 0);
    paper.globalCompositeOperation = 'destination-in';
    paper.imageSmoothingQuality = 'high';
    paper.drawImage(cover, 0, 0, pictureWidth, pictureHeight);
    return layer;
  };

  return {
    images: [flow.picture, flow.map, flow.emptied, flow.whole],
    labels: flow.names.map(({ label }) => label),
    ground: flow.ground,
    advance(seconds, apart, instant) {
      // Putting it together again is quick: nobody waits for a drink to be unmade.
      now = instant ? (apart ? MADE : 0) : Math.min(MADE, Math.max(0, now + (apart ? seconds : -seconds * 6)));
      return apart ? now < MADE : now > 0;
    },
    isWhole: () => now === 0,
    paint(context, pictures, width, height, ratio) {
      const back = glide(now / (EMPTY * 1.6));
      const camera = {
        x: mix((glassLeft + glassRight) / 2, pictureWidth / 2, back), y: mix((glassTop + glassBottom) / 2, pictureHeight / 2, back),
        width: mix(glassWidth, pictureWidth, back), height: mix(glassHeight, pictureHeight, back),
      };
      const toCanvas = view(context, camera, width, height, ratio);
      const picture = pictures.get(flow.picture)!;
      // The menu picture gives way to the glass it was poured from; neither is ever half gone.
      const emptied = smooth(now / EMPTY);
      context.globalAlpha = Math.min(1, emptied * 2);
      if (emptied > 0 && now < MADE) {
        const [left, top, right, bottom] = flow.empty;
        context.drawImage(pictures.get(flow.emptied)!, left, top, right - left, bottom - top);
      }
      if (emptied > 0) context.drawImage(now < MADE ? reveal(picture, pictures.get(flow.map)!) : picture, 0, 0, pictureWidth, pictureHeight);
      context.globalAlpha = Math.min(1, (1 - emptied) * 2);
      const [left, top, side] = flow.served;
      if (emptied < 1) context.drawImage(pictures.get(flow.whole)!, left, top, side, side);
      context.globalAlpha = 1;
      const share = (now - EMPTY) / (MADE - EMPTY);
      return flow.names.map(({ x, y, at }) => ({ ...toCanvas(x, y), half: 0, opacity: smooth((share - at) / 0.05) }));
    },
  };
}

/* ---- A picture with no parts, such as an uploaded photo ---- */

export function wholeScene(src: string): DishScene {
  return {
    images: [src],
    labels: [],
    advance: () => false,
    isWhole: () => true,
    paint(context, pictures, width, height, ratio) {
      const picture = pictures.get(src) as HTMLImageElement;
      const side = Math.max(picture.naturalWidth, picture.naturalHeight);
      view(context, { x: 0, y: 0, width: side * 1.07, height: side * 1.07 }, width, height, ratio);
      drawPart(context, picture, [0, 0, picture.naturalWidth, picture.naturalHeight], 0, 0, picture.naturalWidth, picture.naturalHeight);
      return [];
    },
  };
}
