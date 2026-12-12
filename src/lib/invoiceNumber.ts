/**
 * Official invoice numbers (owner-approved 2026-12-12): "RW" + the last two digits of the
 * year the invoice is issued (Malaysia time) + a four-digit serial that restarts every
 * year. Example: RW260001, RW260002, ... RW270001. Up to 9,999 invoices a year;
 * individual invoices and consolidated pages share the series.
 */
export const OFFICIAL_INVOICE_NO = /^RW\d{6}$/;
export const OFFICIAL_INVOICE_EXAMPLE = 'RW260001';
export const OFFICIAL_SERIAL_MAX = 9999;

export function isOfficialInvoiceNo(value: unknown): value is string {
  return typeof value === 'string' && OFFICIAL_INVOICE_NO.test(value);
}

/** Calendar year in Malaysia, where the business issues its invoices. */
export function malaysiaYear(date: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric' }).format(date));
}

export function formatOfficialInvoiceNo(year: number, serial: number): string {
  if (!Number.isInteger(serial) || serial < 1 || serial > OFFICIAL_SERIAL_MAX) throw new Error('Invalid invoice serial');
  return `RW${String(year % 100).padStart(2, '0')}${String(serial).padStart(4, '0')}`;
}
