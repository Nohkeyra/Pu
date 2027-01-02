import { describe, expect, it } from 'vitest';
import { dayBooking } from './calendarSessions';

const busy = { breakfast: { count: 2, pax: 60 }, lunch: { count: 1, pax: 40 }, hi_tea: { count: 0, pax: 0 } };
const masked = { breakfast: { count: 1, pax: 0 }, lunch: { count: 1, pax: 0 }, hi_tea: { count: 0, pax: 0 } };
const free = { breakfast: { count: 0, pax: 0 }, lunch: { count: 0, pax: 0 }, hi_tea: { count: 0, pax: 0 } };

describe('calendar day', () => {
  it('tells a customer only whether the day has bookings, even when an older server sends totals', () => {
    expect(dayBooking({ isAdmin: false, answer: busy, orders: 0 })).toEqual({ isBooked: true, pax: 0 });
    expect(dayBooking({ isAdmin: false, answer: masked, orders: 0 })).toEqual({ isBooked: true, pax: 0 });
    expect(dayBooking({ isAdmin: false, own: busy, orders: 2 })).toEqual({ isBooked: true, pax: 0 });
    expect(dayBooking({ isAdmin: false, answer: free, orders: 0 })).toEqual({ isBooked: false, pax: 0 });
    expect(dayBooking({ isAdmin: false, orders: 0 })).toEqual({ isBooked: false, pax: 0 });
  });

  it('gives an admin the total of their own orders', () => {
    expect(dayBooking({ isAdmin: true, answer: masked, own: busy, orders: 3 })).toEqual({ isBooked: true, pax: 100 });
    // The orders are still loading: the day is known to be booked, the total is not.
    expect(dayBooking({ isAdmin: true, answer: masked, orders: 0 })).toEqual({ isBooked: true, pax: 0 });
  });
});
