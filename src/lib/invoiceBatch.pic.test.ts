import { describe, expect, it } from 'vitest';
import { validateInvoiceGroup, type InvoiceRecord } from './invoiceBatch';

const booking: InvoiceRecord = {
  to: 'Example Company Sdn Bhd',
  name: 'Nur Aisyah',
  billingAddress: 'Example billing address',
  email: 'billing@example.com',
};

describe('consolidated invoice PIC validation', () => {
  it('accepts matching company, address, email and normalized PIC', () => {
    expect(validateInvoiceGroup([
      booking,
      { ...booking, name: '  NUR   AISYAH ', email: 'BILLING@example.com' },
    ])).toMatchObject({ company: booking.to, email: booking.email });
  });

  it('rejects different PICs sharing the same corporate mailbox', () => {
    expect(() => validateInvoiceGroup([
      booking, { ...booking, name: 'Ahmad' },
    ])).toThrow(/PIC name/);
  });

  it('rejects a missing PIC in either order', () => {
    for (const orders of [
      [{ ...booking, name: undefined }, booking],
      [booking, { ...booking, name: '   ' }],
      [{ ...booking, name: '' }, { ...booking, name: '' }],
    ]) {
      expect(() => validateInvoiceGroup(orders)).toThrow(/PIC name/);
    }
  });

  it('preserves existing company, billing address and email restrictions', () => {
    for (const change of [
      { to: 'Different company' },
      { billingAddress: 'Different address' },
      { email: 'other@example.com' },
    ]) {
      expect(() => validateInvoiceGroup([booking, { ...booking, ...change }])).toThrow();
    }
  });

  it('accepts a single valid booking and rejects an empty selection', () => {
    expect(validateInvoiceGroup([booking]).email).toBe(booking.email);
    expect(() => validateInvoiceGroup([])).toThrow();
  });
});
