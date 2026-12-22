import { describe, expect, it } from 'vitest';
import { sanitizeVeggies } from './orderRoutes';

describe('veggies on a new order (audit L5)', () => {
  it('keeps the menu item fields the app reads and drops everything else', () => {
    const result = sanitizeVeggies([
      { id: 'kangkung', nameEn: 'Kangkung Belacan', nameBm: 'Kangkung Belacan', category: 'vegetables', price: 2.5, image: 'x'.repeat(5000), status: 'billed', nested: { a: 1 } },
      'Sayur Campur',
    ]);
    expect(result).toEqual([
      { id: 'kangkung', nameEn: 'Kangkung Belacan', nameBm: 'Kangkung Belacan', category: 'vegetables', price: 2.5 },
      'Sayur Campur',
    ]);
  });

  it('refuses shapes and values a client should not be able to store', () => {
    expect(sanitizeVeggies('not a list')).toEqual([]);
    expect(sanitizeVeggies([null, 5, [], { price: 3 }, { id: 7 }, '   '])).toEqual([]);
    expect(sanitizeVeggies([{ id: 'a', price: Number.POSITIVE_INFINITY }])).toEqual([{ id: 'a' }]);
    expect(sanitizeVeggies([{ id: 'a', price: -1 }])).toEqual([{ id: 'a' }]);
    expect((sanitizeVeggies(['x'.repeat(500)])[0] as string).length).toBe(100);
    expect(sanitizeVeggies(Array.from({ length: 150 }, (_, i) => `sayur ${i}`))).toHaveLength(100);
  });
});
