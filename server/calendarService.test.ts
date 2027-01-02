import { beforeEach, describe, expect, it, vi } from 'vitest';

const google = vi.hoisted(() => ({ events: new Map<string, Record<string, any>>() }));
vi.mock('googleapis', () => {
  const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });
  const events = {
    insert: async ({ requestBody }: any) => {
      if (google.events.has(requestBody.id)) throw httpError(409);
      google.events.set(requestBody.id, requestBody);
      return { data: requestBody };
    },
    update: async ({ eventId, requestBody }: any) => {
      if (!google.events.has(eventId)) throw httpError(404);
      google.events.set(eventId, { ...requestBody, id: eventId });
      return { data: requestBody };
    },
  };
  return { google: { auth: { JWT: class {} }, calendar: () => ({ events }) } };
});

import { calendarEventIdentity, resolveCalendarStart, syncGoogleCalendarEvent } from './calendarService.js';
import { getFirestore, type OrderData } from './firebaseAdmin.js';

describe('calendar synchronization identity and date', () => {
  it('uses one deterministic identity per order and calendar', () => {
    const id = calendarEventIdentity('primary', 'order-1');
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(calendarEventIdentity('primary', 'order-1')).toBe(id);
    expect(calendarEventIdentity('primary', 'order-2')).not.toBe(id);
    expect(calendarEventIdentity('other', 'order-1')).not.toBe(id);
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

describe('one Google Calendar event per order', () => {
  const ref = () => getFirestore().collection('orders').doc('order-1');
  const order = { name: 'Aminah', quantity: 50, meals: ['lunch'], eventDate: '2027-02-01', time: '12:00', status: 'pending' };
  const read = async () => (await ref().get()).data() as OrderData;

  beforeEach(async () => {
    google.events.clear();
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_EMAIL', 'calendar@example.test');
    vi.stubEnv('GOOGLE_CALENDAR_PRIVATE_KEY', 'test-key');
    vi.stubEnv('GOOGLE_CALENDAR_ID', 'cal');
    await ref().set(order);
  });

  it('updates the same event through every status change', async () => {
    for (const status of ['pending', 'approved', 'billed', 'delivered']) {
      await ref().update({ status });
      expect((await syncGoogleCalendarEvent('order-1', await read())).success).toBe(true);
      expect(google.events.size).toBe(1);
      expect([...google.events.values()][0].description).toContain(`Status: ${status.toUpperCase()}`);
    }
    expect((await read()).calendarEventIds).toEqual({ cal: calendarEventIdentity('cal', 'order-1') });
  });

  it('marks a cancelled or rejected order in the title and clears the mark when it is active again', async () => {
    const titles = { cancel_requested: '', cancelled: 'DIBATALKAN | ', rejected: 'DITOLAK | ', approved: '' };
    for (const [status, mark] of Object.entries(titles)) {
      await ref().update({ status });
      await syncGoogleCalendarEvent('order-1', await read());
      expect([...google.events.values()].map(event => event.summary)).toEqual([`${mark}50 Pax | lunch | Aminah`]);
    }
  });

  it('keeps using the latest event of an order synced before this change', async () => {
    google.events.set('old-approved', { id: 'old-approved' });
    await ref().update({ status: 'billed', calendarEventIds: { cal_approved: 'old-approved', approved: 'old-approved', cal: 'old-approved' } });
    expect(await syncGoogleCalendarEvent('order-1', await read())).toEqual({ success: true, eventId: 'old-approved' });
    expect([...google.events.keys()]).toEqual(['old-approved']);
  });

  it('updates instead of duplicating when the saved mapping was lost', async () => {
    await syncGoogleCalendarEvent('order-1', await read());
    await ref().update({ status: 'approved', calendarEventIds: {} });
    expect((await syncGoogleCalendarEvent('order-1', await read())).success).toBe(true);
    expect(google.events.size).toBe(1);
  });
});
