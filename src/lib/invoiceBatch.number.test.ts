import { describe, expect, it } from 'vitest';
import { issuedInvoiceNumber, storedInvoiceNumber } from './invoiceBatch';

// The WhatsApp message and the PDF file name both read storedInvoiceNumber, so an order on a
// consolidated invoice is named by its RW page number in both. Nothing here allocates a number.
describe('storedInvoiceNumber', () => {
  it('uses the consolidated RW page number for an order on a consolidated invoice', () => {
    expect(storedInvoiceNumber({ invoiceBatchNo: 'CB-1', consolidatedInvoiceNo: 'RW260051', invoiceNo: 'RW260050' })).toBe('RW260051');
  });

  it('falls back to the batch number when the page number is missing', () => {
    expect(storedInvoiceNumber({ invoiceBatchNo: 'CB-1', invoiceNo: 'RW260050' })).toBe('CB-1');
  });

  it('uses the official, then the individual number for an individual invoice', () => {
    expect(storedInvoiceNumber({ officialInvoiceNo: 'RW260007', invoiceNo: 'RW260008' })).toBe('RW260007');
    expect(storedInvoiceNumber({ invoiceNo: 'RW260008' })).toBe('RW260008');
    expect(storedInvoiceNumber({})).toBe('');
  });

  it('agrees with issuedInvoiceNumber once the invoice is issued', () => {
    const consolidated = { invoiceBatchNo: 'CB-1', consolidatedInvoiceNo: 'RW260051', status: 'billed', totalAmount: 800 };
    expect(issuedInvoiceNumber(consolidated)).toBe(storedInvoiceNumber(consolidated));
    const individual = { invoiceNo: 'RW260008', status: 'billed', totalAmount: 800, billedAt: '2026-12-10T02:00:00.000Z' };
    expect(issuedInvoiceNumber(individual)).toBe('RW260008');
  });

  it('keeps issuedInvoiceNumber empty for an individual order not yet billed', () => {
    expect(issuedInvoiceNumber({ invoiceNo: 'RW260008', status: 'approved', totalAmount: 0 })).toBe('');
  });
});
