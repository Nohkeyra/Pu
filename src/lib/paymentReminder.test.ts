import { describe, expect, it } from 'vitest';
import { canSendReminder, needsPaymentReminder, reminderDueDays } from './paymentReminder';

const now = Date.parse('2026-12-25T04:00:00Z');
const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();
const billed = { status: 'billed', invoiceNo: 'RW260100', totalAmount: 900, billedAt: daysAgo(31) };

describe('reminderDueDays', () => {
  it('counts the days of an unpaid invoice from day 30', () => {
    expect(reminderDueDays(billed, now)).toBe(31);
    expect(reminderDueDays({ ...billed, billedAt: daysAgo(30) }, now)).toBe(30);
    expect(reminderDueDays({ ...billed, billedAt: daysAgo(29.9) }, now)).toBe(0);
  });

  it('never reminds about an order that is paid, deleted, cancelled or without an invoice', () => {
    expect(reminderDueDays({ ...billed, paymentStatus: 'paid' }, now)).toBe(0);
    expect(reminderDueDays({ ...billed, deletedByAdmin: true }, now)).toBe(0);
    expect(reminderDueDays({ ...billed, status: 'cancelled' }, now)).toBe(0);
    expect(reminderDueDays({ ...billed, status: 'cancel_requested' }, now)).toBe(0);
    expect(reminderDueDays({ ...billed, status: 'approved', invoiceNo: 'QT 1' }, now)).toBe(0);
  });

  it('counts a consolidated invoice from its own date, not from the earlier pricing', () => {
    const batch = { ...billed, status: 'approved', billedAt: undefined, approvedAt: daysAgo(50), invoiceBatchNo: 'RW260101', consolidatedInvoiceNo: 'RW260101' };
    expect(reminderDueDays({ ...batch, invoiceIssuedAt: daysAgo(5) }, now)).toBe(0);
    expect(reminderDueDays({ ...batch, invoiceIssuedAt: daysAgo(33) }, now)).toBe(33);
    expect(reminderDueDays(batch, now)).toBe(50);
  });

  it('is never due when no date is known', () => {
    expect(reminderDueDays({ ...billed, billedAt: undefined }, now)).toBe(0);
  });
});

describe('after a reminder', () => {
  const reminded = (days: number, paymentReminderStatus = 'delivered') => ({ ...billed, paymentReminderStatus, paymentReminderAt: daysAgo(days) });

  it('waits a day before another one, and a week before asking the admin again', () => {
    expect([canSendReminder(billed, now), needsPaymentReminder(billed, now)]).toEqual([true, true]);
    expect([canSendReminder(reminded(0.5), now), needsPaymentReminder(reminded(0.5), now)]).toEqual([false, false]);
    expect([canSendReminder(reminded(2), now), needsPaymentReminder(reminded(2), now)]).toEqual([true, false]);
    expect(needsPaymentReminder(reminded(7), now)).toBe(true);
  });

  it('still asks when the last one failed', () => {
    expect([canSendReminder(reminded(0, 'failed'), now), needsPaymentReminder(reminded(0, 'failed'), now)]).toEqual([true, true]);
  });
});
