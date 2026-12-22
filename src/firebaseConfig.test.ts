import { afterEach, describe, expect, it, vi } from 'vitest';

describe('client firebaseConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('does not connect to local emulators in dev preview unless explicitly enabled', async () => {
    vi.resetModules();
    const initializeApp = vi.fn((config) => ({ options: config }));
    const initializeFirestore = vi.fn((_app, _settings, databaseId) => ({ databaseId }));
    const connectFirestoreEmulator = vi.fn();
    const connectAuthEmulator = vi.fn();

    vi.doMock('firebase/app', () => ({ initializeApp }));
    vi.doMock('firebase/firestore', () => ({
      initializeFirestore,
      connectFirestoreEmulator,
      getFirestore: vi.fn(),
      persistentLocalCache: vi.fn((opts) => opts),
      persistentMultipleTabManager: vi.fn(() => ({})),
      persistentSingleTabManager: vi.fn(() => ({})),
      setLogLevel: vi.fn(),
    }));
    vi.doMock('firebase/auth', () => ({
      initializeAuth: vi.fn(() => ({})),
      connectAuthEmulator,
      getAuth: vi.fn(),
      indexedDBLocalPersistence: {},
      browserLocalPersistence: {},
      browserSessionPersistence: {},
      browserPopupRedirectResolver: {},
      inMemoryPersistence: {},
    }));
    vi.doMock('@capacitor/core', () => ({
      Capacitor: { isNativePlatform: () => false },
    }));

    await import('./firebaseConfig');

    expect(connectFirestoreEmulator).not.toHaveBeenCalled();
    expect(connectAuthEmulator).not.toHaveBeenCalled();
    expect(initializeApp).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'restoran-wawasan' })
    );
    expect(initializeFirestore).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      '(default)'
    );
  });

  it('connects to local emulators when VITE_USE_FIREBASE_EMULATORS is true', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_USE_FIREBASE_EMULATORS', 'true');
    const initializeApp = vi.fn((config) => ({ options: config }));
    const initializeFirestore = vi.fn((_app, _settings, databaseId) => ({ databaseId }));
    const connectFirestoreEmulator = vi.fn();
    const connectAuthEmulator = vi.fn();

    vi.doMock('firebase/app', () => ({ initializeApp }));
    vi.doMock('firebase/firestore', () => ({
      initializeFirestore,
      connectFirestoreEmulator,
      getFirestore: vi.fn(),
      persistentLocalCache: vi.fn((opts) => opts),
      persistentMultipleTabManager: vi.fn(() => ({})),
      persistentSingleTabManager: vi.fn(() => ({})),
      setLogLevel: vi.fn(),
    }));
    vi.doMock('firebase/auth', () => ({
      initializeAuth: vi.fn(() => ({})),
      connectAuthEmulator,
      getAuth: vi.fn(),
      indexedDBLocalPersistence: {},
      browserLocalPersistence: {},
      browserSessionPersistence: {},
      browserPopupRedirectResolver: {},
      inMemoryPersistence: {},
    }));
    vi.doMock('@capacitor/core', () => ({
      Capacitor: { isNativePlatform: () => false },
    }));

    await import('./firebaseConfig');

    expect(initializeApp).toHaveBeenCalledWith({
      projectId: 'demo-wawasan',
      apiKey: 'demo-wawasan',
    });
    expect(connectFirestoreEmulator).toHaveBeenCalledWith(expect.anything(), '127.0.0.1', 8080);
    expect(connectAuthEmulator).toHaveBeenCalledWith(
      expect.anything(),
      'http://127.0.0.1:9099',
      { disableWarnings: true }
    );
  });
});
