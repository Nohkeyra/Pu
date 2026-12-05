// Dish illustrations show food on a round plate. Inside the kraft carton, the
// plate's outer ring is repainted as a greaseproof liner. The ring is found by
// position (an ellipse fitted to the illustration's opaque area), not by
// colour alone, so white rice or egg in the middle of the dish is untouched.

export interface PlateEllipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** Greaseproof liner tone, a warm off-white that still reads against kraft. */
export const LINER_RGB: readonly [number, number, number] = [224, 203, 168];

/** Normalised plate radius where the liner starts (only on plate-coloured pixels). */
export const RING_INNER = 0.72;
/** Normalised plate radius where plate-coloured pixels are fully liner. */
export const RING_OUTER = 0.88;
/** The plate's painted outer rim is replaced whatever its colour. */
export const RIM_START = 0.93;
export const RIM_END = 0.97;

const OPAQUE = 128;

function smoothstep(value: number, edge0: number, edge1: number) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Fits an axis-aligned ellipse to the opaque pixels of RGBA data; null when there are none. */
export function findPlateEllipse(rgba: ArrayLike<number>, width: number, height: number): PlateEllipse | null {
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] < OPAQUE) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { cx: (minX + maxX + 1) / 2, cy: (minY + maxY + 1) / 2, rx: (maxX - minX + 1) / 2, ry: (maxY - minY + 1) / 2 };
}

/** How much of a pixel at this normalised radius and colour becomes liner (0..1). */
export function linerWeight(rho: number, r: number, g: number, b: number, alpha: number) {
  if (alpha < OPAQUE) return 1;
  const light = (r + g + b) / 3;
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  // Plate glaze is light and nearly neutral; food in the ring keeps its colour.
  const plate = smoothstep(light, 165, 200) * (1 - smoothstep(chroma, 45, 75));
  return Math.max(smoothstep(rho, RIM_START, RIM_END), smoothstep(rho, RING_INNER, RING_OUTER) * plate);
}

/**
 * Repaints the plate ring of RGBA pixel data as liner, in place, and returns a
 * per-pixel food mound (0..1, highest in the middle of the food) for relief.
 */
export function dressPlateAsLiner(
  rgba: Uint8ClampedArray, width: number, height: number, plate: PlateEllipse,
): Float32Array {
  const mound = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const dy = (y + 0.5 - plate.cy) / plate.ry;
    for (let x = 0; x < width; x++) {
      const dx = (x + 0.5 - plate.cx) / plate.rx;
      const rho = Math.sqrt(dx * dx + dy * dy);
      const index = (y * width + x) * 4;
      const alpha = rgba[index + 3];
      const weight = linerWeight(rho, rgba[index], rgba[index + 1], rgba[index + 2], alpha);
      mound[y * width + x] = (1 - weight) * (1 - smoothstep(rho, 0.3, 0.95));
      if (weight === 0) continue;
      const opaque = alpha >= OPAQUE;
      const light = opaque ? (rgba[index] + rgba[index + 1] + rgba[index + 2]) / 765 : 1;
      for (let channel = 0; channel < 3; channel++) {
        // Keep some of the original light so the paper still shows soft folds.
        const tinted = LINER_RGB[channel] * (0.84 + 0.16 * light);
        const original = opaque ? rgba[index + channel] : tinted;
        rgba[index + channel] = original + (tinted - original) * weight;
      }
      rgba[index + 3] = 255;
    }
  }
  return mound;
}
