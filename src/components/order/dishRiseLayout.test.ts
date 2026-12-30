import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CENTRE, dishRiseLayout, PART_NAMES, TILT } from './dishRiseLayout';

const cutouts = readdirSync('public/assets/dishes/cutouts').filter(file => file.endsWith('.webp'));
const layout = (file: string) => dishRiseLayout(`/assets/dishes/cutouts/${file}.webp`)!;
const names = (file: string) => layout(file).pieces.map(({ label }) => PART_NAMES[label].bm);

describe('dishRiseLayout', () => {
  it.each(cutouts)('opens %s inside the frame, from art that exists, with every part named', file => {
    const dish = dishRiseLayout(`/assets/dishes/cutouts/${file}?v=2`)!;
    for (const src of [dish.image, dish.plate, dish.whole]) expect(existsSync(`public${src}`), src).toBe(true);
    const [sheetWidth, sheetHeight] = dish.sheet;
    const [x, y, width, height] = dish.frame;
    expect(dish.pieces.length).toBeGreaterThanOrEqual(2);
    for (const { rect: [left, top, w, h], size, apart, label } of dish.pieces) {
      expect(left + w).toBeLessThanOrEqual(sheetWidth);
      expect(top + h).toBeLessThanOrEqual(sheetHeight);
      expect(PART_NAMES[label]?.en, label).toBeTruthy();
      expect(PART_NAMES[label]?.bm, label).toBeTruthy();
      expect(Math.abs(apart[0] - x) + size[0] / 2).toBeLessThanOrEqual(width / 2 + 1);
      // The plate flattens about its middle, taking the places with it.
      const risen = CENTRE + (apart[1] - CENTRE) * TILT;
      expect(Math.abs(risen - y) + size[1] / 2).toBeLessThanOrEqual(height / 2 + 1);
    }
  });

  // The owner's words: the pictures may differ, the ingredients may not.
  it('lists Mee Kari as the restaurant serves it, without cockles', () => {
    expect(names('mee_kari').sort()).toEqual(
      ['Bawang goreng', 'Cili merah', 'Daun sup', 'Fishball', 'Kuah kari', 'Mi kuning', 'Tauhu goreng', 'Taugeh', 'Telur rebus'].sort());
  });

  it('puts apple in Rojak Buah', () => {
    expect(names('rojak_buah')).toContain('Epal');
    expect(names('rojak_buah')).not.toContain('Jambu air');
  });

  it('keeps the menu text in every Nasi Lemak', () => {
    for (const file of ['nasi_lemak_biasa', 'nasi_lemak_ayam_goreng', 'nasi_lemak_sambal_sotong']) {
      expect(names(file)).toEqual(expect.arrayContaining(['Nasi lemak', 'Timun', 'Kacang', 'Daun pisang']));
      expect(layout(file).pieces.map(({ label }) => PART_NAMES[label].en)).toContain('Nasi lemak');
    }
    expect(names('nasi_lemak_ayam_goreng')).toContain('Sambal tumis');
  });

  // The owner's words: a white-rice dish and a nasi lemak are not the same menu.
  it('calls the rice of Nasi Campur white rice, and only nasi lemak dishes nasi lemak', () => {
    expect(names('nasi_campur')).toContain('Nasi putih');
    for (const file of cutouts.map(file => file.replace('.webp', '')).filter(file => !file.startsWith('nasi_lemak'))) {
      if (layout(file)) expect(names(file), file).not.toContain('Nasi lemak');
    }
  });

  // The owner's words: the gravy stays in its bowl, with its name.
  it('keeps a bowl dish\'s gravy in the bowl and names it', () => {
    expect(layout('mee_kari').plate).toContain('mee_kari_kuah');
    const gravy = layout('mee_kari').pieces.find(({ label }) => PART_NAMES[label].bm === 'Kuah kari')!;
    expect(gravy.rest).toEqual([CENTRE, CENTRE]);
  });

  it.each(['https://example.com/photo.webp', '/assets/dishes/cutouts/constructor.webp'])('has nothing to take out of %s', picture => {
    expect(dishRiseLayout(picture)).toBeUndefined();
  });
});
