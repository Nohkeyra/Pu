import { describe, expect, it } from 'vitest';
import { getOrderStatusNotificationIcon } from './emailService';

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
