import { describe, it, expect } from 'vitest';
import { generateOrdersCSV, mapOrderExportRow } from './orderExport';

describe('canonical order export', () => {
  const order = {
    id: 'full-firestore-order-id-123456789', company: 'Sample Company',
    division: 'Finance', customerName: 'Sample Customer', customerEmail: 'customer@example.invalid',
    phone: '0123456789', eventDate: '2026-12-06', dateTime: '2026-12-05T17:30:00Z',
    guests: 20, meals: ['lunch'], preparationType: 'buffet', prices: { lunch: 9 },
    totalAmount: 180, status: 'billed', invoiceNo: 'RW260001', menu: 'Soto', notes: 'No onions',
  };
  it('retains full identifiers, legacy aliases and Malaysia event time', () => {
    expect(mapOrderExportRow(order)).toMatchObject({
      orderId: order.id, clientCompany: order.company, department: 'Finance',
      contactName: order.customerName, contactEmail: order.customerEmail,
      contactPhone: order.phone, paxCount: 20, eventDate: '2026-12-06',
      eventTime: '01:30', invoiceNo: 'RW260001', totalAmount: 180,
    });
    expect(mapOrderExportRow({ ...order, time: '11:00' }).eventTime).toBe('11:00');
  });
  it('writes every export column, including menu and notes, to the CSV', () => {
    const [header, row] = generateOrdersCSV([order]).replace('\uFEFF', '').split('\r\n');
    expect(header.split('","')).toHaveLength(20);
    expect(header).toContain('"Menu Items"');
    expect(row).toContain('"lunch: RM 9.00"');
    expect(row).toContain('"Soto"');
    expect(row).toContain('"No onions"');
  });
  it('keeps CSV formula escaping and canonical values', () => {
    const csv = generateOrdersCSV([{ ...order, company: '=1+1' }]);
    expect(csv).toContain('"\'=1+1"');
    expect(csv).toContain('"RM 180.00"');
    expect(csv).toContain(order.id);
  });
});
