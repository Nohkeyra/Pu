import type { IncomingMessage } from 'node:http';
import firebaseAppletConfig from '../firebase-applet-config.json' with { type: 'json' };

/**
 * Content-Security-Policy, single source for every place the web app runs:
 *
 * - Render (Express + helmet): `helmetContentSecurityPolicy()` sends it as a header.
 * - Vercel (static web) and the APK (Capacitor WebView, served from https://localhost):
 *   neither sends a header for the page, so the Vite build writes the same policy into
 *   dist/index.html as a <meta> tag (`contentSecurityPolicyMeta()`, see vite.config.ts).
 *   Vercel adds frame-ancestors as a header (vercel.json), because a <meta> policy
 *   cannot carry it.
 *
 * Scripts: production allows no inline script and no eval. The app has no inline
 * script left (the theme/startup guard lives in public/theme-boot.js), so nonces are
 * not needed: a nonce only protects inline scripts you still have, and it cannot work
 * on the static Vercel files or inside the APK. `server/contentSecurityPolicy.test.ts`
 * fails if 'unsafe-inline' or 'unsafe-eval' come back into production script-src.
 *
 * Dev (`npm run dev`, Vite middleware) keeps 'unsafe-inline' and 'unsafe-eval':
 * Vite's React refresh preamble is an inline module script. Only the production
 * build ships to Render, Vercel and the APK.
 */

/** Origins the web app may show in an iframe. Keep this list short: frame-src
 *  falls back to default-src 'self' when absent, which blocks the Visit map. */
export const FRAME_SOURCES = ["'self'", 'https://www.google.com'] as const;

/** External script hosts the production web app needs, and why:
 *  - apis.google.com: Firebase Auth's Google pop-up sign-in (web only; the APK signs in natively).
 *  - www.googletagmanager.com: Firebase Analytics on the web loads gtag.js from here
 *    (Google tag CSP guide). Analytics only starts when the person allows it. */
export const SCRIPT_SOURCES = ["'self'", 'https://apis.google.com', 'https://www.googletagmanager.com'] as const;

const DEV_ONLY_SCRIPT_SOURCES = ["'unsafe-inline'", "'unsafe-eval'"] as const;

const AI_STUDIO_FRAME_ANCESTORS =
  "'self' https://aistudio.google.com https://*.aistudio.google.com https://ai.studio https://*.ai.studio https://*.googleusercontent.com https://*.scf.usercontent.goog";

const HOSTNAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

/** https origins for Firebase Auth domains. The Google pop-up sign-in loads
 *  `https://<authDomain>/__/auth/iframe`, so each auth domain the bundle may use
 *  must be in frame-src. Anything that is not a plain host name is dropped, so an
 *  env value can never add other directives or keywords to the policy. */
export function authDomainFrameSources(authDomains: ReadonlyArray<string | undefined>): string[] {
  const origins = authDomains
    .map((domain) => domain?.trim().toLowerCase())
    .filter((domain): domain is string => Boolean(domain && HOSTNAME.test(domain)))
    .map((domain) => `https://${domain}`);
  return [...new Set(origins)];
}

/** Every Firebase Auth domain a build may use: the build-time env values the web
 *  bundle reads (src/firebaseConfig.ts) and the committed fallback. */
export function firebaseAuthDomains(env: Record<string, string | undefined>): Array<string | undefined> {
  return [
    env.VITE_FIREBASE_AUTH_DOMAIN,
    env.VITE_PREVIEW_FIREBASE_AUTH_DOMAIN,
    env.FIREBASE_AUTH_DOMAIN,
    firebaseAppletConfig.authDomain,
  ];
}

export interface PolicyOptions {
  production: boolean;
  authDomains: ReadonlyArray<string | undefined>;
  /** True only when this server itself runs inside a Google AI Studio preview
   *  (APPLET_ID set). Production never lets AI Studio frame the app (audit L11). */
  aiStudioPreview?: boolean;
  /** True only for the real-stack browser test: a preview build and server that talk
   *  to the Firebase emulators on this machine (see `localFirebaseEmulatorBuild`). Adds
   *  the two emulator origins to connect-src and drops upgrade-insecure-requests,
   *  which would turn their http:// URLs into https://. script-src stays the same. */
  localFirebaseEmulators?: boolean;
}

/** Firestore and Auth emulator origins, as firebase.json and src/firebaseConfig.ts set them. */
export const LOCAL_FIREBASE_EMULATOR_ORIGINS = ['http://127.0.0.1:8080', 'http://127.0.0.1:9099'] as const;

/** Whether a Vite build is the real-stack test build. It needs both flags, so no
 *  production build (which never sets VITE_FIREBASE_PREVIEW) can carry the wider policy. */
export function localFirebaseEmulatorBuild(env: Record<string, string | undefined>): boolean {
  if (env.VITE_LOCAL_FIREBASE_EMULATORS !== 'true') return false;
  if (env.VITE_FIREBASE_PREVIEW !== 'true') {
    throw new Error('VITE_LOCAL_FIREBASE_EMULATORS=true needs VITE_FIREBASE_PREVIEW=true: only a preview build may talk to the local emulators.');
  }
  return true;
}

/** Browser features the web app may use. It needs location (delivery address and
 *  rider tracking) and nothing below. Render and Vercel send the same value. */
export const PERMISSIONS_POLICY = 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)';
export const REFERRER_POLICY = 'strict-origin-when-cross-origin';

/** The policy shared by the Render header and the build's meta tag (everything
 *  except the header-only frame-ancestors). */
export function baseDirectives(options: PolicyOptions): Record<string, string[]> {
  const emulatorOrigins = options.localFirebaseEmulators ? [...LOCAL_FIREBASE_EMULATOR_ORIGINS] : [];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': options.production ? [...SCRIPT_SOURCES] : [...SCRIPT_SOURCES, ...DEV_ONLY_SCRIPT_SOURCES],
    // Inline event-handler attributes (onclick="...") are never allowed.
    'script-src-attr': ["'none'"],
    // style-src keeps 'unsafe-inline': motion, toasts, Leaflet and eruda inject <style>
    // and style attributes at run time. Inline CSS cannot run code; the script rules
    // above are what stop an injected script.
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
    // Production: no plain http images and no unencrypted ws: sockets (audit L11). The
    // dev server keeps ws: for Vite's live reload. upgrade-insecure-requests below turns
    // any http image URL into https before this list is checked.
    'img-src': options.production ? ["'self'", 'data:', 'blob:', 'https:'] : ["'self'", 'data:', 'blob:', 'https:', 'http:'],
    'connect-src': options.production
      ? ["'self'", 'https:', 'wss:', ...emulatorOrigins]
      : ["'self'", 'https:', 'wss:', 'ws:', ...emulatorOrigins],
    'frame-src': [...new Set([...FRAME_SOURCES, ...authDomainFrameSources(options.authDomains)])],
    'worker-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'upgrade-insecure-requests': [],
  };
  if (options.localFirebaseEmulators) delete directives['upgrade-insecure-requests'];
  return directives;
}

const camelCase = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** helmet options for Render. */
export function helmetContentSecurityPolicy(options: PolicyOptions) {
  const directives: Record<string, Array<string | ((req: IncomingMessage) => string)>> = {};
  for (const [name, values] of Object.entries(baseDirectives(options))) {
    directives[camelCase(name)] = values;
  }
  directives.frameAncestors = [
    (req: IncomingMessage) =>
      options.aiStudioPreview &&
      (req as IncomingMessage & { detectedPlatform?: string }).detectedPlatform === 'google_ai_studio_preview'
        ? AI_STUDIO_FRAME_ANCESTORS
        : "'self'",
  ];
  return { useDefaults: false, directives };
}

/** The production policy as a <meta http-equiv="Content-Security-Policy"> value. */
export function contentSecurityPolicyMeta(
  authDomains: ReadonlyArray<string | undefined>,
  localFirebaseEmulators = false,
): string {
  return Object.entries(baseDirectives({ production: true, authDomains, localFirebaseEmulators }))
    .map(([name, values]) => [name, ...values].join(' '))
    .join('; ');
}

/** Header Vercel sends for every page: a <meta> policy cannot set frame-ancestors. */
export const VERCEL_FRAME_ANCESTORS_HEADER = "frame-ancestors 'self'";

/** Executable inline <script> blocks in an HTML document (JSON data blocks such as
 *  schema.org JSON-LD do not run and are ignored). The production policy blocks
 *  these, so the build fails if one appears (vite.config.ts). */
export function findInlineScripts(html: string): string[] {
  const found: string[] = [];
  // Judge each opening tag by its attributes alone, so the body and however the
  // end tag is written (</script >, missing) cannot hide an inline script.
  for (const match of html.matchAll(/<script\b([^>]*)>/gi)) {
    const attributes = match[1];
    if (/\bsrc\s*=/i.test(attributes)) continue;
    const type = attributes.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1]?.toLowerCase();
    if (type && type !== 'module' && type !== 'text/javascript' && type !== 'application/javascript') continue;
    found.push(html.slice(match.index, match.index + 120));
  }
  return found;
}
