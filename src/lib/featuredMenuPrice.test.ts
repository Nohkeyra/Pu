import { describe, expect, it } from 'vitest';
import { DEFAULT_MENU_ITEMS, MENU_ITEMS } from '@/constants/menu';
import { featuredMenuPrice } from './featuredMenuPrice';

describe('landing "Starting from" price (audit M10)', () => {
  it('links every featured card to a real catering menu item with the same price', () => {
    for (const item of MENU_ITEMS) {
      const menuItem = DEFAULT_MENU_ITEMS.find((entry) => entry.id === item.menuId);
      expect(menuItem, item.id).toBeDefined();
      expect(item.price, item.id).toBe(menuItem!.price);
    }
  });

  it('uses the live catering price when the menu has loaded', () => {
    const nasiCampur = MENU_ITEMS.find((item) => item.id === 'nasi-campur')!;
    const live = [{ ...DEFAULT_MENU_ITEMS.find((entry) => entry.id === 'nasi_campur')!, price: 13.5 }];
    expect(featuredMenuPrice(nasiCampur, live)).toBe(13.5);
  });

  it('falls back to the default catering price before the menu loads or on a bad price', () => {
    const nasiCampur = MENU_ITEMS.find((item) => item.id === 'nasi-campur')!;
    expect(featuredMenuPrice(nasiCampur, null)).toBe(12);
    const broken = [{ ...DEFAULT_MENU_ITEMS.find((entry) => entry.id === 'nasi_campur')!, price: Number.NaN }];
    expect(featuredMenuPrice(nasiCampur, broken)).toBe(12);
  });
});
