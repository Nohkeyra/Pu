import { describe, expect, it } from 'vitest';
import { canHideOwnOrder, isHiddenFromCustomer, isRemovedByRestaurant } from './orderRemoval';

const unpaid = { status: 'billed', invoiceNo: 'RW260001', totalAmount: 500 };

describe('order removal', () => {
  it('lets a customer hide a paid invoice or an order the restaurant removed, nothing else', () => {
    expect(canHideOwnOrder({ ...unpaid, paymentStatus: 'paid' })).toBe(true);
    expect(canHideOwnOrder({ status: 'pending', deletedByAdmin: true })).toBe(true);
    expect(canHideOwnOrder(unpaid)).toBe(false);
    expect(canHideOwnOrder({ status: 'pending' })).toBe(false);
  });

  it('brings a hidden invoice back to the customer while it is unpaid', () => {
    expect(isHiddenFromCustomer({ ...unpaid, deletedByUser: true })).toBe(false);
    expect(isHiddenFromCustomer({ ...unpaid, deletedByUser: true, paymentStatus: 'paid' })).toBe(true);
    expect(isHiddenFromCustomer({ ...unpaid, deletedByUser: true, deletedByAdmin: true })).toBe(true);
    expect(isHiddenFromCustomer(unpaid)).toBe(false);
  });

  it('calls an order removed only where the customer still expected it', () => {
    expect(isRemovedByRestaurant({ status: 'approved', deletedByAdmin: true })).toBe(true);
    expect(isRemovedByRestaurant({ ...unpaid, deletedByAdmin: true })).toBe(true);
    // The restaurant tidying its own list changes nothing for the customer.
    expect(isRemovedByRestaurant({ ...unpaid, paymentStatus: 'paid', deletedByAdmin: true })).toBe(false);
    expect(isRemovedByRestaurant({ status: 'cancelled', deletedByAdmin: true })).toBe(false);
    expect(isRemovedByRestaurant({ status: 'dibatalkan', deletedByAdmin: true })).toBe(false);
    expect(isRemovedByRestaurant({ status: 'completed', deletedByAdmin: true })).toBe(false);
    expect(isRemovedByRestaurant({ status: 'approved' })).toBe(false);
  });
});
