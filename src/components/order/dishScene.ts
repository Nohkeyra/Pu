/**
 * Draws one dish on a flat canvas: whole on its plate, or with its parts risen above it.
 * Everything is measured in layout units; the canvas is scaled once per frame.
 */
import type { Art, DishRise, PartLabel, Rect } from './dishRiseLayout';

export interface DishLabel {
  /** Where a part's name belongs, in canvas CSS pixels. */
  x: number;
  y: number;
  opacity: number;
}

export interface DishScene {
  /** Every picture the dish is drawn from. */
  images: readonly string[];
  /** Names of the parts that have one, in the order `paint` places them. */
  labels: readonly PartLabel[];
  /** Moves time on by `seconds` towards apart or whole; true while something still moves. */
  advance: (seconds: number, apart: boolean, instant: boolean) => boolean;
  /** True once every part is back in its place. */
  isWhole: () => boolean;
  paint: (context: CanvasRenderingContext2D, pictures: ReadonlyMap<string, CanvasImageSource>, width: number, height: number, ratio: number, shadow: string) => DishLabel[];
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
/** Fast out, then one soft overshoot. */
const rise = (value: number) => {
  const rest = clamp01(value) - 1;
  return 1 + 2.1 * rest ** 3 + 1.1 * rest ** 2;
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
  x: number, y: number, width: number, height: number, alpha = 1, angle = 0,
) {
  if (alpha <= 0.004) return;
  context.save();
  context.globalAlpha = Math.min(1, alpha);
  context.translate(x, y);
  if (angle) context.rotate(angle);
  context.drawImage(sheet, left, top, sourceWidth, sourceHeight, -width / 2, -height / 2, width, height);
  context.restore();
}

/* ---- A dish whose plate stays while its parts rise out of it ---- */

/** Seconds for the plate to tip from the top view to the angled one. */
const LIFT = 0.6;
const RETURN_SPEED = 1.25;
const SPARK_SECONDS = 0.6;
const SPARKS = Array.from({ length: 16 }, (_, index) => {
  const random = (salt: number) => Math.abs((Math.sin(index * 91.7 + salt * 17.3) * 43758.5453) % 1);
  return { x: 260 + random(1) * 700, y: -170 + random(2) * 450, size: 10 + random(3) * 16, at: 1.35 + random(4) * 0.55, climb: 20 + random(5) * 45 };
});

export function riseScene(dish: DishRise): DishScene {
  const sparks = dish.spark ? SPARKS : [];
  const end = Math.max(LIFT, ...dish.pieces.map(piece => (piece.group === 'base' ? 0 : piece.start + piece.seconds)),
    ...sparks.map(spark => spark.at + SPARK_SECONDS));
  const all = dish.pieces.map((piece, index) => ({ piece, index }));
  const under = all.filter(({ piece }) => piece.group === 'base' || piece.group === 'pickle');
  const over = all.filter(({ piece }) => piece.group !== 'base' && piece.group !== 'pickle');
  const named = all.filter(({ piece }) => piece.label);
  const [centreX, centreY] = dish.centre;
  let now = 0;

  return {
    images: [...new Set([dish.image, dish.plate.src, dish.whole.src, dish.front?.src, dish.shade?.src, dish.spark?.src]
      .filter((src): src is string => Boolean(src)))],
    labels: named.map(({ piece }) => piece.label!),
    advance(seconds, apart, instant) {
      now = instant ? (apart ? end : 0) : Math.min(end, Math.max(0, now + (apart ? seconds : -seconds * RETURN_SPEED)));
      return apart ? now < end : now > 0;
    },
    isWhole: () => now === 0,
    paint(context, pictures, width, height, ratio, shadow) {
      const lift = clamp01(now / LIFT);
      const up = smooth(lift);
      const [frameX, frameY, frameWidth, frameHeight] = dish.frame;
      const rest = dish.plateWidth * 1.07;
      const toCanvas = view(context, {
        x: mix(centreX, frameX, up), y: mix(centreY, frameY, up),
        width: mix(rest, frameWidth, up), height: mix(rest, frameHeight, up),
      }, width, height, ratio);
      // A dish cut from its own picture changes over unseen as it starts: at rest the parts lie exactly
      // where they were cut. The clip dish was drawn from above, so it tips and fades across.
      const { tilt } = dish;
      const still = tilt !== undefined;
      const shown = still ? Number(now > 0) : smooth((lift - 0.4) / 0.2);
      const gone = still ? shown : smooth((lift - 0.5) / 0.15);
      const flat = mix(1, tilt ?? 0.6, up);
      // Seen from above a plate is nearly round; tipping it shortens it into the angled picture.
      const stretch = still ? flat : mix(1.5, 1, up);
      const draw = (art: Art, x: number, y: number, w: number, h: number, alpha: number, angle = 0) =>
        drawPart(context, pictures.get(art.src)!, art.rect, x, y, w, h, alpha, angle);
      const place = (art: Art, x: number, y: number, w: number, h: number, alpha: number, angle = 0) =>
        draw(art, x, centreY + (y - centreY) * stretch, w, h, alpha, angle);

      softShadow(context, centreX + 20 * up, centreY + mix(dish.plateWidth * 0.035, dish.foot, up),
        dish.plateWidth * mix(0.54, 0.5, up), mix(dish.plateWidth * 0.54, 95, up), mix(0.3, 0.24, up), shadow);

      const grow = dish.plateWidth / dish.top.width;
      const [, , wholeWidth, wholeHeight] = dish.whole.rect;
      draw(dish.whole, centreX + (wholeWidth / 2 - dish.top.centre[0]) * grow, centreY + (wholeHeight / 2 - dish.top.centre[1]) * grow * flat,
        wholeWidth * grow, wholeHeight * grow * flat, 1 - gone);
      place(dish.plate, centreX, centreY, dish.plate.rect[2], dish.plate.rect[3] * stretch, shown);

      const progressOf = (index: number) => {
        const piece = dish.pieces[index];
        return piece.group === 'base' ? 0 : clamp01((now - piece.start) / piece.seconds);
      };
      const drawPiece = (index: number) => {
        const piece = dish.pieces[index];
        const progress = progressOf(index);
        const risen = progress === 0 ? 0 : rise(progress);
        const done = clamp01(risen);
        const [restX, restY] = piece.rest;
        // A swirl on the way up, so the pieces do not climb on straight lines.
        const swirl = Math.sin(Math.PI * done) * (index % 2 ? 1 : -1) * (still ? 18 : 34);
        const x = restX + (piece.apart[0] - restX) * smooth(risen) + swirl;
        const y = restY + (piece.apart[1] - restY) * risen;
        const hidden = piece.group === 'veg' || piece.group === 'pickle';
        // What was hidden grows as it comes up; a part lifted off the plate only takes its risen size.
        const grown = hidden ? 0.55 + 0.45 * clamp01(risen * 1.6) : mix(1, piece.scale, done);
        const alpha = hidden ? shown * clamp01(risen * (piece.group === 'veg' ? 4 : 6)) : shown;
        // The clip's spices straighten as they rise; a part that matched the picture tilts as it leaves it.
        const angle = piece.turn * (piece.group === 'top' ? done : 1 - done);
        // Until it leaves, a part lies as flat as the plate under it.
        const lies = still ? mix(flat, 1, done) : 1;
        place({ src: dish.image, rect: piece.rect }, x, y, piece.size[0] * grown, piece.size[1] * grown * lies, alpha, angle);
      };

      if (dish.shade) {
        for (const { piece, index } of over) {
          const progress = progressOf(index);
          const risen = progress === 0 ? 0 : clamp01(rise(progress));
          const [restX, restY] = piece.rest;
          place(dish.shade, restX + 10 + (piece.apart[0] - restX) * smooth(risen) * 0.35, restY + 12, piece.size[0] * 0.95, piece.size[1] * 0.5,
            shown * clamp01(risen * 3) * (1 - 0.55 * risen) * 0.55);
        }
      }
      under.forEach(({ index }) => drawPiece(index));
      if (dish.front) {
        place(dish.front, dish.front.at[0], dish.front.at[1], dish.front.rect[2], dish.front.rect[3] * stretch, shown);
      }
      over.forEach(({ index }) => drawPiece(index));
      for (const spark of sparks) {
        const age = clamp01((now - spark.at) / SPARK_SECONDS);
        place(dish.spark!, spark.x, spark.y - spark.climb * age, spark.size, spark.size, Math.sin(Math.PI * age) * 0.9);
      }
      const opacity = smooth((now / end - 0.85) / 0.15);
      return named.map(({ piece }) => {
        const scale = piece.group === 'base' ? 1 : piece.scale;
        const foot = centreY + (piece.apart[1] - centreY) * stretch + piece.size[1] * scale / 2;
        return { ...toCanvas(piece.apart[0], foot), opacity };
      });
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
