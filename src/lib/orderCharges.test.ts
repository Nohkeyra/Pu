import { describe, expect, it } from 'vitest';
import { calculateOrderCharges, initialOrderCharges, orderFoodSubtotal, calculateOrderPricing, verifyRecordedOrderPricing, orderGuestCount, normalizePaxByMeal, mealGuestCount, mealPaxSummary, orderPlace } from './orderCharges';

describe('Wawasan invoice charges', () => {
  it('calculates service charge on food only, separately from delivery', () => {
    const subtotal = orderFoodSubtotal({ breakfast: 8, lunch: 12.5 }, 20);
    expect(calculateOrderCharges(subtotal, { preparationType: 'buffet', serviceChargeRate: 10, deliveryCharge: 15 })).toEqual({
      foodSubtotal: 410, deliveryCharge: 15, serviceChargeRate: 10, serviceChargeAmount: 41, totalAmount: 466,
    });
  });
  it('defaults new buffet orders to 10%, meal boxes to zero, and preserves historical totals', () => {
    expect(initialOrderCharges('buffet').serviceChargeRate).toBe(10);
    expect(initialOrderCharges('meal_box').serviceChargeRate).toBe(0);
    expect(calculateOrderCharges(100, { preparationType: 'buffet' }).totalAmount).toBe(100);
  });
  it('allows a waiver but rejects pickup delivery fees and meal-box service charges', () => {
    expect(calculateOrderCharges(100, { preparationType: 'buffet', delivery: 'pickup', serviceChargeRate: 0 }).totalAmount).toBe(100);
    expect(() => calculateOrderCharges(100, { delivery: 'pickup', deliveryCharge: 5 })).toThrow();
    expect(() => calculateOrderCharges(100, { preparationType: 'meal_box', serviceChargeRate: 10 })).toThrow();
  });
  it('uses exact cent-based subtotals and rejects invalid unit prices or fractional pax', () => {
    expect(orderFoodSubtotal({ breakfast: 0.29, lunch: 12.35 }, 60)).toBe(758.4);
    expect(() => orderFoodSubtotal({ lunch: 12.345 }, 30)).toThrow('Invalid unit price');
    expect(() => orderFoodSubtotal({ lunch: 12.35 }, 1.5)).toThrow('Invalid quantity');
  });
  it('rounds monetary amounts to cents', () => {
    expect(calculateOrderCharges(10.05, { preparationType: 'buffet', serviceChargeRate: 10 }).totalAmount).toBe(11.06);
  });
});

describe('authoritative order pricing', () => {
  const order = { quantity: 50, meals: ['breakfast', 'lunch', 'hi_tea'] };
  const prices = { breakfast: 8, lunch: 15, hi_tea: 7 };
  it('uses the same cent-based session calculation for every billing path', () => {
    expect(calculateOrderPricing(order, prices).totalAmount).toBe(1500);
    expect(calculateOrderPricing(order, { breakfast: 8, lunch: 15, hitea: 7 }).finalPrices).toEqual(prices);
    expect(calculateOrderPricing({ ...order, preparationType: 'buffet', serviceChargeRate: 10, deliveryCharge: 12.35 }, prices).totalAmount).toBe(1662.35);
  });
  it.each([{ default: 8 }, { lunch: 15 }, { ...prices, hi_tea: 0 }, { ...prices, lunch: Infinity }, { ...prices, lunch: 12.345 }, { ...prices, extra: 2 }])('rejects incomplete or malformed prices: %j', input => {
    expect(() => calculateOrderPricing(order, input)).toThrow();
  });
  it('supports only the existing legacy default when no sessions are stored', () => {
    expect(calculateOrderPricing({ quantity: 10 }, { default: 5 }).totalAmount).toBe(50);
    expect(calculateOrderPricing({ quantity: 10, meals: ['default'] }, { default: 5 }).totalAmount).toBe(50);
  });
  it('rejects a persisted total inconsistent with authoritative pricing', () => {
    expect(verifyRecordedOrderPricing({ ...order, prices, totalAmount: 1500 }).totalAmount).toBe(1500);
    expect(() => verifyRecordedOrderPricing({ ...order, prices, totalAmount: 1499 })).toThrow(/total does not match/);
    expect(() => verifyRecordedOrderPricing({ ...order, prices: {}, totalAmount: 0 })).toThrow();
  });
});

describe('order guest count', () => {
  it('reads quantity first, then the older guests and pax fields', () => {
    expect(orderGuestCount({ quantity: 30 })).toBe(30);
    expect(orderGuestCount({ quantity: 30, guests: 25 })).toBe(30);
    expect(orderGuestCount({ guests: 25 })).toBe(25);
    expect(orderGuestCount({ pax: '40' })).toBe(40);
  });

  it('returns null rather than a blank or zero when no field holds a count', () => {
    expect(orderGuestCount({})).toBeNull();
    expect(orderGuestCount({ quantity: 0, guests: undefined })).toBeNull();
    expect(orderGuestCount({ quantity: 'abc', guests: -3, pax: 2.5 })).toBeNull();
  });
});

describe('pax per meal', () => {
  const order = { quantity: 10, meals: ['breakfast', 'lunch', 'hi_tea'], paxByMeal: { breakfast: 5, lunch: 10, hi_tea: 8 } };
  it('bills each meal at its own pax: 8x5 + 20x10 + 8x8 = RM 304.00', () => {
    expect(calculateOrderPricing(order, { breakfast: 8, lunch: 20, hi_tea: 8 }).totalAmount).toBe(304);
    expect(verifyRecordedOrderPricing({ ...order, prices: { breakfast: 8, lunch: 20, hi_tea: 8 }, totalAmount: 304 })).toBeTruthy();
    expect(() => verifyRecordedOrderPricing({ ...order, prices: { breakfast: 8, lunch: 20, hi_tea: 8 }, totalAmount: 360 })).toThrow();
  });
  it('falls back to quantity for orders without paxByMeal', () => {
    expect(calculateOrderPricing({ quantity: 10, meals: ['breakfast', 'lunch'] }, { breakfast: 8, lunch: 20 }).totalAmount).toBe(280);
    expect(mealGuestCount({ quantity: 10, paxByMeal: { lunch: 'x' } }, 'lunch')).toBe(10);
  });
  it('accepts only complete whole-number pax for every ordered meal', () => {
    const meals = ['breakfast', 'lunch'];
    expect(normalizePaxByMeal(undefined, meals)).toBeUndefined();
    expect(normalizePaxByMeal({ breakfast: 5, lunch: 5 }, meals)).toBeUndefined();
    expect(normalizePaxByMeal({ lunch: 10, breakfast: 5 }, meals)).toEqual({ breakfast: 5, lunch: 10 });
    for (const bad of [{ breakfast: 5 }, { breakfast: 5, lunch: 10, hi_tea: 3 }, { breakfast: 0, lunch: 10 },
      { breakfast: 2.5, lunch: 10 }, { breakfast: '5', lunch: 10 }, { breakfast: 5, lunch: 10001 }, [5, 10], 'x'])
      expect(normalizePaxByMeal(bad, meals)).toBeNull();
  });
  it('summarises differing pax in meal order', () => {
    expect(mealPaxSummary(order)).toBe('5 / 10 / 8');
    expect(mealPaxSummary({ quantity: 10, meals: ['breakfast', 'lunch'] })).toBeUndefined();
  });
});

describe('where the food is handed over', () => {
  it('names the restaurant for a self-pickup order without an address', () => {
    expect(orderPlace({ location: '', delivery: 'pickup' }, true)).toBe('Ambil di restoran');
    expect(orderPlace({ delivery: { method: 'pickup' } }, false)).toBe('Collect at the restaurant');
  });
  it('keeps a typed address, and leaves a missing delivery address missing', () => {
    expect(orderPlace({ location: ' Menara PjH ', delivery: 'pickup' }, true)).toBe('Menara PjH');
    expect(orderPlace({ location: '', delivery: 'delivery' }, true)).toBe('');
  });
});
