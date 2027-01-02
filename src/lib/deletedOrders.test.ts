import { describe, expect, it } from 'vitest';
import { batchDeleteMessage, sortDeletedOrders, wasUnpaidWhenDeleted } from './deletedOrders';

const debt = { id: 'debt', status: 'billed', invoiceNo: 'RW260001', totalAmount: 500, deletedByAdmin: true };
const paid = { ...debt, id: 'paid', paymentStatus: 'paid' };

describe('deleted orders', () => {
  it('puts invoices that were deleted unpaid first', () => {
    expect(wasUnpaidWhenDeleted(debt)).toBe(true);
    expect(wasUnpaidWhenDeleted(paid)).toBe(false);
    expect(sortDeletedOrders([paid, { id: 'old', status: 'cancelled' }, debt]).map(order => order.id)).toEqual(['debt', 'paid', 'old']);
  });

  it('says what a batch delete left behind', () => {
    expect(batchDeleteMessage({ deleted: 3, unpaid: 0, failed: 0 }, true)).toBe('3 tempahan dipadam.');
    expect(batchDeleteMessage({ deleted: 1, unpaid: 2, failed: 1 }, true)).toBe('1 tempahan dipadam. 2 disimpan kerana belum dibayar. 1 gagal dipadam.');
    expect(batchDeleteMessage({ deleted: 0, unpaid: 1, failed: 0 }, false)).toBe('0 orders deleted. 1 kept because it is unpaid.');
  });
});
