import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Dev servers, previews and browser tests must never reach the production Firebase
 * project. They use the local emulators, or a separate staging project when one is set.
 */
const connected = vi.hoisted(() => ({ projectId: '', emulators: [] as string[], native: false }));

vi.mock('firebase/app', () => ({
  initializeApp: (config: { projectId: string }) => {
    connected.projectId = config.projectId;
    return {};
  },
}));
vi.mock('firebase/firestore', () => ({
  initializeFirestore: () => ({}),
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => connected.emulators.push('firestore'),
  persistentLocalCache: () => ({}),
  persistentMultipleTabManager: () => ({}),
  persistentSingleTabManager: () => ({}),
  setLogLevel: () => {},
}));
vi.mock('firebase/auth', () => ({
  initializeAuth: () => ({}),
  getAuth: () => ({}),
  connectAuthEmulator: () => connected.emulators.push('auth'),
  indexedDBLocalPersistence: {},
  browserLocalPersistence: {},
  browserSessionPersistence: {},
  browserPopupRedirectResolver: {},
  inMemoryPersistence: {},
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => connected.native },
}));

const PREVIEW_KEYS = [
  'VITE_PREVIEW_FIREBASE_PROJECT_ID',
  'VITE_PREVIEW_FIREBASE_API_KEY',
  'VITE_PREVIEW_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
];

async function load() {
  await import('./firebaseConfig');
  return { projectId: connected.projectId, emulators: connected.emulators };
}

describe('client Firebase target', () => {
  beforeEach(() => {
    vi.resetModules();
    connected.projectId = '';
    connected.emulators = [];
    connected.native = false;
    for (const key of PREVIEW_KEYS) vi.stubEnv(key, '');
    vi.stubEnv('VITE_FIREBASE_PREVIEW', '');
    vi.stubEnv('DEV', true);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('keeps the dev server on the local emulators', async () => {
    expect(await load()).toEqual({ projectId: 'demo-wawasan', emulators: ['firestore', 'auth'] });
  });

  it('keeps the real-stack test build on the local emulators', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_FIREBASE_PREVIEW', 'true');
    vi.stubEnv('VITE_LOCAL_FIREBASE_EMULATORS', 'true');
    expect(await load()).toEqual({ projectId: 'demo-wawasan', emulators: ['firestore', 'auth'] });
  });

  it('uses a separate staging project in preview when one is configured', async () => {
    vi.stubEnv('VITE_PREVIEW_FIREBASE_PROJECT_ID', 'wawasan-staging-test');
    vi.stubEnv('VITE_PREVIEW_FIREBASE_API_KEY', 'staging-key');
    vi.stubEnv('VITE_PREVIEW_FIREBASE_AUTH_DOMAIN', 'staging.example.test');
    expect(await load()).toEqual({ projectId: 'wawasan-staging-test', emulators: [] });
  });

  it('refuses the production project as the preview project', async () => {
    vi.stubEnv('VITE_PREVIEW_FIREBASE_PROJECT_ID', 'restoran-wawasan');
    vi.stubEnv('VITE_PREVIEW_FIREBASE_API_KEY', 'other-key');
    vi.stubEnv('VITE_PREVIEW_FIREBASE_AUTH_DOMAIN', 'other.example.test');
    expect((await load()).projectId).toBe('demo-wawasan');
  });

  it('uses production in the released web build and in the APK', async () => {
    vi.stubEnv('DEV', false);
    expect(await load()).toEqual({ projectId: 'restoran-wawasan', emulators: [] });
    vi.resetModules();
    connected.native = true;
    expect(await load()).toEqual({ projectId: 'restoran-wawasan', emulators: [] });
  });
});
