import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dishRiseLayout, PART_NAMES } from './dishRiseLayout';

const cutouts = readdirSync('public/assets/dishes/cutouts').filter(file => file.endsWith('.webp'));
const layout = (file: string) => dishRiseLayout(`/assets/dishes/cutouts/${file}.webp`)!;
const drinks = readdirSync('public/assets/drinks/cutouts').filter(file => file.endsWith('.webp'));
const labels = (file: string) => [...layout(file).stays, ...layout(file).pieces].map(({ label }) => label);
const names = (file: string) => labels(file).map(label => PART_NAMES[label].bm);

describe('dishRiseLayout', () => {
  // The owner's words: a fried egg is not taken into yolk, white and edge. An egg cracks over it instead.
  const still = ['telur_mata_sapi.webp'];
  it('cracks an egg over the fried egg, which stays whole', () => {
    const dish = layout('telur_mata_sapi');
    expect(dish.style).toBe('crack');
    expect(dish.pieces).toEqual([]);
    expect(dish.stays).toEqual([]);
    expect(dish.plate).toBe(dish.whole);
    expect(existsSync(`public${dish.image}`)).toBe(true);
    const egg = dish.crack!;
    const [sheetWidth, sheetHeight] = dish.sheet;
    for (const [left, top, width, height] of [egg.whole, egg.cracked, egg.yolk.rect, ...egg.halves.map(half => half.rect)]) {
      expect(left + width).toBeLessThanOrEqual(sheetWidth);
      expect(top + height).toBeLessThanOrEqual(sheetHeight);
    }
    const [x, y, width, height] = dish.frame;
    for (const part of [...egg.halves, egg.yolk]) {
      expect(Math.abs(part.open[0] - x) + part.size[0] / 2).toBeLessThanOrEqual(width / 2);
      expect(Math.abs(part.open[1] - y) + part.size[1] / 2).toBeLessThanOrEqual(height / 2);
    }
    // The halves end up apart, one on each side of the yolk.
    const [first, second] = egg.halves;
    expect(first.open[0]).toBeLessThan(first.closed[0]);
    expect(second.open[0]).toBeGreaterThan(second.closed[0]);
  });

  it.each(cutouts.filter(file => !still.includes(file)))('opens %s inside the frame, from art that exists, with every part named', file => {
    const dish = dishRiseLayout(`/assets/dishes/cutouts/${file}?v=2`)!;
    for (const src of [dish.image, dish.plate, dish.whole]) expect(existsSync(`public${src}`), src).toBe(true);
    const [sheetWidth, sheetHeight] = dish.sheet;
    const [x, y, width, height] = dish.frame;
    expect(dish.pieces.length).toBeGreaterThanOrEqual(1);
    const art = [...dish.pieces, ...dish.crumbs, ...(dish.pour ? [dish.pour] : [])];
    for (const { rect: [left, top, w, h] } of art) {
      expect(left + w).toBeLessThanOrEqual(sheetWidth);
      expect(top + h).toBeLessThanOrEqual(sheetHeight);
    }
    for (const { label } of [...dish.stays, ...dish.pieces]) {
      expect(PART_NAMES[label]?.en, label).toBeTruthy();
      expect(PART_NAMES[label]?.bm, label).toBeTruthy();
    }
    for (const { size, apart } of dish.pieces) {
      expect(Math.abs(apart[0] - x) + size[0] / 2).toBeLessThanOrEqual(width / 2 + 1);
      expect(Math.abs(apart[1] - y) + size[1] / 2).toBeLessThanOrEqual(height / 2 + 1);
    }
  });

  // What rises must not also lie on the plate under it: the same thing would show twice.
  it('stands the parts over a plate that no longer holds them', () => {
    const filled = ['bergedil', 'cucur_goreng_pisang', 'ikan_keli_sambal', 'pisang_goreng_crisp', 'popia', 'roti_boom',
      'roti_canai', 'roti_sardin', 'roti_telur', 'samosa_kentang', 'udang_goreng_tepung'];
    for (const file of cutouts.map(file => file.replace('.webp', ''))) {
      const dish = layout(file);
      // These are filled or coated: what lifts is inside the food, which stays whole.
      if (!dish || dish.style === 'crack' || filled.includes(file)) continue;
      expect(dish.plate, file).not.toBe(dish.whole);
    }
  });

  // Bottled and packet drinks have nothing to take apart.
  it('opens the drinks that are made here and no bottled one', () => {
    const opened = drinks.filter(file => dishRiseLayout(`/assets/drinks/cutouts/${file}`)).map(file => file.replace('.webp', ''));
    expect(opened.sort()).toEqual(
      ['air_kordial', 'kopi', 'kopi_o', 'milo', 'milo_o', 'nescafe', 'nescafe_o', 'sirap_bandung', 'teh_o', 'teh_tarik']);
    for (const file of opened) {
      const dish = dishRiseLayout(`/assets/drinks/cutouts/${file}.webp`)!;
      for (const src of [dish.image, dish.plate, dish.whole]) expect(existsSync(`public${src}`), src).toBe(true);
    }
  });

  // The owner's words: the pictures may differ, the ingredients may not.
  it('lists Mee Kari as the restaurant serves it, without cockles', () => {
    expect(names('mee_kari').sort()).toEqual(
      ['Bawang goreng', 'Cili merah', 'Daun sup', 'Fishball', 'Kuah kari', 'Mi kuning', 'Tauhu goreng', 'Taugeh', 'Telur rebus'].sort());
  });

  // What a guest with an allergy looks for. PakHub's DishPiecesTest keeps the same list. The owner confirmed the first six
  // on 31 Dec 2026; the others stand in the menu text, in the name of the dish, were already named in one of
  // the two apps, or are in most published recipes: ghee, belacan in Asam Pedas, dried shrimp in Lontong, Mee Siam and Mee Rebus.
  it.each<[string, string[]]>([
    ['nasi_goreng_cina', ['Udang', 'Telur']],
    ['nasi_goreng_kampung', ['Sambal belacan', 'Ikan bilis', 'Telur']],
    ['bihun_goreng', ['Telur']],
    ['rojak_singapore', ['Telur rebus', 'Tauhu goreng', 'Sos petis', 'Kacang', 'Cakoi']],
    ['lontong_singapore', ['Telur rebus', 'Tauhu goreng', 'Udang kering']],
    ['mee_siam', ['Telur rebus', 'Tauhu goreng', 'Udang kering']],
    ['mee_rebus', ['Telur rebus', 'Tauhu goreng', 'Udang kering']],
    ['asam_pedas', ['Ikan', 'Belacan']],
    ['nasi_lemak_sambal_sotong', ['Ikan bilis', 'Sambal sotong', 'Telur rebus', 'Kacang']],
    ['pucuk_paku_masak_lemak', ['Udang kering']],
    ['kerabu', ['Sambal belacan', 'Ikan bilis']],
    ['kangkung_belacan', ['Sambal belacan', 'Udang kering']],
    ['asam_laksa', ['Kuah ikan', 'Petis udang']],
    ['laksa_johor', ['Kuah ikan', 'Sambal belacan']],
    ['sayur_campur', ['Sos tiram']],
    ['taugeh_goreng', ['Ikan masin', 'Tauhu goreng']],
    ['roti_telur', ['Telur']],
    ['roti_canai', ['Marjerin']],
    ['roti_boom', ['Marjerin']],
    ['bergedil', ['Salutan telur', 'Isi daging', 'Sambal kicap']],
    ['mee_soto', ['Bergedil', 'Sambal kicap']],
    ['bubur_ayam', ['Cakoi']],
    ['pisang_goreng_crisp', ['Salutan tepung', 'Sambal kicap']],
    ['udang_goreng_tepung', ['Udang', 'Salutan tepung']],
    ['nasi_tomato', ['Minyak sapi']],
    ['nasi_minyak', ['Minyak sapi']],
    ['nasi_briyani', ['Minyak sapi']],
  ])('names in %s what a guest may not be able to eat', (file, parts) => {
    expect(names(file)).toEqual(expect.arrayContaining(parts));
  });

  it('puts apple in Rojak Buah', () => {
    expect(names('rojak_buah')).toContain('Epal');
    expect(names('rojak_buah')).not.toContain('Jambu air');
  });

  it('keeps the menu text in every Nasi Lemak', () => {
    for (const file of ['nasi_lemak_biasa', 'nasi_lemak_ayam_goreng', 'nasi_lemak_sambal_sotong']) {
      expect(names(file)).toEqual(expect.arrayContaining(['Nasi lemak', 'Timun', 'Kacang']));
      expect(labels(file).map(label => PART_NAMES[label].en)).toContain('Nasi lemak');
    }
    expect(names('nasi_lemak_ayam_goreng')).toContain('Sambal');
  });

  // The owner's words: a white-rice dish and a nasi lemak are not the same menu.
  it('calls the rice of Nasi Campur white rice, and only nasi lemak dishes nasi lemak', () => {
    expect(names('nasi_campur')).toContain('Nasi putih');
    for (const file of cutouts.map(file => file.replace('.webp', '')).filter(file => !file.startsWith('nasi_lemak'))) {
      if (layout(file)) expect(names(file), file).not.toContain('Nasi lemak');
    }
  });

  // The owner's words: the gravy stays in its bowl, with its name; a soup's gravy also pours into it.
  it('names a bowl dish\'s gravy where it lies and pours it for a soup', () => {
    const dish = layout('mee_kari');
    expect(dish.pour).toBeDefined();
    expect(dish.stays.map(({ label }) => PART_NAMES[label].bm)).toContain('Kuah kari');
    expect(dish.pieces.map(({ label }) => PART_NAMES[label].bm)).not.toContain('Kuah kari');
    expect(layout('nasi_briyani').pour).toBeUndefined();
  });

  // The owner's new picture of 25 December, which PakHub already had.
  it('shows Asam Pedas without tomato', () => {
    expect(names('asam_pedas')).toEqual(['Ikan', 'Kuah asam pedas', 'Belacan', 'Bendi', 'Bunga kantan', 'Daun kesum']);
  });

  it.each(['https://example.com/photo.webp', '/assets/dishes/cutouts/constructor.webp'])('has nothing to take out of %s', picture => {
    expect(dishRiseLayout(picture)).toBeUndefined();
  });
});
