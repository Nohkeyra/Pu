import { describe, expect, it } from 'vitest';
import { isActiveCustomerBooking, opensInProfile, rankCustomerBookings } from './customerBookingFocus';

const now = new Date('2026-11-28T16:30:00Z'); // 29 November in Malaysia
const fixture = (id: string, status: string, date: string, createdAt = '2026-11-25') => ({id,status,date,createdAt});
describe('opening a booking from the calendar', () => {
  const invoice = { userId: 'me', status: 'billed', invoiceNo: 'RW260001', totalAmount: 500 };
  it('opens exactly what the profile lists', () => {
    expect(opensInProfile(invoice, 'me')).toBe(true);
    // Hidden before it was paid: the profile shows it again, so the calendar opens it too.
    expect(opensInProfile({ ...invoice, deletedByUser: true }, 'me')).toBe(true);
    expect(opensInProfile({ ...invoice, deletedByUser: true, paymentStatus: 'paid' }, 'me')).toBe(false);
    expect(opensInProfile(invoice, 'other')).toBe(false);
    // The profile reads userId only, so a record with the older owner field is not in its list.
    expect(opensInProfile({ ...invoice, userId: undefined, uid: 'me' }, 'me')).toBe(false);
  });
});

describe('customer booking focus', () => {
  it('puts delivery and cancellation review before upcoming bookings and completed history', () => {
    const items = [fixture('history','completed','2026-11-28','2026-11-28'),fixture('later','pending','2026-12-03'),fixture('next','approved','2026-11-29'),fixture('old','pending','2026-11-28'),fixture('cancel','cancel_requested','2026-12-04'),fixture('rider','in_transit','2026-11-28')];
    expect(rankCustomerBookings(items, now).map(o=>o.id)).toEqual(['rider','cancel','next','later','old','history']);
    expect(items[0].id).toBe('history');
  });
  it('puts a billed order that is on the way first, and drops it once handed over', () => {
    const items = [fixture('next','approved','2026-11-29'),{...fixture('out','billed','2026-11-28'),deliveryStage:'on_the_way'},{...fixture('done','billed','2026-11-28'),deliveryStage:'delivered'}];
    expect(rankCustomerBookings(items, now).map(o=>o.id)).toEqual(['out','next','done']);
  });
  it('keeps newest visible history when no active bookings remain', () => {
    const items = [fixture('old','delivered','2026-11-25','2026-11-25'),fixture('new','completed','2026-11-26','2026-11-26'),{...fixture('hidden','pending','2026-11-29'),deletedByUser:true}];
    expect(rankCustomerBookings(items, now).map(o=>o.id)).toEqual(['new','old']);
    expect(isActiveCustomerBooking(items[0])).toBe(false);
  });
  it('treats missing and unknown status conservatively and respects aliases', () => {
    expect(isActiveCustomerBooking({})).toBe(true);
    expect(isActiveCustomerBooking({status:'unexpected'})).toBe(true);
    expect(isActiveCustomerBooking({status:'dibatalkan'})).toBe(false);
    expect(isActiveCustomerBooking({status:'diluluskan'})).toBe(true);
  });
});

it('puts an order the restaurant removed with the history, whatever its status was', () => {
  const removed = { ...fixture('removed', 'cancel_requested', '2026-12-01', '2026-11-24'), deletedByAdmin: true };
  const items = [removed, fixture('next', 'approved', '2026-12-02')];
  expect(rankCustomerBookings(items, now).map(o => o.id)).toEqual(['next', 'removed']);
  expect(isActiveCustomerBooking(removed)).toBe(false);
});
