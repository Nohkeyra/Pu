import { describe, expect, it } from 'vitest';
import { invoiceRecipients, isInvalidFinanceEmail, normalizeFinanceEmail, withBatchFinanceEmail } from './invoiceRecipients';

const customer = 'Aina@agensi.example';
const finance = 'kewangan@agensi.example';

describe('finance email', () => {
  it('accepts exactly one plain address', () => {
    expect(normalizeFinanceEmail('  Kewangan@Agensi.Example ')).toBe(finance);
    expect(isInvalidFinanceEmail('')).toBe(false);
    expect(isInvalidFinanceEmail(undefined)).toBe(false);
  });

  it.each([
    'kewangan', 'a@b', `${finance},x@y.com`, `${finance}; x@y.com`, `Kewangan <${finance}>`, `${finance}\r\nBcc: x@y.com`,
    'a b@c.com', '"a,b"@c.com', 'a@-b.com', `${'a'.repeat(140)}@agensi.example`, 5, [finance], { address: finance },
  ])('refuses %j', (value) => {
    expect(normalizeFinanceEmail(value)).toBe('');
    expect(isInvalidFinanceEmail(value)).toBe(true);
  });
});

describe('invoice recipients', () => {
  it('sends to finance with a copy to the customer', () => {
    expect(invoiceRecipients({ email: customer, financeEmail: finance })).toEqual({ to: finance, cc: customer.toLowerCase() });
  });

  it('keeps an order without a finance email exactly as it was', () => {
    expect(invoiceRecipients({ email: customer })).toEqual({ to: customer, cc: '' });
    expect(invoiceRecipients({ email: customer, financeEmail: 'x@y.com,z@y.com' })).toEqual({ to: customer, cc: '' });
    expect(invoiceRecipients({})).toEqual({ to: '', cc: '' });
  });

  it('never mails the same person twice, and needs no customer email', () => {
    expect(invoiceRecipients({ email: finance.toUpperCase(), financeEmail: finance })).toEqual({ to: finance, cc: '' });
    expect(invoiceRecipients({ financeEmail: finance })).toEqual({ to: finance, cc: '' });
  });

  it('takes the one finance address of a consolidated invoice, and none when they differ', () => {
    const order = { id: 'a', invoiceBatchNo: 'RW260001', financeEmail: undefined as string | undefined };
    const named = { ...order, id: 'b', financeEmail: finance };
    expect(withBatchFinanceEmail(order, [order, named]).financeEmail).toBe(finance);
    expect(withBatchFinanceEmail(order, [named, { ...named, financeEmail: 'lain@agensi.example' }])).toBe(order);
    expect(withBatchFinanceEmail(order, [{ ...named, invoiceBatchNo: 'RW260002' }])).toBe(order);
    const alone = { ...order, invoiceBatchNo: undefined };
    expect(withBatchFinanceEmail(alone, [named])).toBe(alone);
  });
});
