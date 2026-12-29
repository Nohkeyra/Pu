import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dishRiseLayout } from './dishRiseLayout';

const cutouts = readdirSync('public/assets/dishes/cutouts').filter(file => file.endsWith('.webp'));

describe('dishRiseLayout', () => {
  it.each(cutouts)('raises the parts of %s inside the frame, from art that exists', file => {
    const dish = dishRiseLayout(`/assets/dishes/cutouts/${file}?v=2`)!;
    for (const src of [dish.image, dish.plate.src, dish.whole.src, dish.front?.src ?? dish.image, dish.shade?.src ?? dish.image]) {
      expect(existsSync(`public${src}`), src).toBe(true);
    }
    const [sheetWidth, sheetHeight] = dish.sheet;
    const [x, y, width, height] = dish.frame;
    expect(dish.pieces.some(piece => piece.group !== 'base')).toBe(true);
    for (const { rect: [left, top, w, h], size, apart, rest, scale, group } of dish.pieces) {
      expect(left + w).toBeLessThanOrEqual(sheetWidth);
      expect(top + h).toBeLessThanOrEqual(sheetHeight);
      if (group === 'base') {
        expect(apart).toEqual(rest);
        continue;
      }
      expect(Math.abs(apart[0] - x) + size[0] * scale / 2).toBeLessThanOrEqual(width / 2 + 1);
      // The plate flattens about its middle, taking the places with it.
      const risen = dish.centre[1] + (apart[1] - dish.centre[1]) * (dish.tilt ?? 1);
      expect(Math.abs(risen - y) + size[1] * scale / 2).toBeLessThanOrEqual(height / 2 + 1);
    }
  });

  it('keeps the briyani acar over its own bowl, to the right of everything else', () => {
    const dish = dishRiseLayout('/assets/dishes/cutouts/nasi_briyani.webp')!;
    const [pickles, others] = [true, false].map(acar => dish.pieces.filter(piece => (piece.group === 'pickle') === acar));
    expect(Math.min(...pickles.map(piece => piece.apart[0]))).toBeGreaterThan(Math.max(...others.map(piece => piece.apart[0])));
    for (const { apart: [x] } of pickles) expect(Math.abs(x - dish.front!.at[0])).toBeLessThanOrEqual(160);
    for (const { rest, apart } of pickles) expect(rest[1] - apart[1]).toBeGreaterThan(300);
  });

  it('names the parts of Nasi Lemak only', () => {
    const names = (file: string) => dishRiseLayout(`/assets/dishes/cutouts/${file}.webp`)!.pieces.flatMap(({ label }) => label ?? []);
    expect(new Set(names('nasi_lemak_biasa')).size).toBe(6);
    expect(names('nasi_lemak_ayam_goreng')).toContain('dish_part_chicken');
    expect(names('bihun_goreng')).toEqual([]);
  });

  it.each(['https://example.com/photo.webp', '/assets/dishes/cutouts/constructor.webp'])('has nothing to take out of %s', picture => {
    expect(dishRiseLayout(picture)).toBeUndefined();
  });
});
