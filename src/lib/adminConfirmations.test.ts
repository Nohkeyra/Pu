import { describe, expect, it } from 'vitest';
import type { Order } from '@/types';
import { billingConfirmation, deliveryDayConfirmation, paymentConfirmation } from './adminConfirmations';

const order = { id: 'o1', to: 'Syarikat Contoh', name: 'Contoh', email: 'akaun@contoh.invalid', status: 'pending', eventDate: '2027-01-12' } as Order;

describe('questions before an admin step', () => {
  it('reads out the total and the recipient before an invoice is issued', () => {
    const asked = billingConfirmation(order, 750, 'individual', 'bm');
    expect(asked.title).toBe('Syarikat Contoh: RM 750.00');
    expect(asked.message).toBe('Invois RW dikeluarkan dan dihantar ke akaun@contoh.invalid.');
  });

  it('says when nothing is emailed, held for later, or repriced', () => {
    expect(billingConfirmation({ ...order, email: '' }, 750, 'individual', 'bm').message).toContain('tiada e-mel');
    expect(billingConfirmation({ ...order, email: 'pic@example.com', financeEmail: 'kewangan@example.com' }, 750, 'individual', 'bm').message)
      .toBe('Invois RW dikeluarkan dan dihantar ke kewangan@example.com, salinan ke pic@example.com.');
    expect(billingConfirmation(order, 750, 'consolidated', 'bm').message).toContain('belum dikeluarkan');
    const issued = { ...order, status: 'billed', invoiceNo: 'RW260001', invoiceDocumentId: 'doc' } as Order;
    expect(billingConfirmation(issued, 800, 'individual', 'bm').message).toContain('RW260001 akan berubah');
  });

  it('names the invoice before it is marked as paid', () => {
    expect(paymentConfirmation({ ...order, totalAmount: 750 }, 'RW260001', true, 'bm'))
      .toMatchObject({ title: 'RW260001 (RM 750.00)', message: 'Tandakan invois ini sebagai dibayar?' });
  });

  it('asks about a delivery only on another day, by Malaysian time', () => {
    expect(deliveryDayConfirmation(order, 'bm', new Date('2027-01-12T00:30:00+08:00'))).toBeNull();
    expect(deliveryDayConfirmation(order, 'bm', new Date('2027-01-11T23:30:00+08:00'))?.title).toBe('Majlis ini bukan hari ini');
  });
});
