import type { ComponentType } from 'react';
import { rememberLoadedModule } from '@/lib/lazyWithRetry';
import { HERITAGE_BATIK_PATTERN_URL } from '@/lib/utils';

type PageModule = { default: ComponentType<any> };

/** Pages a web visit can open on, each under the chunk name its lazy route in AppContent uses. */
const ENTRY_PAGES: Record<string, { chunk: string; load: () => Promise<PageModule> }> = {
  '/': { chunk: 'LandingPage', load: () => import('@/pages/LandingPage') },
  '/app': { chunk: 'CustomerDashboard', load: () => import('@/pages/CustomerDashboard') },
  '/order': { chunk: 'OrderPage', load: () => import('@/pages/OrderPage') },
  '/login': { chunk: 'LoginPage', load: () => import('@/pages/LoginPage') },
  '/profile': { chunk: 'ProfilePage', load: () => import('@/pages/ProfilePage') },
  '/settings': { chunk: 'SettingsPage', load: () => import('@/pages/SettingsPage') },
  '/calendar': { chunk: 'CalendarPage', load: () => import('@/pages/CalendarPage') },
  '/kewangan': { chunk: 'FinanceAnswerPage', load: () => import('@/pages/FinanceAnswerPage') },
  '/admin': { chunk: 'AdminPage', load: () => import('@/pages/AdminPage') },
};

/** The route in a HashRouter address, without its query. Anything unknown opens the landing page. */
export function entryRoute(hash: string): string {
  const path = hash.replace(/^#/, '').split(/[?#]/)[0];
  return Object.keys(ENTRY_PAGES).includes(path) ? path : '/';
}

/** The hero pattern is ready to paint, or a second has passed: a decoration never holds the page back. */
async function decodeHeroPattern(): Promise<void> {
  const pattern = new Image();
  pattern.src = HERITAGE_BATIK_PATTERN_URL;
  await Promise.race([pattern.decode().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 1000))]);
}

/**
 * Loads the first page while the splash is showing, so the splash opens straight onto it.
 * Never rejects: the lazy route retries and reports a failed download itself.
 */
export async function preloadEntryPage(hash: string): Promise<void> {
  const route = entryRoute(hash);
  const { chunk, load } = ENTRY_PAGES[route];
  try {
    const [page] = await Promise.all([load(), route === '/' ? decodeHeroPattern() : undefined]);
    rememberLoadedModule(chunk, page);
  } catch {
    /* The route's own loader takes over. */
  }
}
