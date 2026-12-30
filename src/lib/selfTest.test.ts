import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({
  native: true, connected: true, push: 'granted', location: 'granted', admin: false, position: vi.fn(async () => ({})),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => phone.native, getPlatform: () => (phone.native ? 'android' : 'web') } }));
vi.mock('@capacitor/network', () => ({ Network: { getStatus: async () => ({ connected: phone.connected }) } }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: { checkPermissions: async () => ({ receive: phone.push }) } }));
vi.mock('@capacitor/geolocation', () => ({ Geolocation: { checkPermissions: async () => ({ location: phone.location }), getCurrentPosition: phone.position } }));
vi.mock('firebase/firestore', () => ({ doc: (_db: unknown, ...path: string[]) => path.join('/'), getDocFromServer: vi.fn(async () => ({})) }));
vi.mock('@/firebaseConfig', () => ({ db: {} }));
vi.mock('@/lib/api', () => ({ getApiUrl: (path: string) => path }));
vi.mock('@/lib/adminClaim', () => ({ readAdminClaim: async () => phone.admin }));
vi.mock('@/services/updateService', () => ({ CURRENT_APP_VERSION: '1.0.0', compareVersions: (a: string, b: string) => a.localeCompare(b) }));

import { errorCode, runSelfTest, SELF_TEST_IDS, type SelfTestResult } from './selfTest';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let answers: Record<string, () => Response>;
const user = { uid: 'u1', getIdToken: vi.fn(async () => 'token') } as never;
const byId = (results: SelfTestResult[]) => Object.fromEntries(results.map(result => [result.id, `${result.status} ${result.error}`.trim()]));

beforeEach(() => {
  Object.assign(phone, { native: true, connected: true, push: 'granted', location: 'granted', admin: false });
  answers = {
    '/readyz': () => json({}),
    '/api/diagnostics/self': () => json({ session: 'ok', database: 'ok', push: 'ok' }),
    '/api/menu': () => json({ items: [{}] }),
    '/api/app-version': () => json({ latestVersion: '1.0.0' }),
  };
  vi.stubGlobal('fetch', vi.fn(async (path: string) => answers[path.split('?')[0]]()));
  const kept = new Map([['wawasan_fcm_token', 'x']]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => { kept.set(key, value); },
    removeItem: (key: string) => { kept.delete(key); },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the self-test', () => {
  it('passes every check on a healthy phone and keeps the order', async () => {
    const results = await runSelfTest(user, true);
    expect(results.map(result => result.id)).toEqual([...SELF_TEST_IDS]);
    expect(results.every(result => result.status === 'pass')).toBe(true);
  });

  it('names what is wrong with a short code', async () => {
    Object.assign(phone, { push: 'denied', location: 'prompt', admin: true });
    answers['/readyz'] = () => json({}, 503);
    answers['/api/menu'] = () => json({ items: [{}], isDefault: true });
    answers['/api/app-version'] = () => json({ latestVersion: '1.0.1' });
    expect(byId(await runSelfTest(user, true))).toMatchObject({
      backend: 'fail HTTP 503',
      session: 'warning admin-session-missing',
      notifications: 'warning not-allowed',
      location: 'not_tested no-permission',
      menu: 'warning built-in-list',
      version: 'warning latest 1.0.1',
    });
    expect(phone.position).not.toHaveBeenCalledTimes(2);
  });

  it('says a dead session and a dead device address are failures', async () => {
    answers['/api/diagnostics/self'] = () => json({}, 401);
    expect(byId(await runSelfTest(user, true)).session).toBe('fail HTTP 401');
    answers['/api/diagnostics/self'] = () => json({ session: 'ok', database: 'ok', push: 'invalid' });
    expect(byId(await runSelfTest(user, true)).notifications).toBe('fail server-invalid');
  });

  it('leaves notifications untested on the web', async () => {
    phone.native = false;
    phone.location = 'denied';
    vi.stubGlobal('navigator', { onLine: false, permissions: { query: async () => ({ state: 'denied' }) } });
    expect(byId(await runSelfTest(user, true))).toMatchObject({ network: 'fail offline', notifications: 'not_tested web', location: 'not_tested no-permission' });
  });

  it('keeps the message of an error to itself', () => {
    expect(errorCode(Object.assign(new Error('ali@example.com'), { code: 'permission-denied' }))).toBe('permission-denied');
    expect(errorCode(new DOMException('x', 'TimeoutError'))).toBe('timeout');
    expect(errorCode(new TypeError('secret'))).toBe('TypeError');
  });

  it('calls a lost connection offline, not by the name of the error', () => {
    expect(errorCode(new TypeError('Failed to fetch'))).toBe('offline');
    expect(errorCode(new TypeError('Load failed'))).toBe('offline');
    expect(errorCode({ code: 'unavailable' })).toBe('offline');
    expect(errorCode({ code: 'auth/network-request-failed' })).toBe('offline');
  });

  it('does not pass notifications that go to another app or phone', async () => {
    answers['/api/diagnostics/self'] = () => json({ session: 'ok', database: 'ok', push: 'other' });
    expect(byId(await runSelfTest(user, true)).notifications).toBe('warning other-device');
    // Only a hash of this phone's address leaves it.
    expect(fetch).toHaveBeenCalledWith(
      '/api/diagnostics/self?device=2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881', expect.anything(),
    );
  });
});
