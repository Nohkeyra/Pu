import { useState } from 'react';

/**
 * True when an invoice number appeared while the component was on screen,
 * i.e. the invoice was just issued, not opened later. Mount the caller with a
 * `key` per order so another order never inherits the first snapshot.
 */
export function useInvoiceJustIssued(invoiceNo: string | null | undefined): boolean {
  const [initial] = useState(() => (invoiceNo || '').trim());
  const current = (invoiceNo || '').trim();
  return Boolean(current) && current !== initial;
}
