import { describe, expect, it } from 'vitest';
import { cancelRequestBlock, isCancellationCharge, parseCancellationCharge, statusAfterDeclinedCancel } from './orderCancellation';

const at = (malaysia: string) => Date.parse(`${malaysia}:00+08:00`);
const order = { status: 'approved', eventDate: '2027-01-12', time: '12:30' };

describe('asking to cancel', () => {
  it('closes 10 hours before the event, by Malaysian time', () => {
    expect(cancelRequestBlock(order, at('2027-01-12T02:30'))).toBeNull();
    expect(cancelRequestBlock(order, at('2027-01-12T02:31'))).toBe('too_late');
    expect(cancelRequestBlock(order, at('2027-01-13T09:00'))).toBe('too_late');
  });

  it('is open to waiting, approved and billed orders, and closed once the food is on its way', () => {
    const now = at('2027-01-02T09:00');
    for (const status of ['pending', 'approved', 'billed']) expect(cancelRequestBlock({ ...order, status }, now)).toBeNull();
    for (const status of ['cancel_requested', 'cancelled', 'rejected', 'completed']) {
      expect(cancelRequestBlock({ ...order, status }, now)).toBe('status');
    }
    expect(cancelRequestBlock({ ...order, deliveryStage: 'on_the_way' }, now)).toBe('on_the_way');
  });

  it('counts from the start of the day when the order has no readable time', () => {
    expect(cancelRequestBlock({ ...order, time: '' }, at('2027-01-11T13:59'))).toBeNull();
    expect(cancelRequestBlock({ ...order, time: '' }, at('2027-01-11T14:01'))).toBe('too_late');
    expect(cancelRequestBlock({ ...order, time: '2:30 PM' }, at('2027-01-12T04:00'))).toBeNull();
  });
});

describe('answering the request', () => {
  it('puts a kept order back where it was', () => {
    for (const status of ['pending', 'approved', 'billed']) expect(statusAfterDeclinedCancel({ statusBeforeCancel: status })).toBe(status);
  });

  it('reads older requests from their own dates', () => {
    expect(statusAfterDeclinedCancel({ approvedAt: 'x', billedAt: 'y' })).toBe('billed');
    expect(statusAfterDeclinedCancel({ approvedAt: 'x' })).toBe('approved');
    expect(statusAfterDeclinedCancel({})).toBe('pending');
    expect(statusAfterDeclinedCancel({ statusBeforeCancel: 'completed' })).toBe('pending');
  });

  it('accepts a charge in ringgit and sen only', () => {
    for (const value of [1, 150, 19.99, 0.1]) expect(isCancellationCharge(value)).toBe(true);
    for (const value of [0, -5, 1.005, Number.NaN, Infinity, '150', 1_000_001]) expect(isCancellationCharge(value)).toBe(false);
  });

  it('reads a typed amount without ever turning a thousand into one', () => {
    expect(parseCancellationCharge('150')).toBe(150);
    expect(parseCancellationCharge(' 1,500.50 ')).toBe(1500.5);
    expect(parseCancellationCharge('1,500')).toBe(1500);
    for (const text of ['', '0', '1,5', '15,00', 'RM 150', '-5', '1e3', '1.234']) expect(parseCancellationCharge(text)).toBeNull();
  });
});
