/**
 * The self-test anyone can run, a guest too. Every check does the real thing it names, reads only,
 * and answers with a short code, never a message that could carry something private.
 */
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Network } from '@capacitor/network';
import { PushNotifications } from '@capacitor/push-notifications';
import type { User } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { app, db } from '@/firebaseConfig';
import { getApiUrl } from '@/lib/api';
import { readAdminClaim } from '@/lib/adminClaim';
import { compareVersions, CURRENT_APP_VERSION } from '@/services/updateService';

export const SELF_TEST_IDS = [
  'network', 'backend', 'authentication', 'session', 'firebase', 'firestore',
  'notifications', 'location', 'menu', 'storage', 'version',
] as const;
/** What a check says that cannot run without an account. */
export const NEEDS_SIGN_IN = 'needs-sign-in';
/** A guest's list: one check more, for whoever cannot get in, and the three that need an account last. */
export const GUEST_TEST_IDS = [
  'network', 'backend', 'signin_service', 'firebase', 'notifications', 'location', 'menu', 'storage', 'version',
  'authentication', 'session', 'firestore',
] as const;
export type SelfTestId = (typeof GUEST_TEST_IDS)[number];
export type SelfTestStatus = 'pass' | 'fail' | 'warning' | 'not_tested';
export interface SelfTestResult { id: SelfTestId; status: SelfTestStatus; error: string }

type Outcome = [SelfTestStatus, string?];
const CHECK_TIMEOUT_MS = 20_000;
const SLOW_MS = 5_000;

/** "auth/network-request-failed", "permission-denied", "timeout"; never the message. */
export function errorCode(error: unknown): string {
  const known = error as { code?: unknown; name?: unknown } | null;
  if (typeof known?.code === 'string' && known.code) {
    return /^(unavailable|auth\/network-request-failed)$/.test(known.code) ? 'offline' : known.code.slice(0, 60);
  }
  const name = typeof known?.name === 'string' ? known.name : '';
  // What fetch throws without a connection. The message is only read here, never sent.
  if (name === 'TypeError' && /fetch|network|load failed/i.test(error instanceof Error ? error.message : '')) return 'offline';
  return name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : name.slice(0, 60) || 'error';
}

const get = (path: string, headers?: HeadersInit) =>
  fetch(getApiUrl(path), { cache: 'no-store', headers, signal: AbortSignal.timeout(CHECK_TIMEOUT_MS - 5_000) });

interface SelfAnswer { session: string; database: string; push: 'ok' | 'none' | 'other' | 'invalid' | 'unavailable' }

const sha256 = async (text: string) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
  byte => byte.toString(16).padStart(2, '0'),
).join('');

/** Asked once and shared by the three checks that need the server's side. */
async function askServer(user: User): Promise<{ status: number; answer: SelfAnswer | null }> {
  const address = localStorage.getItem('wawasan_fcm_token')?.trim();
  const path = address ? `/api/diagnostics/self?device=${await sha256(address)}` : '/api/diagnostics/self';
  const response = await get(path, { Authorization: `Bearer ${await user.getIdToken()}` });
  return { status: response.status, answer: response.ok ? await response.json() as SelfAnswer : null };
}

async function network(): Promise<Outcome> {
  if (!Capacitor.isNativePlatform()) return navigator.onLine ? ['pass'] : ['fail', 'offline'];
  return (await Network.getStatus()).connected ? ['pass'] : ['fail', 'offline'];
}

async function backend(): Promise<Outcome> {
  const started = Date.now();
  const response = await get('/readyz');
  if (!response.ok) return ['fail', `HTTP ${response.status}`];
  return Date.now() - started > SLOW_MS ? ['warning', 'slow'] : ['pass'];
}

/** Asks Firebase's sign-in service for this app's public settings: no account, no e-mail, nothing kept. */
async function signInService(): Promise<Outcome> {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(app.options.apiKey ?? '')}`,
    { cache: 'no-store', signal: AbortSignal.timeout(CHECK_TIMEOUT_MS - 5_000) },
  );
  return response.ok ? ['pass'] : ['fail', `HTTP ${response.status}`];
}

async function authentication(user: User): Promise<Outcome> {
  // A new token from Firebase, so an old cached one cannot pass for a working sign-in.
  return (await user.getIdToken(true)) ? ['pass'] : ['fail', 'no-token'];
}

async function session(user: User, server: ReturnType<typeof askServer>): Promise<Outcome> {
  const { status } = await server;
  if (status !== 200) return [status === 401 ? 'fail' : 'warning', `HTTP ${status}`];
  // An admin's panel needs its own server session besides the Firebase sign-in.
  if (await readAdminClaim(user) && !localStorage.getItem('wawasan_admin_token')) return ['warning', 'admin-session-missing'];
  return ['pass'];
}

async function firebase(): Promise<Outcome> {
  // A public document read from Google's servers, not from the phone's cache.
  await getDocFromServer(doc(db, 'app_config', 'version'));
  return ['pass'];
}

async function firestore(user: User, server: ReturnType<typeof askServer>): Promise<Outcome> {
  await getDocFromServer(doc(db, 'users', user.uid));
  const answer = await server.then(value => value.answer, () => null);
  return answer?.database === 'fail' ? ['fail', 'server-database'] : ['pass'];
}

async function notifications(enabled: boolean, server: ReturnType<typeof askServer>): Promise<Outcome> {
  if (!Capacitor.isNativePlatform()) return ['not_tested', 'web'];
  const allowed = (await PushNotifications.checkPermissions()).receive === 'granted';
  if (!allowed) return ['warning', 'not-allowed'];
  if (!enabled) return ['warning', 'turned-off'];
  if (!localStorage.getItem('wawasan_fcm_token')) return ['fail', 'no-device-address'];
  const push = (await server).answer?.push;
  if (push === 'ok') return ['pass'];
  if (push === 'other') return ['warning', 'other-device'];
  return push === 'none' || push === 'invalid' ? ['fail', `server-${push}`] : ['warning', 'not-confirmed'];
}

/** A guest has no notifications yet, so only whether the phone would let them in, and a no is not a fault. */
async function guestNotifications(): Promise<Outcome> {
  if (!Capacitor.isNativePlatform()) return ['not_tested', 'web'];
  return (await PushNotifications.checkPermissions()).receive === 'granted' ? ['pass'] : ['not_tested', 'not-allowed'];
}

/** Never asks for permission, and the position stays on the phone. */
async function location(): Promise<Outcome> {
  const allowed = Capacitor.isNativePlatform()
    ? (await Geolocation.checkPermissions()).location === 'granted'
    : (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted';
  if (!allowed) return ['not_tested', 'no-permission'];
  try {
    await Geolocation.getCurrentPosition({ timeout: 10_000, maximumAge: 60_000 });
    return ['pass'];
  } catch (error) {
    return ['warning', errorCode(error) === '3' ? 'timeout' : 'no-position'];
  }
}

async function menu(): Promise<Outcome> {
  const response = await get('/api/menu');
  if (!response.ok) return ['fail', `HTTP ${response.status}`];
  const data = await response.json() as { items?: unknown[]; isDefault?: boolean };
  if (!data.items?.length) return ['fail', 'empty'];
  return data.isDefault ? ['warning', 'built-in-list'] : ['pass'];
}

async function storage(): Promise<Outcome> {
  const key = 'wawasan_self_test';
  const value = String(Date.now());
  localStorage.setItem(key, value);
  const kept = localStorage.getItem(key) === value;
  localStorage.removeItem(key);
  return kept ? ['pass'] : ['fail', 'not-kept'];
}

async function version(): Promise<Outcome> {
  const response = await get('/api/app-version');
  const latest = response.ok ? String((await response.json()).latestVersion || '') : '';
  if (!latest) return ['not_tested', 'unknown'];
  return compareVersions(latest, CURRENT_APP_VERSION) > 0 ? ['warning', `latest ${latest}`] : ['pass'];
}

async function settle(id: SelfTestId, work: () => Promise<Outcome>): Promise<SelfTestResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const [status, error = ''] = await Promise.race([
      work(),
      new Promise<Outcome>(resolve => { timer = setTimeout(() => resolve(['fail', 'timeout']), CHECK_TIMEOUT_MS); }),
    ]);
    return { id, status, error };
  } catch (error) {
    return { id, status: 'fail', error: errorCode(error) };
  } finally {
    clearTimeout(timer);
  }
}

type Checks = Record<SelfTestId, () => Promise<Outcome>>;
type AccountChecks = Pick<Checks, 'authentication' | 'session' | 'firestore' | 'notifications'>;

function accountChecks(user: User, notificationsOn: boolean): AccountChecks {
  const server = askServer(user);
  server.catch(() => undefined);
  return {
    authentication: () => authentication(user),
    session: () => session(user, server),
    firestore: () => firestore(user, server),
    notifications: () => notifications(notificationsOn, server),
  };
}

function guestChecks(): AccountChecks {
  const needsSignIn = async (): Promise<Outcome> => ['not_tested', NEEDS_SIGN_IN];
  return { authentication: needsSignIn, session: needsSignIn, firestore: needsSignIn, notifications: guestNotifications };
}

/** Without a user it is the guest's list, and nothing is asked in anyone's name. */
export function runSelfTest(
  user: User | null,
  notificationsOn: boolean,
  onResult: (result: SelfTestResult) => void = () => {},
): Promise<SelfTestResult[]> {
  const checks: Checks = {
    network, backend, signin_service: signInService, firebase, location, menu, storage, version,
    ...(user ? accountChecks(user, notificationsOn) : guestChecks()),
  };
  return Promise.all((user ? SELF_TEST_IDS : GUEST_TEST_IDS).map(async id => {
    const result = await settle(id, checks[id]);
    onResult(result);
    return result;
  }));
}
