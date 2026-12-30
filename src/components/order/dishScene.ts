/**
 * Draws one dish on a flat canvas: whole on its plate, or opened into its ingredients, stacked in
 * order above the empty plate. Everything is measured in layout units; the canvas is scaled per frame.
 */
import { CENTRE, PICTURE, TILT, type DishRise, type PartName, type Rect } from './dishRiseLayout';

export interface DishLabel {
  /** The edge of the part its name points at, in canvas CSS pixels. */
  x: number;
  y: number;
  opacity: number;
}

export interface DishScene {
  /** Every picture the dish is drawn from. */
  images: readonly string[];
  /** The named parts, in the order `paint` places them. */
  labels: readonly { name: PartName; side: -1 | 1 }[];
  /** Moves time on by `seconds` towards apart or whole; true while something still moves. */
  advance: (seconds: number, apart: boolean, instant: boolean) => boolean;
  /** True once every part is back in its place. */
  isWhole: () => boolean;
  paint: (context: CanvasRenderingContext2D, pictures: ReadonlyMap<string, CanvasImageSource>, width: number, height: number, ratio: number, shadow: string) => DishLabel[];
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
/** Fast out, then a slight overshoot that settles. */
const rise = (value: number) => {
  const rest = clamp01(value) - 1;
  return 1 + 1.7 * rest ** 3 + 0.7 * rest ** 2;
};

/** The part of the picture in view: its middle and size. */
interface Camera { x: number; y: number; width: number; height: number }

function view(context: CanvasRenderingContext2D, camera: Camera, width: number, height: number, ratio: number) {
  const zoom = Math.min(width / camera.width, height / camera.height);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * (width / 2 - camera.x * zoom), ratio * (height / 2 - camera.y * zoom));
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return (x: number, y: number) => ({ x: width / 2 + (x - camera.x) * zoom, y: height / 2 + (y - camera.y) * zoom });
}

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
  x: number, y: number, width: number, height: number, alpha = 1,
) {
  if (alpha <= 0.004) return;
  context.save();
  context.globalAlpha = Math.min(1, alpha);
  context.drawImage(sheet, left, top, sourceWidth, sourceHeight, x - width / 2, y - height / 2, width, height);
  context.restore();
}

/* ---- A dish that opens into its ingredients ---- */

/** Seconds for the plate to tip and the view to open. */
const LIFT = 0.6;
/** Seconds for the menu picture to give way to the empty plate and its parts. */
const SWAP = 0.24;
/** Seconds one part takes to reach its place. */
const TRAVEL = 0.8;
const RETURN_SPEED = 1.25;
const WHOLE: Rect = [0, 0, PICTURE, PICTURE];

export function riseScene(dish: DishRise): DishScene {
  const end = Math.max(LIFT, ...dish.pieces.map(piece => piece.start + TRAVEL));
  let now = 0;

  return {
    images: [dish.image, dish.plate, dish.whole],
    labels: dish.pieces.map(({ label, side }) => ({ name: label, side })),
    advance(seconds, apart, instant) {
      now = instant ? (apart ? end : 0) : Math.min(end, Math.max(0, now + (apart ? seconds : -seconds * RETURN_SPEED)));
      return apart ? now < end : now > 0;
    },
    isWhole: () => now === 0,
    paint(context, pictures, width, height, ratio, shadow) {
      const up = smooth(now / LIFT);
      const [frameX, frameY, frameWidth, frameHeight] = dish.frame;
      const rest = PICTURE * 1.04;
      const toCanvas = view(context, {
        x: mix(CENTRE, frameX, up), y: mix(CENTRE, frameY, up),
        width: mix(rest, frameWidth, up), height: mix(rest, frameHeight, up),
      }, width, height, ratio);
      // The parts lie flat with the plate, so every height and place flattens with it.
      const flat = mix(1, TILT, up);
      const onPlate = (y: number) => CENTRE + (y - CENTRE) * flat;
      const shown = smooth(now / SWAP);

      softShadow(context, CENTRE, onPlate(CENTRE + PICTURE * 0.3), PICTURE * 0.5, mix(PICTURE * 0.34, 90, up), mix(0.26, 0.22, up), shadow);
      // Both halves of the change stay near solid, so the plate never looks see-through.
      drawPart(context, pictures.get(dish.whole)!, WHOLE, CENTRE, CENTRE, PICTURE, PICTURE * flat, (1 - shown) * 2);
      drawPart(context, pictures.get(dish.plate)!, WHOLE, CENTRE, CENTRE, PICTURE, PICTURE * flat, shown * 2);

      const sheet = pictures.get(dish.image)!;
      for (const piece of dish.pieces) {
        const progress = clamp01((now - piece.start) / TRAVEL);
        const risen = progress === 0 ? 0 : rise(progress);
        const done = clamp01(risen);
        const [restX, restY] = piece.rest;
        const x = mix(restX, piece.apart[0], smooth(risen));
        const y = restY + (piece.apart[1] - restY) * risen;
        const grown = mix(0.72, 1, done);
        drawPart(context, sheet, piece.rect, x, onPlate(y), piece.size[0] * grown, piece.size[1] * grown * mix(flat, 1, done), shown);
      }
      const opacity = smooth((now / end - 0.85) / 0.15);
      return dish.pieces.map(({ apart: [x, y], size: [partWidth], side }) => ({ ...toCanvas(x + side * partWidth / 2, onPlate(y)), opacity }));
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
