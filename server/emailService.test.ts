import { describe, expect, it } from 'vitest';
import { getOrderStatusNotificationIcon, getStatusCopy } from './emailService';

describe('getOrderStatusNotificationIcon', () => {
  it('uses the rider icon while an order is in transit', () => {
    expect(getOrderStatusNotificationIcon('in_transit')).toBe('ic_stat_rider');
  });

  it.each(['approved', 'billed'])('uses the invoice icon for %s', (status) => {
    expect(getOrderStatusNotificationIcon(status)).toBe('ic_stat_invoice');
  });

  it('uses the default icon for other and unknown statuses', () => {
    expect(getOrderStatusNotificationIcon('pending')).toBe('ic_stat_wh');
    expect(getOrderStatusNotificationIcon('')).toBe('ic_stat_wh');
  });
});

describe('status email copy', () => {
  // Corporate clients receive these emails: headings and subjects stay plain text (owner, 2026-12-15).
  const pictographs = /\p{Extended_Pictographic}/u;
  const statuses = ['pending', 'approved', 'billed', 'rejected', 'cancellation_requested', 'cancelled', 'delivered', 'in_transit', 'unknown_status'];
  it.each(['en', 'bm'] as const)('has no emoji in %s headings or subjects', (lang) => {
    for (const status of statuses) {
      const copy = getStatusCopy(status, 'Majlis', 'RW260001', lang);
      if (!copy) continue;
      expect(copy.heading).not.toMatch(pictographs);
      expect(copy.subject).not.toMatch(pictographs);
    }
  });
});
