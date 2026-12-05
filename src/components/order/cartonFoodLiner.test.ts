import { describe, expect, it } from 'vitest';
import { LINER_RGB, dressPlateAsLiner, findPlateEllipse, linerWeight } from './cartonFoodLiner';

const SIZE = 100;
const WHITE = [250, 248, 244] as const;
const PLATE = [229, 214, 196] as const;
const ORANGE_RIM = [208, 109, 17] as const;

/** A plate ellipse (rx 40, ry 30) filled with plate glaze and a white centre, on transparency. */
function drawDish(centre: readonly number[] = WHITE) {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const rho = Math.hypot((x + 0.5 - 50) / 40, (y + 0.5 - 50) / 30);
      if (rho > 1) continue;
      const colour = rho < 0.4 ? centre : rho > 0.95 ? ORANGE_RIM : PLATE;
      rgba.set([...colour, 255], (y * SIZE + x) * 4);
    }
  }
  return rgba;
}

const pixel = (rgba: Uint8ClampedArray, x: number, y: number) => Array.from(rgba.subarray((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4));

describe('carton food liner', () => {
  it('fits the plate ellipse from opaque pixels', () => {
    expect(findPlateEllipse(drawDish(), SIZE, SIZE)).toEqual({ cx: 50, cy: 50, rx: 40, ry: 30 });
    expect(findPlateEllipse(new Uint8ClampedArray(16), 2, 2)).toBeNull();
  });

  it('keeps white food in the middle of the dish untouched', () => {
    const rgba = drawDish();
    const plate = findPlateEllipse(rgba, SIZE, SIZE)!;
    dressPlateAsLiner(rgba, SIZE, SIZE, plate);
    expect(pixel(rgba, 50, 50)).toEqual([...WHITE, 255]);
    // White in the centre is never weighed as liner, whatever its colour.
    expect(linerWeight(0.3, ...WHITE, 255)).toBe(0);
  });

  it('repaints the plate ring, the painted rim and the transparent corners as liner', () => {
    const rgba = drawDish();
    dressPlateAsLiner(rgba, SIZE, SIZE, findPlateEllipse(rgba, SIZE, SIZE)!);
    const near = (actual: number[]) => actual.slice(0, 3).forEach((value, channel) => {
      expect(Math.abs(value - LINER_RGB[channel])).toBeLessThanOrEqual(LINER_RGB[channel] * 0.16 + 1);
    });
    near(pixel(rgba, 50 + 37, 50)); // plate glaze at rho ≈ 0.93
    near(pixel(rgba, 50 + 39, 50)); // orange rim
    near(pixel(rgba, 0, 0)); // outside the plate
    expect(pixel(rgba, 0, 0)[3]).toBe(255);
  });

  it('keeps coloured food that reaches into the ring', () => {
    // Saturated food (for example sambal) inside the ring band is not plate glaze.
    expect(linerWeight(0.85, 190, 40, 30, 255)).toBe(0);
    expect(linerWeight(0.85, ...PLATE, 255)).toBeGreaterThan(0.7);
  });

  it('raises a mound under the food and none under the liner', () => {
    const rgba = drawDish([200, 120, 60]);
    const mound = dressPlateAsLiner(rgba, SIZE, SIZE, findPlateEllipse(rgba, SIZE, SIZE)!);
    expect(mound[50 * SIZE + 50]).toBeGreaterThan(0.9);
    expect(mound[0]).toBe(0);
    expect(mound[50 * SIZE + 50]).toBeGreaterThan(mound[50 * SIZE + 80]);
  });
});
