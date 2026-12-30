import { describe, expect, it, vi } from 'vitest';
import { verifyAndStoreAdminSession } from './adminSessionService';

const store = new Map<string, string>();
vi.mock('@/lib/preferences', () => ({
  getSecureItem: vi.fn(async (key: string) => store.get(key) ?? null),
  setSecureItem: vi.fn(async (key: string, value: string) => { store.set(key, value); }),
  removeSecureItem: vi.fn(async (key: string) => { store.delete(key); }),
}));
vi.mock('@/firebaseConfig', () => ({ auth: { currentUser: null } }));
vi.mock('@/lib/api', () => ({ getApiUrl: (path: string) => path }));
vi.mock('@/lib/platform', () => ({ isAndroidApk: () => false, isAIStudioPreview: () => false, getAppEnvironment: () => 'web' }));

describe('the admin sign-in check', () => {
  // Found on the phone: the check saved a token, the save announced a sign-in, each screen
  // checked again, and it went on until the server refused (429) and the admin saw the warning.
  it('does not set itself off again when a screen re-checks on the news', async () => {
    const screen = new EventTarget();
    vi.stubGlobal('window', screen);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    let issued = 0;
    const user = {
      getIdToken: vi.fn(async () =>
        `h.${btoa(JSON.stringify({ sub: 'noh', exp: Math.floor(Date.now() / 1000) + 3600, n: issued++ }))}.s`),
    } as never;
    const rechecks: Promise<unknown>[] = [];
    screen.addEventListener('admin:login-state-change', () => {
      if (rechecks.length < 20) rechecks.push(verifyAndStoreAdminSession(user));
    });

    await verifyAndStoreAdminSession(user);
    for (let index = 0; index < rechecks.length; index += 1) await rechecks[index];

    expect(rechecks).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
