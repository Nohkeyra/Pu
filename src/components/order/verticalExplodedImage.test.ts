import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALLERGENS, ALLERGEN_WORDS } from './dishAllergens';
import { PART_NAMES } from './dishRiseLayout';
import { explodedPlate, explodedPlateImage, pileOf } from './explodedPlates';
import plates from './explodedPlates.json';
import { dishIngredients, getVerticalExplodedImage, listVerticalExplodedSlugs } from './verticalExplodedImage';

const inMalay = (file: string, kind = 'dishes') => dishIngredients(`/assets/${kind}/cutouts/${file}.webp`).map(part => PART_NAMES[part].bm);

describe('verticalExplodedImage', () => {
  it('has a picture for every dish and drink with a cut-out, and leaves none unused', () => {
    const cutouts = ['dishes', 'drinks'].flatMap(kind => readdirSync(`public/assets/${kind}/cutouts`)).sort();
    expect(readdirSync('public/assets/dishes/exploded-dark').filter(name => name !== 'plates').sort()).toEqual(cutouts);
    expect(listVerticalExplodedSlugs().map(file => `${file}.webp`).sort()).toEqual(cutouts);
  });

  it.each(listVerticalExplodedSlugs())('maps %s to its picture and knows a word for everything in it', file => {
    const url = getVerticalExplodedImage(`/assets/dishes/cutouts/${file}.webp?v=2`);
    expect(url).toBe(`/assets/dishes/exploded-dark/${file}.webp`);
    expect(existsSync(`public${url}`)).toBe(true);
    for (const part of dishIngredients(`/assets/dishes/cutouts/${file}.webp`)) {
      expect(PART_NAMES[part]?.en, part).toBeTruthy();
      expect(PART_NAMES[part]?.bm, part).toBeTruthy();
    }
  });

  it.each(ALLERGENS)('names under %s what a guest may not be able to eat', (file, parts) => {
    const words = inMalay(file);
    for (const part of parts) expect(words.some(word => ALLERGEN_WORDS[part]?.test(word) ?? word === part), `${part} in ${words.join(', ')}`).toBe(true);
  });

  it('names the cockles in Mee Kari', () => expect(inMalay('mee_kari')).toContain('Kerang'));

  it('has both pictures of the dish for every sheet of toppings', () => {
    const names = Object.keys(plates);
    expect(readdirSync('public/assets/dishes/exploded-dark/plates').sort()).toEqual(names.map(name => `${name}.webp`).sort());
    for (const name of names) {
      const plate = explodedPlate(`https://localhost/assets/dishes/exploded-dark/${name}.webp?v=1`)!;
      expect(listVerticalExplodedSlugs()).toContain(name);
      expect(existsSync(`public${explodedPlateImage(`/${name}.webp`)}`)).toBe(true);
      expect(plate.left + plate.width * plate.scale).toBeLessThan(768);
      // Every topping lies on the dish it was cut from, and knows what it becomes.
      for (const { at, left, top, to } of plate.piles) {
        expect(left > -6 && top > -6 && left + at[2] < plate.width + 9 && top + at[3] < plate.height, name).toBe(true);
        expect(pileOf(plate, [{ x: ((to[2] ?? 0) + (to[3] ?? 768)) / 2, y: (to[0] + to[1]) / 2 }])[0], name).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('names the milk in Teh Tarik, for a guest who cannot have it', () => {
    expect(inMalay('teh_tarik', 'drinks')).toEqual(expect.arrayContaining(['Susu pekat', 'Susu sejat']));
  });

  it.each(['https://example.com/photo.webp', '/assets/dishes/cutouts/unknown_dish.webp', '/assets/drinks/cutouts/constructor.webp'])('has nothing for %s', picture => {
    expect(getVerticalExplodedImage(picture)).toBeUndefined();
    expect(dishIngredients(picture)).toEqual([]);
  });
});
