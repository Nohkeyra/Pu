import { describe, expect, it } from 'vitest';
import {
  extractAdviceAmounts,
  hasPaymentAdviceWording,
  invoicesWithMatchingAmount,
  stripQuotedReply,
  adviceInvoiceForOrder,
  canRecordOrderPayment,
  extractInvoiceNumbers,
  isAllowedSender,
  isUnreviewedAdvice,
  parseAllowedDomains,
  senderDomain,
} from './paymentAdvice';

describe('extractInvoiceNumbers', () => {
  it('finds distinct RW numbers in order, tolerating one space and case', () => {
    expect(extractInvoiceNumbers('Invoice RW260012, rw 260013 and RW260012 again')).toEqual(['RW260012', 'RW260013']);
  });

  it('ignores numbers that are not six digits or are glued to other text', () => {
    expect(extractInvoiceNumbers('RW26001 RW2600123 XRW260012 QT260001')).toEqual([]);
  });
});

describe('sender checks', () => {
  it('reads the domain from a display-name From header', () => {
    expect(senderDomain('Accounts Payable <ap@Petronas.com.my>')).toBe('petronas.com.my');
    expect(senderDomain('ap@petronas.com')).toBe('petronas.com');
    expect(senderDomain('not an address')).toBe('');
  });

  it('parses the allow-list and ignores malformed entries', () => {
    expect(parseAllowedDomains(' petronas.com.my, @Petronas.com ,bad, ')).toEqual(['petronas.com.my', 'petronas.com']);
    expect(parseAllowedDomains(undefined)).toEqual([]);
  });

  it('allows exact domains and their subdomains only', () => {
    const allowed = ['petronas.com.my'];
    expect(isAllowedSender('ap@petronas.com.my', allowed)).toBe(true);
    expect(isAllowedSender('ap@finance.petronas.com.my', allowed)).toBe(true);
    expect(isAllowedSender('ap@fakepetronas.com.my', allowed)).toBe(false);
    expect(isAllowedSender('ap@petronas.com.my.evil.test', allowed)).toBe(false);
    expect(isAllowedSender('ap@petronas.com.my', [])).toBe(false);
  });
});

describe('adviceInvoiceForOrder', () => {
  const issued = { status: 'billed', invoiceNo: 'RW260012', totalAmount: 1200, billedAt: '2026-12-01' };

  it('matches the invoice actually issued for the order', () => {
    expect(adviceInvoiceForOrder(issued, ['RW260012'])).toBe('RW260012');
  });

  it('matches an order on a consolidated invoice by its page number only', () => {
    const consolidated = { ...issued, invoiceNo: '', invoiceBatchNo: 'BATCH-1', consolidatedInvoiceNo: 'RW260020' };
    expect(adviceInvoiceForOrder(consolidated, ['RW260020'])).toBe('RW260020');
    expect(adviceInvoiceForOrder({ ...consolidated, invoiceNo: 'RW260012' }, ['RW260012'])).toBe('');
    // Consolidated orders keep the "approved" status after the batch is saved.
    expect(adviceInvoiceForOrder({ ...consolidated, status: 'approved' }, ['RW260020'])).toBe('RW260020');
  });

  it('leaves orders that are not invoiced, deleted, already paid or not named', () => {
    expect(adviceInvoiceForOrder({ ...issued, status: 'pending' }, ['RW260012'])).toBe('');
    expect(adviceInvoiceForOrder({ ...issued, status: 'cancelled' }, ['RW260012'])).toBe('');
    expect(adviceInvoiceForOrder({ ...issued, deletedByAdmin: true }, ['RW260012'])).toBe('');
    expect(adviceInvoiceForOrder({ ...issued, paymentStatus: 'paid' }, ['RW260012'])).toBe('');
    expect(adviceInvoiceForOrder({ ...issued, totalAmount: 0 }, ['RW260012'])).toBe('');
    expect(adviceInvoiceForOrder(issued, ['RW260013'])).toBe('');
  });
});

describe('status helpers', () => {
  it('allows manual payment records on invoiced orders only', () => {
    expect(canRecordOrderPayment({ status: 'delivered' })).toBe(true);
    expect(canRecordOrderPayment({ status: 'pending' })).toBe(false);
    expect(canRecordOrderPayment({ status: 'approved' })).toBe(false);
    expect(canRecordOrderPayment({ status: 'approved', invoiceBatchNo: 'BATCH-1' })).toBe(true);
    expect(canRecordOrderPayment({ status: 'pending', invoiceBatchNo: 'BATCH-1' })).toBe(false);
  });

  it('treats received and needs_review advice as unreviewed', () => {
    expect(isUnreviewedAdvice('received')).toBe(true);
    expect(isUnreviewedAdvice('needs_review')).toBe(true);
    expect(isUnreviewedAdvice('matched')).toBe(false);
    expect(isUnreviewedAdvice('reviewed')).toBe(false);
  });
});

describe('advice text checks', () => {
  it('drops quoted earlier emails in common reply formats', () => {
    expect(stripQuotedReply('Paid RW260012\n> RW260013 quoted')).toBe('Paid RW260012');
    expect(stripQuotedReply('Noted\n-----Original Message-----\nRW260012')).toBe('Noted');
    expect(stripQuotedReply('Noted\nFrom: Wawasan <a@b.test>\nSent: Monday\nRW260012')).toBe('Noted');
    expect(stripQuotedReply('Noted\nPada Isnin, Wawasan menulis:\nRW260012')).toBe('Noted');
    expect(stripQuotedReply('Payment Advice\nFrom: Finance Dept\nRW260012')).toContain('RW260012');
  });

  it('recognises payment and remittance advice wording in English and Malay', () => {
    expect(hasPaymentAdviceWording('PAYMENT ADVICE - PETRONAS')).toBe(true);
    expect(hasPaymentAdviceWording('Remittance details')).toBe(true);
    expect(hasPaymentAdviceWording('Notis Pembayaran')).toBe(true);
    expect(hasPaymentAdviceWording('Re: Invoice RW260012 query')).toBe(false);
  });

  it('reads amounts in sen and ignores dates and invoice numbers', () => {
    expect(extractAdviceAmounts('RM 1,200 and MYR1200.50 and 3,400.75 on 18.12.2026 for RW260012')).toEqual([120000, 120050, 340075]);
  });

  it('matches an invoice by its own amount or by the total of all invoices', () => {
    const totals = new Map([['RW260012', 120000], ['RW260013', 30050]]);
    expect(invoicesWithMatchingAmount(totals, [150050])).toEqual(['RW260012', 'RW260013']);
    expect(invoicesWithMatchingAmount(totals, [120000])).toEqual(['RW260012']);
    expect(invoicesWithMatchingAmount(totals, [99])).toEqual([]);
    expect(invoicesWithMatchingAmount(new Map([['RW260012', 0]]), [0])).toEqual([]);
  });
});
