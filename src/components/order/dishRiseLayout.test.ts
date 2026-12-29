import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dishRiseLayout } from './dishRiseLayout';

describe('dishRiseLayout', () => {
  const dish = dishRiseLayout('/assets/dishes/cutouts/nasi_briyani.webp?v=2')!;

  it('keeps every layer inside the sheet and every risen piece inside the frame', () => {
    expect(existsSync(`public${dish.image}`)).toBe(true);
    const [sheetWidth, sheetHeight] = dish.sheet;
    for (const [left, top, width, height] of [...Object.values(dish.rects), ...dish.pieces.map(piece => piece.rect)]) {
      expect(left + width).toBeLessThanOrEqual(sheetWidth);
      expect(top + height).toBeLessThanOrEqual(sheetHeight);
    }
    const [x, y, width, height] = dish.frame;
    for (const { apart: [apartX, apartY], size } of dish.pieces) {
      expect(Math.abs(apartX - x) + size[0] / 2).toBeLessThanOrEqual(width / 2);
      expect(Math.abs(apartY - y) + size[1] / 2).toBeLessThanOrEqual(height / 2);
    }
  });

  it('lets the pickles climb from their bowl, to the right of the spices', () => {
    const [pickles, others] = [true, false].map(acar => dish.pieces.filter(piece => (piece.group === 'pickle') === acar));
    expect(Math.min(...pickles.map(piece => piece.apart[0]))).toBeGreaterThan(Math.max(...others.map(piece => piece.apart[0])));
    // They leave the bowl low down (its rim is near y 455) and end as a spiral above.
    for (const { rest, apart } of pickles) expect(rest[1] - apart[1]).toBeGreaterThan(100);
  });

  it('is only for dishes that have the art', () => {
    expect(dishRiseLayout('/assets/dishes/cutouts/nasi_lemak_biasa.webp')).toBeUndefined();
    expect(dishRiseLayout('/assets/dishes/cutouts/constructor.webp')).toBeUndefined();
  });
});
