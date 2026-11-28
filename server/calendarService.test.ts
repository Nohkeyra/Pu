import { describe, expect, it } from 'vitest';
import { calendarEventIdentity, resolveCalendarStart } from './calendarService.js';

describe('calendar synchronization identity and date', () => {
  it('uses deterministic identities while preserving status history', () => {
    expect(calendarEventIdentity('primary','order-1','PENDING')).toBe(calendarEventIdentity('primary','order-1','pending'));
    expect(calendarEventIdentity('primary','order-1','approved')).not.toBe(calendarEventIdentity('primary','order-1','pending'));
    expect(calendarEventIdentity('primary','order-1','pending')).toMatch(/^[0-9a-f]{64}$/);
  });
  it('interprets local wall time in Malaysia, never current time', () => {
    expect(resolveCalendarStart({ date: '2026-12-06', time: '11:00' })?.toISOString()).toBe('2026-12-06T03:00:00.000Z');
    expect(resolveCalendarStart({ dateTime: '2026-12-06T11:00' })?.toISOString()).toBe('2026-12-06T03:00:00.000Z');
    expect(resolveCalendarStart({ dateTime: '2026-12-06T11:00:00+08:00' })?.toISOString()).toBe('2026-12-06T03:00:00.000Z');
    expect(resolveCalendarStart({ date: '2026-02-30', time: '11:00' })).toBeNull();
    expect(resolveCalendarStart({ date: '2026-12-06' })).toBeNull();
    expect(resolveCalendarStart({ dateTime: 'invalid' })).toBeNull();
  });
});
