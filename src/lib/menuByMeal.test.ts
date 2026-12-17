import { describe, expect, it } from 'vitest';
import { buildMenuByMeal } from './menuByMeal';

const dish = (nameBm: string, category?: string) => ({ nameBm, nameEn: nameBm + ' EN', ...(category ? { category } : {}) });

describe('buildMenuByMeal', () => {
  it('gives each meal its own dishes; drinks and own menu go on the first meal', () => {
    expect(buildMenuByMeal({
      meals: ['breakfast', 'lunch', 'hi_tea'],
      dishes: [dish('Nasi Lemak', 'breakfast'), dish('Teh Tarik', 'drinks'), dish('Nasi Putih', 'lunch'),
        dish('Ayam Masak Merah', 'lunch'), dish('Karipap', 'hi tea'), dish('Kopi O', 'drinks')],
      customMenu: '  Kek batik  ',
    })).toEqual({
      breakfast: 'Nasi Lemak | Minuman: Teh Tarik, Kopi O | Menu Lain: Kek batik',
      lunch: 'Nasi Putih, Ayam Masak Merah',
      hi_tea: 'Karipap',
    });
  });

  it('never drops a dish whose meal was not ordered: it joins the first meal with its section label', () => {
    expect(buildMenuByMeal({
      meals: ['lunch', 'tea_break'],
      dishes: [dish('Nasi Lemak', 'breakfast'), dish('Nasi Putih', 'lunch'), dish('Karipap', 'hi tea'), dish('Sambal', '')],
    })).toEqual({
      lunch: 'Nasi Putih | Sarapan: Nasi Lemak | Lauk Utama: Sambal',
      tea_break: 'Karipap',
    });
  });

  it('keeps the single menu for one-meal, uncategorised or unknown-meal orders', () => {
    expect(buildMenuByMeal({ meals: ['lunch'], dishes: [dish('Nasi', 'lunch')] })).toBeUndefined();
    expect(buildMenuByMeal({ meals: ['breakfast', 'lunch'], dishes: [dish('Teh', 'drinks')], customMenu: 'X' })).toBeUndefined();
    expect(buildMenuByMeal({ meals: ['breakfast', 'lunch'], dishes: 'nope' })).toBeUndefined();
    expect(buildMenuByMeal({ meals: ['lunch', 'dinner'], dishes: [dish('Nasi', 'lunch')] })).toBeUndefined();
  });

  it('ignores junk entries and caps each meal text', () => {
    const long = 'x'.repeat(300);
    const result = buildMenuByMeal({
      meals: ['breakfast', 'lunch'],
      dishes: [null, 42, { category: 'lunch' }, dish(long, 'lunch'), dish(long, 'lunch'), dish(long, 'lunch'), dish('Roti', 'breakfast')],
    });
    expect(result?.breakfast).toBe('Roti');
    expect(result?.lunch?.length).toBe(500);
  });
});
