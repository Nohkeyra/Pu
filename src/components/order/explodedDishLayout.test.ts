import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { explodedDishLayout } from './explodedDishLayout';

const cutouts = readdirSync('public/assets/dishes/cutouts').filter(file => file.endsWith('.webp'));

describe('explodedDishLayout', () => {
  it.each(cutouts)('cuts %s into pieces that lie inside their picture and the view', file => {
    const { image, parts, whole } = explodedDishLayout(`/assets/dishes/cutouts/${file}?v=2`);
    expect(whole).toBe(false);
    expect(existsSync(`public${image}`)).toBe(true);
    expect(parts.length).toBeGreaterThan(1);
    for (const { uv: [left, top, right, bottom], apart: [x, y] } of parts) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(1);
      expect(bottom).toBeLessThanOrEqual(1);
      expect(Math.abs(x)).toBeLessThan(1.75);
      expect(Math.abs(y)).toBeLessThan(1.45);
    }
  });

  it('names the pieces of Nasi Lemak only', () => {
    const names = (file: string) => explodedDishLayout(`/assets/dishes/cutouts/${file}.webp`).parts.flatMap(({ label }) => label ?? []);
    expect(new Set(names('nasi_lemak_biasa')).size).toBe(7);
    expect(names('nasi_lemak_ayam_goreng')).toContain('dish_part_chicken');
    expect(names('bihun_goreng')).toEqual([]);
  });

  it.each(['https://example.com/photo.webp', '/assets/dishes/cutouts/constructor.webp'])('takes %s out whole', image => {
    expect(explodedDishLayout(image)).toMatchObject({ image, whole: true });
  });
});
