import { describe, expect, it } from 'vitest';
import { CLOSED_STATUSES, CONFIRMED_STATUSES, DELIVERY_OPEN_STATUSES, getOrderStatus, INVOICED_STATUSES, UNPRICED_STATUSES, VALID_STATUS_TRANSITIONS } from './orderStatus';

describe('status groups', () => {
  it('say where an order stands', () => {
    expect([...UNPRICED_STATUSES]).toEqual(['pending', 'approved']);
    expect([...DELIVERY_OPEN_STATUSES]).toEqual(['approved', 'billed', 'in_transit']);
    expect([...INVOICED_STATUSES]).toEqual(['billed', 'in_transit', 'delivered', 'completed']);
    expect([...CONFIRMED_STATUSES]).toEqual(['approved', 'billed', 'in_transit', 'delivered', 'completed']);
    expect([...CLOSED_STATUSES]).toEqual(['cancelled', 'rejected']);
  });

  it('a new status must be placed in a group, or be the cancellation request', () => {
    const placed = new Set([...UNPRICED_STATUSES, ...CONFIRMED_STATUSES, ...CLOSED_STATUSES, 'cancel_requested']);
    expect([...placed].sort()).toEqual(Object.keys(VALID_STATUS_TRANSITIONS).sort());
  });
});

describe('order status presentation', () => {
  it.each([
    ['pending', 'Menunggu', 'Pending'], ['approved', 'Diluluskan', 'Approved'],
    ['billed', 'Dibilkan', 'Billed'], ['in_transit', 'Dalam perjalanan', 'On the way'],
    ['delivered', 'Dihantar', 'Delivered'], ['completed', 'Selesai', 'Completed'],
    ['cancel_requested', 'Minta batal', 'Cancel requested'],
    ['cancelled', 'Dibatalkan', 'Cancelled'], ['rejected', 'Ditolak', 'Rejected'],
  ])('labels %s consistently in both languages', (status, bm, en) => {
    expect(getOrderStatus(status, 'bm').label).toBe(bm);
    expect(getOrderStatus(status, 'en').label).toBe(en);
    expect(getOrderStatus(status, 'bm').key).toBe(status);
  });

  it('does not describe a cancellation, completed order or unknown status as pending', () => {
    for (const value of ['cancel_requested', 'completed', 'new-server-state', '__proto__', 'constructor']) {
      expect(getOrderStatus(value, 'en').label).not.toBe('Pending');
    }
    expect(getOrderStatus('new-server-state', 'bm').key).toBe('unknown');
  });

  it('retains legacy missing-status and translated-status compatibility', () => {
    expect(getOrderStatus(undefined, 'en').key).toBe('pending');
    expect(getOrderStatus(' DILULUSKAN ', 'en').key).toBe('approved');
    expect(getOrderStatus('dibilkan', 'bm').key).toBe('billed');
    expect(getOrderStatus('dibatalkan', 'bm').key).toBe('cancelled');
  });
});
