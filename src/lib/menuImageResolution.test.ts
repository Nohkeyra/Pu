import { describe, expect, it } from 'vitest';
import { DEFAULT_MENU_ITEMS, MENU_ITEMS } from '../constants/menu';
import { getMenuCutoutImage, isMenuCutoutImage } from '../constants/menuImages';
import { getAssetUrl, resolveDishImage } from './utils';

describe('menu illustration identity', () => {
  it('keeps visually different tea and rice recipes separate in fallback resolution', () => {
    const tea = resolveDishImage({ id: 'teh_o', nameBm: 'Teh O', category: 'drinks' });
    const milkTea = resolveDishImage({ id: 'teh_tarik', nameBm: 'Teh Tarik', category: 'drinks' });
    expect(tea).toBe('/assets/drinks/cutouts/teh_o.webp');
    expect(milkTea).toBe('/assets/drinks/cutouts/teh_tarik.webp');
    expect(resolveDishImage({ id: 'nasi_minyak', nameBm: 'Nasi Minyak' }))
      .toBe('/assets/dishes/cutouts/nasi_minyak.webp');
  });

  it('keeps the original landing photographs separate from order cutouts', () => {
    expect(MENU_ITEMS.map(({ id, image }) => ({ id, image }))).toEqual([
      { id: 'asam-pedas', image: '/assets/dishes/photos/asam-pedas.jpg' },
      { id: 'nasi-lemak', image: '/assets/dishes/photos/nasi-lemak.jpg' },
      { id: 'lontong-singapore', image: '/assets/dishes/photos/lontong-singapore.jpg' },
      { id: 'mee-soto', image: '/assets/dishes/photos/mee-soto.jpg' },
      { id: 'soto-ayam', image: '/assets/dishes/photos/soto-ayam.jpg' },
      { id: 'nasi-campur', image: '/assets/dishes/photos/nasi-campur.jpg' },
      { id: 'teh-tarik', image: '/assets/drinks/teh-tarik.jpg' },
      { id: 'kopi-kampung', image: '/assets/drinks/kopi_kampung.jpg' },
    ]);
    const orderImages = new Set(DEFAULT_MENU_ITEMS.map(item => item.image));
    for (const item of MENU_ITEMS) expect(orderImages.has(item.image)).toBe(false);
  });

  it('uses the same dish across repeated categories without sharing unrelated recipes', () => {
    for (const item of DEFAULT_MENU_ITEMS) expect(item.image).toBe(getMenuCutoutImage(item));
    const names = new Set(DEFAULT_MENU_ITEMS.map(item => item.nameBm));
    const images = new Set(DEFAULT_MENU_ITEMS.map(item => item.image));
    expect(images.size).toBe(names.size);
  });

  // Owner, 2026-12-25: his Mee Kari has fried tofu and fishballs, no cockles.
  it('shows and describes Mee Kari as it is served', () => {
    expect(resolveDishImage({ id: 'x', nameBm: 'Mee Kari Istimewa' })).toBe('/assets/dishes/cutouts/mee_kari.webp');
    const meeKari = DEFAULT_MENU_ITEMS.filter(item => item.nameBm === 'Mee Kari');
    expect(meeKari).toHaveLength(2);
    for (const { descBm, descEn } of meeKari) {
      expect(`${descBm} ${descEn}`).not.toMatch(/kerang|cockle/i);
      expect(descBm).toContain('fishball');
    }
  });

  it('applies cutout framing only to the local cutout collection', () => {
    expect(isMenuCutoutImage('/assets/drinks/cutouts/kopi_o.webp?v=1')).toBe(true);
    expect(isMenuCutoutImage('/assets/dishes/photos/nasi-lemak.jpg')).toBe(false);
    expect(isMenuCutoutImage('https://example.test/cutouts/coffee.webp')).toBe(false);
  });
});

describe('removed fallback dish .jpg copies', () => {
  it('serves the .webp twin for saved legacy paths and keeps files that still exist', () => {
    expect(getAssetUrl('/assets/dishes/vector/nasi_lemak.jpg')).toMatch(/\/assets\/dishes\/vector\/nasi_lemak\.webp\?/);
    expect(getAssetUrl('/assets/dishes/vector/kuey_teow.jpg')).toMatch(/\/assets\/dishes\/vector\/kuey_teow\.jpg\?/);
    expect(getAssetUrl('/assets/dishes/photos/nasi-lemak.jpg')).toMatch(/\/assets\/dishes\/photos\/nasi-lemak\.jpg\?/);
  });
});
