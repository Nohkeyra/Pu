/** Routing policy: public website retains the landing page; APK has an auth entry. */
export function getNativeStartRoute(hasCustomerSession: boolean, hasAdminSession: boolean): '/admin' | '/app' | '/login' {
  if (hasAdminSession) return '/admin';
  return hasCustomerSession ? '/app' : '/login';
}

export function getCustomerHomePath(isNative: boolean, isSignedIn: boolean): '/app' | '/' {
  return isNative || isSignedIn ? '/app' : '/';
}

/** Platform navigation policy: the APK uses the bottom tab bar only; the web uses the top navigation only. */
export function usesBottomNavigation(isNative: boolean): boolean {
  return isNative;
}

export type CustomerNavId = 'home' | 'order' | 'profile' | 'calendar' | 'settings';
export type AdminNavId = 'today' | 'orders' | 'schedule' | 'more';

/** Which primary destination a pathname belongs to. Shared by the APK tab bar and the web top navigation. */
export function getCustomerNavId(pathname: string, isAdmin: boolean): CustomerNavId | AdminNavId | null {
  // The restaurant keeps its own four destinations on every page; the calendar is its Jadual.
  if (isAdmin) {
    if (pathname.startsWith('/calendar')) return 'schedule';
    if (pathname.startsWith('/settings') || pathname.startsWith('/order')) return 'more';
    return pathname.startsWith('/admin') ? 'today' : null;
  }
  if (pathname === '/' || pathname === '/home' || pathname === '/main' || pathname === '/app') return 'home';
  if (pathname.startsWith('/order')) return 'order';
  if (pathname.startsWith('/calendar')) return 'calendar';
  if (pathname.startsWith('/profile')) return 'profile';
  if (pathname.startsWith('/settings')) return 'settings';
  return null;
}

export function getCustomerBookingPath(bookingId?: string) {
  return bookingId ? `/profile?${new URLSearchParams({ booking: bookingId })}` : '/profile';
}

const DEEP_LINK_ROUTES = new Set(['/order', '/admin', '/login', '/profile', '/settings', '/calendar', '/home', '/app', '/kewangan', '/']);
const APP_LINK_HOSTS = new Set(['restoran-wawasan-bio.onrender.com', 'wawasanhub.vercel.app']);

/** Parse the schemes/hosts used by AndroidManifest without adding the scheme host to the route. */
export function getDeepLinkRoute(value: string): string | null {
  try {
    const url = new URL(value);
    const customScheme = url.protocol === 'wawasan:' || url.protocol === 'wawasanpakusop:';
    if (customScheme ? url.host !== 'app' : url.protocol !== 'https:' || !APP_LINK_HOSTS.has(url.hostname)) return null;
    const inner = url.hash.startsWith('#/') ? new URL(url.hash.slice(1), 'https://app.local') : null;
    const pathname = inner?.pathname || url.pathname || '/';
    if (!DEEP_LINK_ROUTES.has(pathname)) return null;
    const search = inner?.search || url.search;
    const hash = inner?.hash || (inner ? '' : url.hash);
    return pathname + search + hash;
  } catch {
    return null;
  }
}

/** Push payloads select existing screens only; they never supply an arbitrary URL. */
export function getPushNotificationRoute(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const { type, orderId, status } = payload as { type?: unknown; orderId?: unknown; status?: unknown };
  if (type === 'order_status') {
    // The restaurant's own words are read in the inbox, where the answer button is.
    if (status === 'message') return '/profile?inbox=open';
    const bookingId = typeof orderId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(orderId) ? orderId : undefined;
    return getCustomerBookingPath(bookingId);
  }
  if (type === 'new_order' || type === 'cancel_requested' || type === 'invoice_email_failed' || type === 'customer_reminder') return '/admin';
  // Owner alert ("Buka diagnostik sistem"): diagnostics live on the Settings page.
  if (type === 'operational_exception') return '/settings';
  return null;
}
