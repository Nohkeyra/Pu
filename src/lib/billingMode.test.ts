import { describe, expect, it } from 'vitest';
import { clientBillingKey, hasIndividualInvoice, isAwaitingConsolidation, orderBillingMode } from './billingMode';

describe('billing mode', () => {
  const priced = { status: 'billed', totalAmount: 150, billedAt: '2026-12-12T00:00:00Z' };

  it('treats only an explicit consolidated flag as consolidated', () => {
    expect(orderBillingMode({})).toBe('individual');
    expect(orderBillingMode({ billingMode: 'monthly' })).toBe('individual');
    expect(orderBillingMode({ billingMode: 'consolidated' })).toBe('consolidated');
  });

  it('knows when an order already has its own invoice', () => {
    expect(hasIndividualInvoice({ ...priced, invoiceNo: 'QT 2026-00001' })).toBe(false);
    expect(hasIndividualInvoice({ ...priced, invoiceNo: 'RW260012', officialInvoiceNo: 'RW260012' })).toBe(true);
    expect(hasIndividualInvoice({ status: 'approved', invoiceNo: 'QT 1', invoiceDocumentId: 'doc' })).toBe(true);
    // An RW reserved at approval by older builds, never billed, is not an issued invoice.
    expect(hasIndividualInvoice({ status: 'approved', invoiceNo: 'RW260005' })).toBe(false);
    // A consolidated page number is not the order's own invoice.
    expect(hasIndividualInvoice({ ...priced, invoiceNo: 'RW260009', invoiceBatchNo: 'RW260020', consolidatedInvoiceNo: 'RW260021' })).toBe(false);
  });

  it('marks priced orders that wait for a consolidated invoice', () => {
    expect(isAwaitingConsolidation({ ...priced, invoiceNo: 'QT 1', billingMode: 'consolidated' })).toBe(true);
    expect(isAwaitingConsolidation({ ...priced, invoiceNo: 'QT 1', billingMode: 'consolidated', invoiceBatchNo: 'RW260030' })).toBe(false);
    expect(isAwaitingConsolidation({ ...priced, invoiceNo: 'QT 1' })).toBe(false);
  });

  it('groups a client by its normalised company name', () => {
    expect(clientBillingKey({ to: '  Gas District Cooling (Putrajaya) Sdn. Bhd. ' }))
      .toBe(clientBillingKey({ to: 'gas district cooling (putrajaya) sdn. bhd.' }));
  });
});
