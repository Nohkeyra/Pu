import { describe, expect, it } from 'vitest';
import { documentFileName, getDisplayInvoiceNo, getOrderDocumentNo } from './utils';
import { issuedInvoiceNumber } from './invoiceBatch';

const LONG_ID = 'aB3dE5fG7hJ9kL1mN3pQ';

describe('document numbers shown to people are never invented', () => {
  it('uses stored numbers in order: consolidated page, invoice, official, quotation', () => {
    expect(getOrderDocumentNo({ consolidatedInvoiceNo: 'RW260007', invoiceNo: 'RW260001', quoteNo: 'QT1' })).toBe('RW260007');
    expect(getOrderDocumentNo({ invoiceNo: 'RW260001', officialInvoiceNo: 'RW260002', quoteNo: 'QT1' })).toBe('RW260001');
    expect(getOrderDocumentNo({ officialInvoiceNo: 'RW260002', quoteNo: 'QT1' })).toBe('RW260002');
    expect(getOrderDocumentNo({ quoteNo: 'QT 2026-56789' })).toBe('QT 2026-56789');
  });

  it('shows the translated label, never a number built from the document ID, when none is stored', () => {
    for (const status of ['pending', 'approved', 'billed']) {
      const order = { id: LONG_ID, status, invoiceNo: '  ' };
      expect(getOrderDocumentNo(order)).toBe('');
      const shown = getDisplayInvoiceNo(order, 'Belum berinvois');
      expect(shown).toBe('Belum berinvois');
      expect(shown).not.toMatch(/RW|QT|\d{4}-/);
    }
  });

  it('names files only with a real number', () => {
    expect(documentFileName('Invoice', 'RW260001')).toBe('Invoice_RW260001.pdf');
    expect(documentFileName('Quotation', undefined)).toBe('Quotation.pdf');
    expect(documentFileName('Invoice', 'RW260001', '_rev')).toBe('Invoice_RW260001_rev.pdf');
    expect(documentFileName('Quotation', 'QT/1')).toBe('Quotation_QT_1.pdf');
  });
});

describe('issuedInvoiceNumber', () => {
  const billed = { status: 'billed', totalAmount: 1200 };
  it('is empty until an invoice is issued, even with a reserved number', () => {
    expect(issuedInvoiceNumber({ status: 'approved', totalAmount: 0, invoiceNo: 'RW266789' })).toBe('');
    expect(issuedInvoiceNumber({ status: 'pending', quoteNo: 'QT1' } as never)).toBe('');
  });
  it('reads the individual number, or the consolidated page number', () => {
    expect(issuedInvoiceNumber({ ...billed, invoiceNo: 'RW260001' })).toBe('RW260001');
    expect(issuedInvoiceNumber({ ...billed, invoiceBatchNo: 'RW260010', consolidatedInvoiceNo: 'RW260011' })).toBe('RW260011');
  });
});
