import { describe, expect, it } from 'vitest';
import { orderMealKeys, orderMenuGroups, orderMenuLine, orderPrice } from './customerOrderDetails';

describe('orderMenuGroups', () => {
  it('groups the text the order form writes', () => {
    expect(orderMenuGroups({
      meals: ['lunch'],
      menu: 'Tengahari: Asam Pedas Ikan Pari, Ayam Masak Merah | Minuman: Teh O Ais | Menu Lain: Kek hari jadi, 2 kg | tanpa kacang',
    })).toEqual([
      { key: 'lunch', items: ['Asam Pedas Ikan Pari', 'Ayam Masak Merah'], pax: null },
      { key: 'drinks', items: ['Teh O Ais'], pax: null },
      { key: 'custom', items: ['Kek hari jadi, 2 kg | tanpa kacang'], pax: null },
    ]);
  });

  it('reads the menu of each meal, with its own pax when the meals differ', () => {
    const order = {
      meals: ['breakfast', 'hi_tea'], quantity: 60, paxByMeal: { breakfast: 60, hi_tea: 25 },
      menu: 'Sarapan: Nasi Lemak | Hi Tea: Karipap | Minuman: Kopi O',
      menuByMeal: { breakfast: 'Nasi Lemak (sambal, telur) | Minuman: Kopi O', hi_tea: 'Karipap' },
    };
    expect(orderMenuGroups(order)).toEqual([
      { key: 'breakfast', items: ['Nasi Lemak (sambal, telur)'], pax: 60 },
      { key: 'hi_tea', items: ['Karipap'], pax: 25 },
      { key: 'drinks', items: ['Kopi O'], pax: null },
    ]);
  });

  it('keeps an unlabelled menu, and falls back to the dish names', () => {
    expect(orderMenuGroups({ meals: ['lunch'], menu: 'Set Box Makanan & Minuman' })).toEqual([{ key: 'lunch', items: ['Set Box Makanan & Minuman'], pax: null }]);
    expect(orderMenuGroups({ menu: 'Nasi Ayam' })).toEqual([{ key: 'main', items: ['Nasi Ayam'], pax: null }]);
    expect(orderMenuGroups({ meals: ['lunch'], dishes: ['Laksa Johor', ''] })).toEqual([{ key: 'lunch', items: ['Laksa Johor'], pax: null }]);
    expect(orderMenuGroups({})).toEqual([]);
  });

  it('writes the card line without section labels', () => {
    expect(orderMenuLine({ menu: 'Tengahari: Nasi Ayam | Minuman: Sirap' })).toBe('Nasi Ayam, Sirap');
    expect(orderMenuLine({ dishes: ['Mee Kari'], menu: 'Sarapan: Mee Kari' })).toBe('Mee Kari');
  });

  it('names each meal once', () => {
    expect(orderMealKeys({ meals: ['hi_tea', 'tea_break', 'unknown'] })).toEqual(['hi_tea']);
  });
});

describe('orderPrice', () => {
  const issued = { invoiceNo: 'RW260001', status: 'billed', quantity: 40, meals: ['lunch'], prices: { lunch: 12.5 }, deliveryCharge: 50, totalAmount: 550 };

  it('shows the stored total with lines that add up to it', () => {
    expect(orderPrice(issued)).toEqual({
      total: 550,
      lines: [
        { kind: 'meal', meal: 'lunch', pax: 40, unit: 12.5, amount: 500 },
        { kind: 'delivery', meal: null, pax: null, unit: null, amount: 50 },
      ],
    });
  });

  it('shows only the stored total when the lines disagree', () => {
    expect(orderPrice({ ...issued, totalAmount: 560 })).toEqual({ total: 560, lines: [] });
  });

  it('says nothing before an invoice is issued', () => {
    expect(orderPrice({ ...issued, invoiceNo: '' })).toBeNull();
    expect(orderPrice({ ...issued, status: 'approved', invoiceNo: 'QT 2026-00004' })).toBeNull();
  });
});
