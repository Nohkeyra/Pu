import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const web = vi.hoisted(() => ({
  getAnalytics: vi.fn(() => ({ id: 'web-analytics' })),
  isSupported: vi.fn(async () => true),
  logEvent: vi.fn(),
  setAnalyticsCollectionEnabled: vi.fn(),
  setUserId: vi.fn(),
  setUserProperties: vi.fn(),
}));
const native = vi.hoisted(() => ({
  setEnabled: vi.fn(async () => {}),
  logEvent: vi.fn(async () => {}),
  setCurrentScreen: vi.fn(async () => {}),
  setUserId: vi.fn(async () => {}),
  setUserProperty: vi.fn(async () => {}),
}));
const platform = vi.hoisted(() => ({ isNative: false }));

vi.mock('firebase/analytics', () => web);
vi.mock('@capacitor-firebase/analytics', () => ({ FirebaseAnalytics: native }));
vi.mock('../firebaseConfig', () => ({
  app: {},
  get isNative() { return platform.isNative; },
}));

function memoryStorage(seed: Record<string, string> = {}) {
  const items = new Map(Object.entries(seed));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); },
    items,
  };
}

async function load(seed: Record<string, string> = {}, isNative = false) {
  platform.isNative = isNative;
  const storage = memoryStorage(seed);
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  const analytics = await import('./analyticsService');
  // Importing starts analytics; let that start finish.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { analytics, storage };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('usage analytics choice', () => {
  it('collects by default and sends events on the web', async () => {
    const { analytics, storage } = await load();
    await vi.waitFor(() => expect(web.getAnalytics).toHaveBeenCalledTimes(1));
    expect(analytics.isAnalyticsEnabled()).toBe(true);
    await analytics.logEvent('order_checkout_step', { step_number: 1 });
    expect(web.logEvent).toHaveBeenCalledTimes(1);
    expect(storage.items.get(analytics.ANALYTICS_PREFERENCE_KEY)).toBe('true');
  });

  it('never starts web analytics, or sends anything, once switched off', async () => {
    const { analytics } = await load({ wawasan_usage_analytics: 'false' });
    expect(web.getAnalytics).not.toHaveBeenCalled();
    await analytics.logEvent('purchase');
    await analytics.logScreenView('Home');
    await analytics.setAnalyticsUserId('customer-1');
    await analytics.setAnalyticsUserProperty('role', 'customer');
    expect(web.logEvent).not.toHaveBeenCalled();
    expect(web.setUserId).not.toHaveBeenCalled();
    expect(web.setUserProperties).not.toHaveBeenCalled();
  });

  it('pauses and resumes web collection when the switch changes', async () => {
    const { analytics, storage } = await load();
    await vi.waitFor(() => expect(web.getAnalytics).toHaveBeenCalledTimes(1));
    await analytics.setAnalyticsEnabled(false);
    expect(web.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith({ id: 'web-analytics' }, false);
    expect(storage.items.get(analytics.ANALYTICS_PREFERENCE_KEY)).toBe('false');
    await analytics.logEvent('purchase');
    expect(web.logEvent).not.toHaveBeenCalled();

    await analytics.setAnalyticsEnabled(true);
    expect(web.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith({ id: 'web-analytics' }, true);
    await analytics.logEvent('purchase');
    expect(web.logEvent).toHaveBeenCalledTimes(1);
  });

  it('starts web analytics when switched on after starting switched off', async () => {
    const { analytics } = await load({ wawasan_usage_analytics: 'false' });
    await analytics.setAnalyticsEnabled(true);
    expect(web.getAnalytics).toHaveBeenCalledTimes(1);
    await analytics.logEvent('purchase');
    expect(web.logEvent).toHaveBeenCalledTimes(1);
  });

  it('applies the stored choice to native collection at launch and on change', async () => {
    const { analytics } = await load({ wawasan_usage_analytics: 'false' }, true);
    expect(native.setEnabled).toHaveBeenCalledWith({ enabled: false });
    await analytics.logEvent('purchase');
    expect(native.logEvent).not.toHaveBeenCalled();
    await analytics.setAnalyticsEnabled(true);
    expect(native.setEnabled).toHaveBeenLastCalledWith({ enabled: true });
    await analytics.logEvent('purchase');
    expect(native.logEvent).toHaveBeenCalledTimes(1);
  });

  it('keeps an earlier opt-out, then ignores the shared Developer Mode key', async () => {
    const { analytics, storage } = await load({ developerMode: 'true' });
    expect(analytics.isAnalyticsEnabled()).toBe(false);
    expect(web.getAnalytics).not.toHaveBeenCalled();
    storage.items.set('developerMode', 'false');
    expect(analytics.isAnalyticsEnabled()).toBe(false);
  });
});
