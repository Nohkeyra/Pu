import type { Page } from '@playwright/test';

/**
 * Runs the web build as the APK does: Capacitor sees an Android bridge, so
 * Capacitor.isNativePlatform() is true and the app picks its APK presentation
 * (bottom tab bar, Back button, wawasan-native class). Plugins answer from
 * localStorage; no device or network is involved. The welcome screen is marked
 * as already passed, and the WebView session as already started, so the test opens
 * its route directly instead of being sent through the cold-start entry gate.
 * The Keyboard plugin's listeners are kept so a test can raise the soft keyboard
 * with setAndroidKeyboard(), as the device would.
 */
export async function installAndroidShell(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('wawasan_native_welcome_completed_session_v1', 'true');
    sessionStorage.setItem('wawasan_app_initialized', 'true');
    const listeners: Record<string, ((data: unknown) => void)[]> = {};
    let nextCallback = 0;
    Object.assign(window, {
      __androidKeyboardListeners: listeners,
      androidBridge: { postMessage() { /* no native host in tests */ } },
      Capacitor: {
        PluginHeaders: [
          { name: 'Preferences', methods: ['get', 'set', 'remove'].map(name => ({ name, rtype: 'promise' })) },
          { name: 'SplashScreen', methods: [{ name: 'hide', rtype: 'promise' }] },
          { name: 'Keyboard', methods: [{ name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }] },
        ],
        nativeCallback: (plugin: string, method: string, options: { eventName?: string }, callback: (data: unknown) => void) => {
          if (plugin === 'Keyboard' && method === 'addListener' && options?.eventName) {
            (listeners[options.eventName] ??= []).push(callback);
          }
          return String(++nextCallback);
        },
        nativePromise: async (plugin: string, method: string, input?: { key: string; value: string }) => {
          if (plugin !== 'Preferences' || !input) return undefined;
          const key = `CapacitorStorage.${input.key}`;
          if (method === 'get') return { value: localStorage.getItem(key) };
          if (method === 'remove') localStorage.removeItem(key);
          if (method === 'set') localStorage.setItem(key, input.value);
          return undefined;
        },
      },
    });
  });
}

/** Raise (height > 0) or lower (0) the emulated Android soft keyboard. */
export async function setAndroidKeyboard(page: Page, keyboardHeight: number) {
  await page.evaluate(height => {
    const listeners = (window as unknown as { __androidKeyboardListeners: Record<string, ((data: unknown) => void)[]> }).__androidKeyboardListeners;
    const events = height > 0 ? ['keyboardWillShow', 'keyboardDidShow'] : ['keyboardWillHide', 'keyboardDidHide'];
    for (const name of events) for (const listener of listeners[name] ?? []) listener({ keyboardHeight: height });
  }, keyboardHeight);
}
