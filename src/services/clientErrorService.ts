/**
 * Sends an error the app hit to our own server, where the admin reads it under System health.
 * The server cleans and counts; here only the same error is not sent twice in one run.
 */
import { Capacitor } from '@capacitor/core';
import { getApiUrl } from '@/lib/api';
import { CURRENT_APP_VERSION } from './updateService';

const PER_RUN = 5;
/** Browser noise, and pages left open across an update: nothing the admin can act on. */
const NOISE = /ResizeObserver loop|^Error: Script error|dynamically imported module|Loading chunk|Importing a module script failed/i;
const sent = new Set<string>();

/** The app's pages live behind the #; what follows a ? may name an order, so it stays on the phone. */
export const currentScreen = () => window.location.hash.replace(/^#/, '').split('?')[0] || window.location.pathname;

export async function reportClientError(error: Error): Promise<void> {
  const message = `${error.name}: ${error.message}`;
  if (sent.size >= PER_RUN || sent.has(message) || NOISE.test(message)) return;
  sent.add(message);
  try {
    await fetch(getApiUrl('/api/client-errors'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        app: 'pu',
        version: CURRENT_APP_VERSION,
        device: `${Capacitor.getPlatform()} ${/Android [^;)]+; ([^;)]+)/.exec(navigator.userAgent)?.[1] || ''}`.trim(),
        screen: currentScreen(),
        message,
        stack: error.stack || '',
      }),
    });
  } catch {
    // Offline or blocked: the error stays in Crashlytics on the phone.
  }
}
