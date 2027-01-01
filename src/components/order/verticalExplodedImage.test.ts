import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALLERGENS, ALLERGEN_WORDS } from './dishAllergens';
import { PART_NAMES } from './dishRiseLayout';
import { dishIngredients, getVerticalExplodedImage, listVerticalExplodedSlugs } from './verticalExplodedImage';

const inMalay = (file: string, kind = 'dishes') => dishIngredients(`/assets/${kind}/cutouts/${file}.webp`).map(part => PART_NAMES[part].bm);

describe('verticalExplodedImage', () => {
  it('has a picture for every dish and drink with a cut-out, and leaves none unused', () => {
    const cutouts = ['dishes', 'drinks'].flatMap(kind => readdirSync(`public/assets/${kind}/cutouts`)).sort();
    expect(readdirSync('public/assets/dishes/exploded-dark').sort()).toEqual(cutouts);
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

  it('names the milk in Teh Tarik, for a guest who cannot have it', () => {
    expect(inMalay('teh_tarik', 'drinks')).toEqual(expect.arrayContaining(['Susu pekat', 'Susu sejat']));
  });

  it.each(['https://example.com/photo.webp', '/assets/dishes/cutouts/unknown_dish.webp', '/assets/drinks/cutouts/constructor.webp'])('has nothing for %s', picture => {
    expect(getVerticalExplodedImage(picture)).toBeUndefined();
    expect(dishIngredients(picture)).toEqual([]);
  });
});
