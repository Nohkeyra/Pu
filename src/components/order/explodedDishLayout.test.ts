import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { explodedDishParts } from './explodedDishLayout';

describe('explodedDishParts', () => {
  it('uses the cut pieces for Nasi Lemak Biasa, and every piece exists', () => {
    const parts = explodedDishParts('/assets/dishes/cutouts/nasi_lemak_biasa.webp?v=2');
    expect(new Set(parts.flatMap(({ label }) => label ?? [])).size).toBe(7);
    for (const { image } of parts) expect(existsSync(`public${image}`)).toBe(true);
  });

  it.each([
    '/assets/dishes/cutouts/nasi_lemak_ayam_goreng.webp',
    'https://example.com/nasi_lemak_biasa.webp',
  ])('lifts %s out whole, because it is not cut into pieces', image => {
    expect(explodedDishParts(image)).toEqual([expect.objectContaining({ image, apart: [0, 0, 1, 0] })]);
  });
});
