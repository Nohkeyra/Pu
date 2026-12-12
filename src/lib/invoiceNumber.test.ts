import { describe, expect, it } from 'vitest';
import { formatOfficialInvoiceNo, isOfficialInvoiceNo, malaysiaYear } from './invoiceNumber';

describe('official invoice number', () => {
  it('is RW + two-digit year + four-digit serial', () => {
    expect(formatOfficialInvoiceNo(2026, 1)).toBe('RW260001');
    expect(formatOfficialInvoiceNo(2027, 9999)).toBe('RW279999');
    expect(isOfficialInvoiceNo('RW260001')).toBe(true);
    expect(isOfficialInvoiceNo('RW00001')).toBe(false);
    expect(isOfficialInvoiceNo('RW 2026-00001')).toBe(false);
    expect(() => formatOfficialInvoiceNo(2026, 10000)).toThrow();
    expect(() => formatOfficialInvoiceNo(2026, 0)).toThrow();
  });

  it('takes the year in Malaysia time', () => {
    // 31 Dec 2026 17:00 UTC is already 1 Jan 2027 in Kuala Lumpur.
    expect(malaysiaYear(new Date('2026-12-31T17:00:00Z'))).toBe(2027);
    expect(malaysiaYear(new Date('2026-12-31T15:59:00Z'))).toBe(2026);
  });
});
