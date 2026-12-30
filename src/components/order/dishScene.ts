/**
 * Draws one dish on a flat canvas: whole on its plate, or opened, its ingredients hovering low
 * over the plate. Everything is measured in layout units; the canvas is scaled per frame.
 */
import { CENTRE, PICTURE, type DishRise, type PartName, type Rect } from './dishRiseLayout';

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

export function riseScene(dish: DishRise): DishScene {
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
        ...dish.pieces.map(({ apart: [x, y], size: [partWidth] }) => ({ ...toCanvas(x, y), half: partWidth * zoom * 0.4, opacity })),
      ];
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
