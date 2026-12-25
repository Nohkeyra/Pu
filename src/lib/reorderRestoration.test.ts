import { describe, expect, it } from 'vitest';
import { DEFAULT_MENU_ITEMS } from '@/constants/menu';
import type { OrderState } from '@/components/order/OrderForm';
import { reconcileReorderMenu, resolveOrderEntry, restoreReorderMenu, restoreReorderMeals, restoreReorderState } from './reorderRestoration';

describe('reorder restoration', () => {
  it('does not select any menu items for empty or missing text', () => {
    expect(restoreReorderMenu({}, DEFAULT_MENU_ITEMS)).toEqual({ dishes: [], customMenu: '' });
    expect(restoreReorderMenu({ menu: '   ' }, DEFAULT_MENU_ITEMS)).toEqual({ dishes: [], customMenu: '' });
  });

  it('restores exact named dishes and drinks without substring matches or duplicates', () => {
    const selection = restoreReorderMenu({
      menu: 'Sarapan: Asam Laksa, Mee Kari, Asam Laksa | Minuman: Milo O, Teh Tarik',
    }, DEFAULT_MENU_ITEMS);
    expect(selection.dishes.map(item => item.id)).toEqual(['asam_laksa_sarapan', 'mee_kari_sarapan', 'milo_o', 'teh_tarik']);
    expect(selection.customMenu).toBe('');
  });

  it('preserves custom menu punctuation and unrecognized historical names', () => {
    const selection = restoreReorderMenu({
      menu: 'Sarapan: Asam Laksa, Hidangan Lama | Menu Lain: Jus khas, tanpa gula | tambahan ais',
    }, DEFAULT_MENU_ITEMS);
    expect(selection.dishes.map(item => item.id)).toEqual(['asam_laksa_sarapan']);
    expect(selection.customMenu).toBe('Jus khas, tanpa gula | tambahan ais, Hidangan Lama');
    expect(restoreReorderMenu({ customMenu: 'Special menu' }, DEFAULT_MENU_ITEMS).customMenu).toBe('Special menu');
  });

  it('preserves available catalog metadata and missing old choices for the availability guard', () => {
    const original = DEFAULT_MENU_ITEMS.find(item => item.id === 'asam_laksa_sarapan')!;
    const current = { ...original, price: 99 };
    expect(restoreReorderMenu({ menu: 'Sarapan: Asam Laksa' }, [current], DEFAULT_MENU_ITEMS).dishes).toEqual([current]);
    expect(restoreReorderMenu({ menu: 'Sarapan: Asam Laksa' }, [], DEFAULT_MENU_ITEMS).dishes).toEqual([original]);
  });

  it('restores legacy names or item IDs without trusting stale item prices', () => {
    const selection = restoreReorderMenu({ dishes: [{ id: 'milo_o', price: 999 }, 'Teh Tarik'] }, DEFAULT_MENU_ITEMS);
    expect(selection.dishes.map(item => item.id)).toEqual(['milo_o', 'teh_tarik']);
    expect(selection.dishes[0].price).toBe(DEFAULT_MENU_ITEMS.find(item => item.id === 'milo_o')!.price);
  });

  it('restores vegetables from old orders into the food list', () => {
    // Old orders kept vegetables in a separate "Sayuran" section or veggies list.
    expect(restoreReorderMenu({ menu: 'Tengahari: Nasi Campur | Sayuran: Kangkung Belacan' }, DEFAULT_MENU_ITEMS).dishes
      .map(item => item.id)).toEqual(['nasi_campur', 'kangkung_belacan']);
    expect(restoreReorderMenu({ dishes: ['Nasi Campur'], veggies: [{ id: 'kangkung_belacan' }] }, DEFAULT_MENU_ITEMS).dishes
      .map(item => item.id)).toEqual(['nasi_campur', 'kangkung_belacan']);
  });

  it('does not guess between identical names in different sessions', () => {
    const original = DEFAULT_MENU_ITEMS.find(item => item.id === 'asam_laksa_sarapan')!;
    const lunch = { ...original, id: 'asam_laksa_lunch_test', category: 'lunch' };
    expect(restoreReorderMenu({ menu: 'Asam Laksa' }, [original, lunch]).dishes).toEqual([]);
    expect(restoreReorderMenu({ menu: 'Tengahari: Asam Laksa' }, [original, lunch]).dishes).toEqual([lunch]);
    expect(restoreReorderMenu({ menu: 'Asam Laksa', meals: ['lunch'] }, [original, lunch]).dishes).toEqual([lunch]);
  });

  it('restores legacy hi-tea names, deduplicates meals, keeps the time and asks for a new date', () => {
    expect(restoreReorderMeals(['breakfast', 'hi_tea', 'tea_break', 'hitea', 'lunch'])).toEqual(['sarapan', 'hitea', 'tengahari']);
    const restored = restoreReorderState({ to: 'Majlis Persendirian', quantity: 4, date: '07/12/2026', notes: 'Pagar biru', time: '09:30', preparationType: 'meal_box' }, DEFAULT_MENU_ITEMS);
    expect(restored).toMatchObject({ eventType: 'lain', companyName: '', customCompany: '', guests: 4, date: '', time: '09:30', preparationType: 'meal_box', notes: '' });
  });

  it('keeps the pax of each meal and the block or floor', () => {
    const restored = restoreReorderState({
      quantity: 60, meals: ['breakfast', 'lunch'], paxByMeal: { breakfast: 20, lunch: 60 }, locationDetails: 'Blok A, aras 3',
    }, DEFAULT_MENU_ITEMS);
    expect(restored).toMatchObject({ guests: 60, mealGuests: { sarapan: 20, tengahari: 60 }, locationDetails: 'Blok A, aras 3' });
    expect(restoreReorderState({ quantity: 60, meals: ['lunch'], paxByMeal: { lunch: 60 } }, DEFAULT_MENU_ITEMS).mealGuests).toBeUndefined();
  });

  it('starts without a dish when the old order left the menu to the restaurant', () => {
    for (const menu of ['Set Box Makanan & Minuman', 'Set Box Makanan dan Minuman', 'Bufet', 'Menu Lain: Set Box Makanan dan Minuman']) {
      expect(restoreReorderMenu({ menu }, DEFAULT_MENU_ITEMS)).toEqual({ dishes: [], customMenu: '' });
    }
  });

  it('updates only the untouched menu seed while preserving edited event fields', () => {
    const order = { menu: 'Sarapan: Asam Laksa | Minuman: Milo O' };
    const seed = restoreReorderMenu(order, DEFAULT_MENU_ITEMS);
    const previous = { ...restoreReorderState(order, DEFAULT_MENU_ITEMS), guests: 73, notes: 'Edited by customer', date: '2026-12-14' } as OrderState;
    const restored = { ...seed, dishes: seed.dishes.map(item => ({ ...item, price: 42 })) };
    const next = reconcileReorderMenu(previous, seed, restored);
    expect(next).toMatchObject({ guests: 73, notes: 'Edited by customer', date: '2026-12-14' });
    expect(next.dishes[0].price).toBe(42);
    const edited = { ...previous, dishes: [], customMenu: 'New request' };
    expect(reconcileReorderMenu(edited, seed, restored)).toBe(edited);
    const editedCustom = { ...previous, customMenu: 'Customer change' };
    expect(reconcileReorderMenu(editedCustom, seed, restored)).toBe(editedCustom);
  });

  it('keeps calendar navigation separate from prior-order restoration including legacy date-only state', () => {
    expect(resolveOrderEntry({ bookingDate: '2026-12-06' })).toEqual({ bookingDate: '2026-12-06' });
    // Audit M22: a dated link from the admin calendar used to open an undated form.
    expect(resolveOrderEntry(null, '?date=2026-12-06')).toEqual({ bookingDate: '2026-12-06' });
    expect(resolveOrderEntry(null, '?date=not-a-date')).toEqual({});
    expect(resolveOrderEntry(null, '')).toEqual({});
    expect(resolveOrderEntry({ reorderData: { date: '2026-12-06' } })).toEqual({ bookingDate: '2026-12-06' });
    expect(resolveOrderEntry({ bookingDate: '2026-02-31' })).toEqual({});
    const record = { date: '2026-12-06', menu: 'Minuman: Milo' };
    expect(resolveOrderEntry({ reorderData: record })).toEqual({ initialData: record });
  });
});
