import { Share } from '@capacitor/share';
import { Capacitor } from '@capacitor/core';
import { safeCopyToClipboard } from '@/lib/utils';


/**
 * The web app customers are sent to (no trailing slash). Needed because
 * window.location.origin resolves to http://localhost inside the Capacitor
 * WebView on native builds, which is never a usable link to share.
 * Not the API server: it sleeps when idle, so a customer's first open would hang.
 */
export const PROD_ORIGIN = 'https://wawasanhub.vercel.app';

/**
 * Live public URL of the deployed order form. This is a plain web link that
 * opens in ANY browser — customers do not need the app installed. The site is
 * a HashRouter SPA, so the order form lives at the #/order route.
 */
export const ORDER_FORM_URL = `${PROD_ORIGIN}/#/order`;

/**
 * Canonical shareable URL that opens the (empty) order form so the customer
 * can fill in their own order details.
 */
export const buildOrderFormUrl = (): string => ORDER_FORM_URL;

/**
 * Resolves a shareable absolute URL for the given in-app hash route (e.g.
 * '#/order'), always pointing at the real production origin rather than
 * window.location.origin, which is unusable (http://localhost) on native.
 */
export const buildShareableUrl = (hash: string): string => `${PROD_ORIGIN}/${hash}`;

export type ShareOrderOutcome = 'shared' | 'copied' | 'cancelled';

function isShareCancelError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === 'AbortError' || /cancel/i.test(err.message);
}

/**
 * Trigger the system's native share sheet (Android ACTION_SEND / iOS share) to
 * send the customer a link to the order form. Falls back to the Web Share API,
 * then to clipboard, when the native Capacitor Share plugin is unavailable
 * (e.g. a desktop browser).
 *
 * The customer taps the link and it opens the live order form in their browser
 * (or the app, if installed) — they enter their own details, no manual data
 * entry on your side. Order confirmation reaches them by email.
 */
export const shareOrderForm = async (
  opts?: { title?: string; message?: string; dialogTitle?: string }
): Promise<ShareOrderOutcome> => {
  const url = buildOrderFormUrl();
  const title = opts?.title?.trim() || 'Restoran Wawasan Pak Usop';
  const rawMessage = opts?.message?.trim() || `Place your order here: ${url}`;
  const hasUrlInMessage = rawMessage.includes(url);
  const shareText = (hasUrlInMessage ? rawMessage.replace(url, '').trim() : rawMessage) || undefined;
  const clipboardPayload = hasUrlInMessage ? rawMessage : `${rawMessage}\n${url}`;

  // Preferred: native share sheet (WhatsApp, SMS, email, etc.)
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({
        title,
        text: shareText,
        url,
        dialogTitle: opts?.dialogTitle?.trim() || 'Share order form',
      });
      return 'shared';
    } catch (err) {
      if (isShareCancelError(err)) return 'cancelled';
    }
  }

  // Web fallback: Web Share API where supported
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await (navigator as Navigator & { share: (d: ShareData) => Promise<void> })
        .share({ title, text: shareText, url });
      return 'shared';
    } catch (err) {
      if (isShareCancelError(err)) return 'cancelled';
    }
  }

  // Last resort: copy message + URL to clipboard
  const copied = await safeCopyToClipboard(clipboardPayload);
  if (!copied) {
    throw new Error('Could not copy share link to clipboard.');
  }
  return 'copied';
};
