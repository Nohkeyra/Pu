import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALLERGENS, ALLERGEN_WORDS } from './dishAllergens';
import { dishBurst } from './dishBurst';
import { PART_NAMES } from './dishRiseLayout';
import { burstScene } from './dishScene';

const bursts = ['dishes', 'drinks'].flatMap(kind => readdirSync(`public/assets/${kind}/cutouts`)
  .map(file => [file.replace('.webp', ''), dishBurst(`/assets/${kind}/cutouts/${file}?v=2`)!] as const).filter(([, burst]) => burst));

describe('dishBurst', () => {
  it('belongs to a dish or drink that has a cut-out, and leaves no picture unused', () => {
    const pictures = ['dishes', 'drinks'].flatMap(kind => readdirSync(`public/assets/${kind}/burst`)).filter(file => file.endsWith('-letup.webp')).map(file => file.replace('-letup.webp', ''));
    expect(bursts.map(([file]) => file).sort()).toEqual(pictures.sort());
    expect(readdirSync('src/components/order/bursts').map(file => file.replace('.json', '')).sort()).toEqual(pictures);
  });

  it.each(bursts)('opens %s into its layers, every piece landing inside it and every part named', (_, burst) => {
    for (const src of [burst.sheet, burst.picture]) if (src) expect(existsSync(`public${src}`), src).toBe(true);
    const [width, height] = burst.size;
    const { glass, mouth, pieces, names } = burst;
    expect(pieces.length).toBeGreaterThanOrEqual(3);
    for (const { x, y, width: wide, height: tall } of pieces) {
      expect(x - wide / 2).toBeGreaterThanOrEqual(-1);
      expect(x + wide / 2).toBeLessThanOrEqual(width + 1);
      expect(y - tall / 2).toBeGreaterThanOrEqual(-1);
      // Everything stands above the glass it came out of.
      expect(y).toBeLessThan(mouth[1]);
    }
    expect(mouth[0]).toBeGreaterThan(glass.left);
    expect(mouth[0]).toBeLessThan(glass.left + glass.rect[2]);
    // Only the soft end of its shadow may run off the picture.
    expect(glass.top + glass.rect[3]).toBeLessThanOrEqual(height * 1.03);
    for (const { label, x, y } of names) {
      expect(PART_NAMES[label]?.en, label).toBeTruthy();
      expect(PART_NAMES[label]?.bm, label).toBeTruthy();
      expect(x > 0 && x < width && y > 0 && y < height, label).toBe(true);
    }
  });

  it('names the milk in Teh Tarik, for a guest who cannot have it', () => {
    const names = dishBurst('/assets/drinks/cutouts/teh_tarik.webp')!.names.map(({ label }) => PART_NAMES[label].bm);
    expect(names).toEqual(expect.arrayContaining(['Susu pekat', 'Susu sejat']));
  });

  it.each(ALLERGENS.filter(([file]) => bursts.some(([name]) => name === file)))('names in or under %s what a guest may not be able to eat', (file, parts) => {
    const { names, also = [] } = dishBurst(`/assets/dishes/cutouts/${file}.webp`)!;
    const words = [...names.map(({ label }) => label), ...also].map(label => PART_NAMES[label].bm);
    for (const part of parts) expect(words.some(word => ALLERGEN_WORDS[part]?.test(word) ?? word === part), `${part} in ${words.join(', ')}`).toBe(true);
  });

  it('opens in under two seconds, closes faster, and is simply there with Reduce Motion', () => {
    const scene = burstScene(dishBurst('/assets/drinks/cutouts/kopi_o.webp')!);
    const frames = (apart: boolean) => { let count = 1; while (scene.advance(1 / 60, apart, false)) count += 1; return count; };
    const opening = frames(true);
    expect(opening).toBeLessThan(120);
    expect(scene.isWhole()).toBe(false);
    expect(frames(false)).toBeLessThan(opening);
    expect(scene.isWhole()).toBe(true);
    expect(scene.advance(1 / 60, true, true)).toBe(false);
    expect(scene.isWhole()).toBe(false);
  });

  it.each(['https://example.com/photo.webp', '/assets/drinks/cutouts/air_mineral_botol.webp', '/assets/drinks/cutouts/constructor.webp'])('has nothing for %s', picture => {
    expect(dishBurst(picture)).toBeUndefined();
  });
});
