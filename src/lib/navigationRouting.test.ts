import { describe, expect, it } from 'vitest';
import { getCustomerHomePath, getCustomerNavId, getDeepLinkRoute, getNativeStartRoute, getPushNotificationRoute, usesBottomNavigation } from './appEntryRoutes';

// Exercise the routing functions used by the app, not a second menu invented by this test.
describe('app entry policy', () => {
  it.each([
    [false, false, '/login'], [true, false, '/app'],
    [false, true, '/admin'], [true, true, '/admin'],
  ] as const)('customer=%s admin=%s enters %s', (customer, admin, expected) => {
    expect(getNativeStartRoute(customer, admin)).toBe(expected);
  });
  it.each([
    [false, false, '/'], [true, false, '/app'],
    [false, true, '/app'], [true, true, '/app'],
  ] as const)('native=%s signed-in=%s has home %s', (native, member, expected) => {
    expect(getCustomerHomePath(native, member)).toBe(expected);
  });
});

// Regression (2026-12-15): the web rendered the APK bottom tab bar on every page.
describe('primary navigation per platform', () => {
  it('gives the APK the bottom tab bar and the web none (web uses the top navigation)', () => {
    expect(usesBottomNavigation(true)).toBe(true);
    expect(usesBottomNavigation(false)).toBe(false);
  });
  it.each([
    ['/', false, 'home'], ['/app', false, 'home'], ['/order', false, 'order'], ['/calendar', false, 'calendar'],
    ['/calendar', true, 'schedule'], ['/settings', true, 'more'], ['/order', true, 'more'],
    ['/settings', false, 'settings'], ['/profile', false, 'profile'], ['/profile', true, null],
    ['/admin', true, 'today'], ['/admin', false, null], ['/login', false, null],
  ] as const)('marks %s (admin=%s) as %s in both navigations', (path, admin, expected) => {
    expect(getCustomerNavId(path, admin)).toBe(expected);
  });
});

describe('notification action destinations', () => {
  it.each([
    ['order_status', '/profile'], ['new_order', '/admin'], ['cancel_requested', '/admin'],
    ['operational_exception', '/settings?tab=diagnostics'],
  ] as const)('opens %s in %s', (type, route) => expect(getPushNotificationRoute({ type })).toBe(route));
  it('opens the inbox for words that the restaurant typed', () => {
    expect(getPushNotificationRoute({ type: 'order_status', status: 'message', orderId: 'booking-123' })).toBe('/profile?inbox=open');
  });
  it('opens the order referenced by a status notification and retains the generic fallback', () => {
    expect(getPushNotificationRoute({ type: 'order_status', orderId: 'booking-123' })).toBe('/profile?booking=booking-123');
    expect(getPushNotificationRoute({ type: 'order_status', orderId: 'invalid?tab=profile' })).toBe('/profile');
    expect(getPushNotificationRoute({ type: 'order_status', orderId: '' })).toBe('/profile');
  });
  it.each([null, {}, { type: 'test_notification' }, { type: 'unknown', url: 'https://untrusted.invalid' }])(
    'ignores an unknown notification payload %j', payload => expect(getPushNotificationRoute(payload)).toBeNull(),
  );
});

describe('manifest-backed deep links', () => {
  it.each([
    ['wawasan://app/order', '/order'],
    ['wawasanpakusop://app/profile', '/profile'],
    ['wawasan://app', '/'],
    ['wawasan://app/order?from=notification#details', '/order?from=notification#details'],
    ['https://restoran-wawasan-bio.onrender.com/#/order?from=link', '/order?from=link'],
    ['https://wawasanhub.vercel.app/calendar?month=2026-12', '/calendar?month=2026-12'],
    ['https://wawasanhub.vercel.app/settings', '/settings'],
    ['https://wawasanhub.vercel.app/#/kewangan?t=abc&l=bm', '/kewangan?t=abc&l=bm'],
  ])('routes %s to %s', (url, expected) => expect(getDeepLinkRoute(url)).toBe(expected));
  it.each([
    'not a URL', 'javascript:alert(1)', 'wawasan://unrecognized/order',
    'https://untrusted.invalid/order', 'https://restoran-wawasan.pxxl.click/settings', 'https://wawasanhub.vercel.app.evil.invalid/order',
    'https://wawasanhub.vercel.app/unknown', 'https://wawasanhub.vercel.app/#/admin/unknown',
    'https://wawasan.web.app/calendar',
  ])('ignores unsupported URL %s', url => expect(getDeepLinkRoute(url)).toBeNull());
});
