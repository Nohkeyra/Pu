import { describe, expect, it } from 'vitest';
import { HOLIDAY_COVERAGE_END, MALAYSIA_HOLIDAYS } from './malaysiaHolidays';
import { validateOrderPayload } from '../../server/services/orderValidator';

const SIX_MONTHS_MS = 183 * 24 * 60 * 60 * 1000;

describe('public holiday list (audit M8)', () => {
  it('covers at least six months ahead, so weekend and holiday rules stay right', () => {
    // When this fails: add next year's gazetted Putrajaya public holidays to malaysiaHolidays.ts.
    const end = Date.parse(`${HOLIDAY_COVERAGE_END}T23:59:59+08:00`);
    expect(end - Date.now()).toBeGreaterThan(SIX_MONTHS_MS);
  });

  it('uses real calendar dates as keys', () => {
    for (const day of Object.keys(MALAYSIA_HOLIDAYS)) {
      expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day);
    }
  });

  it('takes no online booking past the last covered day', () => {
    const base = {
      name: 'Ujian', contact: '0123456789', meals: ['lunch'], quantity: 60, time: '12:00', lang: 'en',
    };
    const now = Date.parse('2026-12-22T00:00:00+08:00');
    const inside = validateOrderPayload({ ...base, eventDate: HOLIDAY_COVERAGE_END }, now);
    expect(inside.errors.filter((e) => e.field === 'date')).toEqual([]);

    const next = new Date(`${HOLIDAY_COVERAGE_END}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const outside = validateOrderPayload({ ...base, eventDate: next.toISOString().slice(0, 10) }, now);
    expect(outside.valid).toBe(false);
    expect(outside.errors.find((e) => e.field === 'date')?.message).toContain(HOLIDAY_COVERAGE_END);
  });
});
