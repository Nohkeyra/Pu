/**
 * Draws one dish on a flat canvas: whole on its plate, or with its parts out above it.
 * Everything is measured in picture pixels; the canvas is scaled once per frame.
 */
import type { DishRise, Rect } from './dishRiseLayout';
import { DISH_SOURCE_SIZE, type ExplodedDishLayout } from './explodedDishLayout';

export interface DishLabel {
  /** Where the name of part `index` belongs, in canvas CSS pixels. */
  x: number;
  y: number;
  opacity: number;
}

export interface DishScene {
  image: string;
  /** Moves time on by `seconds` towards apart or whole; true while something still moves. */
  advance: (seconds: number, apart: boolean, instant: boolean) => boolean;
  /** True once every part is back in its place. */
  isWhole: () => boolean;
  paint: (context: CanvasRenderingContext2D, sheet: CanvasImageSource & { width: number; height: number }, width: number, height: number, ratio: number, shadow: string) => DishLabel[];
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

/* ---- A dish whose plate stays whole while its ingredients rise out of it ---- */

/** Seconds for the plate to tip from the top view to the angled one. */
const LIFT = 0.6;
const RETURN_SPEED = 1.25;
const SPARK_SECONDS = 0.6;
const SPARKS = Array.from({ length: 16 }, (_, index) => {
  const random = (salt: number) => Math.abs((Math.sin(index * 91.7 + salt * 17.3) * 43758.5453) % 1);
  return { x: 260 + random(1) * 700, y: -60 + random(2) * 380, size: 10 + random(3) * 16, at: 1.35 + random(4) * 0.55, climb: 20 + random(5) * 45 };
});

export function riseScene(dish: DishRise): DishScene {
  const end = Math.max(...dish.pieces.map(piece => piece.start + piece.seconds), ...SPARKS.map(spark => spark.at + SPARK_SECONDS));
  const pickles = dish.pieces.map((piece, index) => ({ piece, index })).filter(({ piece }) => piece.group === 'pickle');
  const others = dish.pieces.map((piece, index) => ({ piece, index })).filter(({ piece }) => piece.group !== 'pickle');
  const [centreX, centreY] = dish.centre;
  let now = 0;

  return {
    image: dish.image,
    advance(seconds, apart, instant) {
      now = instant ? (apart ? end : 0) : Math.min(end, Math.max(0, now + (apart ? seconds : -seconds * RETURN_SPEED)));
      return apart ? now < end : now > 0;
    },
    isWhole: () => now === 0,
    paint(context, sheet, width, height, ratio, shadow) {
      const lift = clamp01(now / LIFT);
      const up = smooth(lift);
      const [frameX, frameY, frameWidth, frameHeight] = dish.frame;
      const rest = dish.plateWidth * 1.07;
      view(context, {
        x: mix(centreX, frameX, up), y: mix(centreY, frameY, up),
        width: mix(rest, frameWidth, up), height: mix(rest, frameHeight, up),
      }, width, height, ratio);
      // Seen from above the plate is nearly round; tipping it shortens it into the angled picture.
      // The angled picture takes over in the middle of the tip, quickly, so the two are barely seen together.
      const shown = smooth((lift - 0.4) / 0.2);
      const stretch = mix(1.5, 1, up);
      const place = (rect: Rect, x: number, y: number, w: number, h: number, alpha: number, angle = 0) =>
        drawPart(context, sheet, rect, x, centreY + (y - centreY) * stretch, w, h, alpha, angle);

      softShadow(context, centreX + 20 * up, centreY + mix(dish.plateWidth * 0.035, 215, up),
        dish.plateWidth * mix(0.54, 0.5, up), mix(dish.plateWidth * 0.54, 95, up), mix(0.3, 0.24, up), shadow);

      const grow = dish.plateWidth / dish.top.width;
      const squash = mix(1, 0.6, up);
      const [, , topWidth, topHeight] = dish.rects.top;
      drawPart(context, sheet, dish.rects.top,
        centreX + (topWidth / 2 - dish.top.centre[0]) * grow, centreY + (topHeight / 2 - dish.top.centre[1]) * grow * squash,
        topWidth * grow, topHeight * grow * squash, 1 - smooth((lift - 0.5) / 0.15));
      place(dish.rects.plate, centreX, centreY, dish.rects.plate[2], dish.rects.plate[3] * stretch, shown);

      const drawPiece = (index: number) => {
        const piece = dish.pieces[index];
        const progress = clamp01((now - piece.start) / piece.seconds);
        const risen = progress === 0 ? 0 : rise(progress);
        const [restX, restY] = piece.rest;
        // A swirl on the way up, so the pieces do not climb on straight lines.
        const swirl = Math.sin(Math.PI * clamp01(risen)) * (index % 2 ? 34 : -34);
        const x = restX + (piece.apart[0] - restX) * smooth(risen) + swirl;
        const y = restY + (piece.apart[1] - restY) * risen;
        // Spices lie on the rice all along; the rest comes up from inside it or from the bowl.
        const grown = piece.group === 'spice' ? 1 : 0.55 + 0.45 * clamp01(risen * 1.6);
        const alpha = piece.group === 'spice' ? shown : shown * clamp01(risen * (piece.group === 'veg' ? 4 : 6));
        place(piece.rect, x, y, piece.size[0] * grown, piece.size[1] * grown, alpha, piece.turn * (1 - clamp01(risen)));
      };

      for (const { piece } of others) {
        const progress = clamp01((now - piece.start) / piece.seconds);
        const risen = progress === 0 ? 0 : clamp01(rise(progress));
        const [restX, restY] = piece.rest;
        const x = restX + 10 + (piece.apart[0] - restX) * smooth(risen) * 0.35;
        place(dish.rects.shade, x, restY + 12, piece.size[0] * 0.95, piece.size[1] * 0.5,
          shown * clamp01(risen * 3) * (1 - 0.55 * risen) * 0.55);
      }
      pickles.forEach(({ index }) => drawPiece(index));
      place(dish.rects.front, dish.front[0], dish.front[1], dish.rects.front[2], dish.rects.front[3] * stretch, shown);
      others.forEach(({ index }) => drawPiece(index));
      for (const spark of SPARKS) {
        const age = clamp01((now - spark.at) / SPARK_SECONDS);
        place(dish.rects.spark, spark.x, spark.y - spark.climb * age, spark.size, spark.size, Math.sin(Math.PI * age) * 0.9);
      }
      return [];
    },
  };
}

/* ---- A dish that comes apart into pieces, then goes back ---- */

/** Layout units (about 3.4 x 2.9 of them) per picture pixel once the dish is apart. */
const APART_UNIT = 0.00455;
const APART_VIEW = { width: 3.55 / APART_UNIT, height: 3 / APART_UNIT };
// Out: a loose spring that passes its mark once. Back: stiffer, without overshoot.
const BURST = { stiffness: 95, damping: 14.5, stagger: 0.035 };
const RETURN = { stiffness: 210, damping: 29, stagger: 0.012 };
const SPIN = 1.5;
const MIDDLE = DISH_SOURCE_SIZE / 2;

export function burstScene(layout: ExplodedDishLayout): DishScene {
  const springs = layout.parts.map(() => ({ at: 0, speed: 0 }));
  let heading = false;
  let since = 0;

  return {
    image: layout.image,
    advance(seconds, apart, instant) {
      if (apart !== heading) { heading = apart; since = 0; }
      since += seconds;
      const goal = apart ? 1 : 0;
      const { stiffness, damping, stagger } = apart ? BURST : RETURN;
      let moving = false;
      springs.forEach((spring, index) => {
        if (instant) { spring.at = goal; spring.speed = 0; return; }
        if (since >= index * stagger) {
          for (let step = 0; step < 6; step++) {
            spring.speed += ((goal - spring.at) * stiffness - spring.speed * damping) * seconds / 6;
            spring.at += spring.speed * seconds / 6;
          }
          if (Math.abs(goal - spring.at) < 0.002 && Math.abs(spring.speed) < 0.02) { spring.at = goal; spring.speed = 0; }
        }
        moving ||= spring.at !== goal;
      });
      return moving;
    },
    isWhole: () => springs.every(spring => spring.at === 0),
    paint(context, sheet, width, height, ratio, shadow) {
      const furthest = clamp01(Math.max(0, ...springs.map(spring => spring.at)));
      const open = smooth(furthest);
      const rest = DISH_SOURCE_SIZE * 1.07;
      const toCanvas = view(context, {
        x: MIDDLE, y: MIDDLE, width: mix(rest, APART_VIEW.width, open), height: mix(rest, APART_VIEW.height, open),
      }, width, height, ratio);
      if (!layout.whole) softShadow(context, MIDDLE, mix(MIDDLE + 24, MIDDLE + 250, open), 270, mix(270, 60, open), mix(0.28, 0.2, open), shadow);

      const shown = smooth((Math.min(...springs.map(spring => spring.at)) - 0.82) / 0.16);
      return layout.parts.map(({ uv: [left, top, right, bottom], size, plated, apart: [x, y, scale, turn] }, index) => {
        const t = springs[index].at;
        const inner = 1 - t;
        const toX = MIDDLE + x / APART_UNIT;
        const toY = MIDDLE - y / APART_UNIT;
        // Up first, then outwards.
        const overX = MIDDLE + (plated[0] - MIDDLE) * 0.6;
        const overY = MIDDLE - 230;
        const spin = (index % 2 ? SPIN : -SPIN) * (index ? 1 : 0.25) * t * inner;
        drawPart(context, sheet,
          [left * sheet.width, top * sheet.height, (right - left) * sheet.width, (bottom - top) * sheet.height],
          plated[0] * inner * inner + overX * 2 * inner * t + toX * t * t,
          plated[1] * inner * inner + overY * 2 * inner * t + toY * t * t,
          size[0] * mix(1, scale, t), size[1] * mix(1, scale, t), 1, turn * clamp01(t) - spin);
        return { ...toCanvas(toX, toY + size[1] * scale / 2), opacity: shown };
      });
    },
  };
}
