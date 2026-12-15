import { describe, expect, it } from 'vitest';
import { translate } from '@/context/LanguageContext';
import { ADMIN_VIEWS, adminNavigationDestination, adminViewTitleKey, isAdminMoreSubpage, parseAdminView } from './adminViews';

describe('admin views', () => {
  it('gives every view a translated title in both languages (no raw keys in the header)', () => {
    for (const view of ADMIN_VIEWS) {
      const key = adminViewTitleKey(view);
      expect(translate(key, 'en'), view).not.toBe(key);
      expect(translate(key, 'bm'), view).not.toBe(key);
    }
    expect(adminViewTitleKey('payment-advice')).toBe('admin_payment_advice');
  });

  it('keeps More highlighted for pages opened from More', () => {
    expect(isAdminMoreSubpage('menu')).toBe(true);
    expect(isAdminMoreSubpage('payment-advice')).toBe(true);
    expect(adminNavigationDestination('payment-advice')).toBe('more');
    expect(adminNavigationDestination('orders')).toBe('orders');
  });

  it('falls back to Today for unknown or missing views', () => {
    expect(parseAdminView(null)).toBe('today');
    expect(parseAdminView('nope')).toBe('today');
    expect(parseAdminView('payment-advice')).toBe('payment-advice');
  });
});
