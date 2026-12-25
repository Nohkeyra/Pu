/** Page modules a web visit can open on. The import paths match the lazy routes, so nothing loads twice. */
const ENTRY_PAGES: Record<string, () => Promise<unknown>> = {
  '/app': () => import('@/pages/CustomerDashboard'),
  '/order': () => import('@/pages/OrderPage'),
  '/login': () => import('@/pages/LoginPage'),
  '/profile': () => import('@/pages/ProfilePage'),
  '/settings': () => import('@/pages/SettingsPage'),
  '/calendar': () => import('@/pages/CalendarPage'),
  '/admin': () => import('@/pages/AdminPage'),
};

/** The route in a HashRouter address, without its query. Anything unknown opens the landing page. */
export function entryRoute(hash: string): string {
  const path = hash.replace(/^#/, '').split(/[?#]/)[0];
  return Object.keys(ENTRY_PAGES).includes(path) ? path : '/';
}

/**
 * Loads the first page while the splash is showing, so the splash opens straight onto it.
 * Never rejects: the lazy route retries and reports a failed download itself.
 */
export async function preloadEntryPage(hash: string): Promise<void> {
  try {
    await (ENTRY_PAGES[entryRoute(hash)] ?? (() => import('@/pages/LandingPage')))();
  } catch {
    /* The route's own loader takes over. */
  }
}
