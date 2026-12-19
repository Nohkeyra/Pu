import express from 'express';
import helmet from 'helmet';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAPS_EMBED_URL } from '../src/constants/maps';
import firebaseAppletConfig from '../firebase-applet-config.json';
import {
  FRAME_SOURCES,
  VERCEL_FRAME_ANCESTORS_HEADER,
  PERMISSIONS_POLICY,
  REFERRER_POLICY,
  authDomainFrameSources,
  baseDirectives,
  contentSecurityPolicyMeta,
  findInlineScripts,
  firebaseAuthDomains,
  helmetContentSecurityPolicy,
  localFirebaseEmulatorBuild,
  LOCAL_FIREBASE_EMULATOR_ORIGINS,
} from './contentSecurityPolicy';

const root = resolve(__dirname, '..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');
const authDomains = firebaseAuthDomains({});

function directive(policy: string, name: string): string[] {
  const part = policy.split(';').map((p) => p.trim()).find((p) => p.split(/\s+/)[0] === name);
  return part ? part.split(/\s+/).slice(1) : [];
}

async function renderHeader(production: boolean, detectedPlatform?: string, aiStudioPreview = false): Promise<string> {
  const app = express();
  app.use((req, _res, next) => {
    (req as typeof req & { detectedPlatform?: string }).detectedPlatform = detectedPlatform;
    next();
  });
  app.use(helmet({ contentSecurityPolicy: helmetContentSecurityPolicy({ production, authDomains, aiStudioPreview }) }));
  app.get('/', (_req, res) => res.send('ok'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((done) => server.once('listening', done));
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/`);
    return res.headers.get('content-security-policy') || '';
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
}

describe('content security policy', () => {
  it('allows no inline script and no eval in production (Render header)', async () => {
    const header = await renderHeader(true);
    const scriptSrc = directive(header, 'script-src');
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(directive(header, 'script-src-attr')).toEqual(["'none'"]);
    expect(directive(header, 'object-src')).toEqual(["'none'"]);
    expect(directive(header, 'base-uri')).toEqual(["'self'"]);
  });

  it('allows no inline script and no eval in the build meta tag (Vercel and APK)', () => {
    const meta = contentSecurityPolicyMeta(authDomains);
    expect(meta).not.toContain('unsafe-eval');
    expect(directive(meta, 'script-src')).not.toContain("'unsafe-inline'");
    expect(directive(meta, 'script-src-attr')).toEqual(["'none'"]);
    // frame-ancestors is ignored in a <meta> policy; Render and Vercel send it as a header.
    expect(directive(meta, 'frame-ancestors')).toEqual([]);
  });

  it('keeps the header and the meta tag the same policy', async () => {
    const header = await renderHeader(true);
    const meta = contentSecurityPolicyMeta(authDomains);
    for (const name of Object.keys(baseDirectives({ production: true, authDomains }))) {
      expect(directive(header, name), name).toEqual(directive(meta, name));
    }
  });

  it('relaxes scripts only for the Vite dev server', async () => {
    const scriptSrc = directive(await renderHeader(false), 'script-src');
    expect(scriptSrc).toContain("'unsafe-inline'");
    expect(scriptSrc).toContain("'unsafe-eval'");
  });

  it('allows the Visit section map iframe', () => {
    const origin = new URL(MAPS_EMBED_URL).origin;
    expect(baseDirectives({ production: true, authDomains })['frame-src']).toContain(origin);
  });

  it('keeps frame-src narrow: the map plus the Firebase sign-in frame', () => {
    expect(FRAME_SOURCES).toEqual(["'self'", 'https://www.google.com']);
    expect(baseDirectives({ production: true, authDomains })['frame-src']).toEqual([
      "'self'",
      'https://www.google.com',
      `https://${firebaseAppletConfig.authDomain}`,
    ]);
  });

  it('only accepts plain host names as auth domains', () => {
    expect(
      authDomainFrameSources([
        'Restoran-Wawasan.firebaseapp.com ',
        'restoran-wawasan.firebaseapp.com',
        "evil.example; script-src 'unsafe-inline'",
        '*.example.com',
        'https://x.example.com',
        'localhost',
        undefined,
        '',
      ])
    ).toEqual(['https://restoran-wawasan.firebaseapp.com']);
  });

  it('only lets AI Studio frame the app when this server runs inside its preview', async () => {
    expect(directive(await renderHeader(true, 'google_ai_studio_preview', true), 'frame-ancestors')).toContain(
      'https://aistudio.google.com'
    );
    // Audit L11: on Render (no APPLET_ID) a request that looks like AI Studio gets no framing.
    expect(directive(await renderHeader(true, 'google_ai_studio_preview'), 'frame-ancestors')).toEqual(["'self'"]);
    expect(directive(await renderHeader(true), 'frame-ancestors')).toEqual(["'self'"]);
  });

  it('allows no plain http images or ws: sockets in production (audit L11)', async () => {
    for (const policy of [await renderHeader(true), contentSecurityPolicyMeta(authDomains)]) {
      expect(directive(policy, 'img-src')).not.toContain('http:');
      expect(directive(policy, 'connect-src')).not.toContain('ws:');
      expect(directive(policy, 'connect-src')).toContain('wss:');
    }
    expect(directive(await renderHeader(false), 'connect-src')).toContain('ws:');
  });

  it('adds the local emulators only for the real-stack test build, never by default', () => {
    const prod = contentSecurityPolicyMeta(authDomains);
    for (const origin of LOCAL_FIREBASE_EMULATOR_ORIGINS) expect(prod).not.toContain(origin);
    expect(prod).toContain('upgrade-insecure-requests');

    const local = contentSecurityPolicyMeta(authDomains, true);
    expect(directive(local, 'connect-src')).toEqual(["'self'", 'https:', 'wss:', ...LOCAL_FIREBASE_EMULATOR_ORIGINS]);
    expect(local).not.toContain('upgrade-insecure-requests');
    // Scripts stay exactly as strict as production.
    expect(directive(local, 'script-src')).toEqual(directive(prod, 'script-src'));
    expect(directive(local, 'script-src-attr')).toEqual(["'none'"]);
    expect(baseDirectives({ production: true, authDomains })['connect-src']).not.toContain('http://127.0.0.1:8080');
  });

  it('only builds the emulator policy when the build is also a preview build', () => {
    expect(localFirebaseEmulatorBuild({})).toBe(false);
    expect(localFirebaseEmulatorBuild({ VITE_FIREBASE_PREVIEW: 'true' })).toBe(false);
    expect(localFirebaseEmulatorBuild({ VITE_FIREBASE_PREVIEW: 'true', VITE_LOCAL_FIREBASE_EMULATORS: 'true' })).toBe(true);
    expect(() => localFirebaseEmulatorBuild({ VITE_LOCAL_FIREBASE_EMULATORS: 'true' })).toThrow(/VITE_FIREBASE_PREVIEW/);
  });

  it('keeps Vercel frame-ancestors and browser-feature headers in step with Render', () => {
    const vercel = JSON.parse(read('vercel.json'));
    const headers = vercel.routes[0].headers;
    expect(headers['Content-Security-Policy']).toBe(VERCEL_FRAME_ANCESTORS_HEADER);
    expect(headers['Permissions-Policy']).toBe(PERMISSIONS_POLICY);
    expect(headers['Referrer-Policy']).toBe(REFERRER_POLICY);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });
});

describe('index.html has no inline script', () => {
  const html = read('index.html');

  it('finds none in the source page', () => {
    expect(findInlineScripts(html)).toEqual([]);
  });

  it('loads the startup guard as a file before the app bundle', () => {
    const boot = html.indexOf('<script src="/theme-boot.js"></script>');
    expect(boot).toBeGreaterThan(-1);
    expect(boot).toBeLessThan(html.indexOf('<script type="module"'));
    expect(read('public/theme-boot.js')).toContain("localStorage.getItem('app_theme')");
  });

  it('detects inline scripts but ignores files and JSON data blocks', () => {
    expect(findInlineScripts('<script>alert(1)</script>')).toHaveLength(1);
    expect(findInlineScripts('<script type="module">import "x"</script>')).toHaveLength(1);
    expect(findInlineScripts('<SCRIPT type=text/javascript>x()</SCRIPT>')).toHaveLength(1);
    expect(findInlineScripts('<script >x()</script >')).toHaveLength(1);
    expect(findInlineScripts('<script>x()')).toHaveLength(1);
    expect(findInlineScripts('<script src="/a.js"></script>')).toEqual([]);
    expect(findInlineScripts('<script type="application/ld+json">{}</script>')).toEqual([]);
  });
});
