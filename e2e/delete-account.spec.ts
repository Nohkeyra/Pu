import fs from 'node:fs';
import { jsPDF } from 'jspdf';
import { test, expect, type Locator, type Page } from '@playwright/test';
import type { Order } from '../src/types';

async function setupCommonRoutes(
  page: Page,
  options: {
    simulateCustomer?: boolean;
    verifiedCustomer?: boolean;
    recoverProfileHistory?: boolean;
    recoverCachedHistory?: boolean;
    customerOrders?: Array<Partial<Order> & { id: string; userId: string }>;
    /** Empty for a customer who only ever used e-mail codes. */
  providerIds?: string[];
  startSignedOut?: boolean;
    adminVerified?: boolean;
  } = {}
) {
  page.on('pageerror', error => console.error('Account fixture:', error.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'blob:' && url.origin === 'http://localhost:3000') return route.continue();
    // Native API URLs are absolute. Let them reach the fixture responses below,
    // while continuing to abort external assets. Every /api/ request is fulfilled
    // locally; no request is continued to a real backend.
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')) return route.abort();

    if (options.simulateCustomer) {
      if (url.pathname === '/src/firebaseConfig.ts') {
        return route.fulfill({
          contentType: 'application/javascript',
          body: `
            const listeners = new Set();
            const mockUser = {
              uid: 'cust_e2e_1',
              email: 'pelanggan.ujian@example.com',
              displayName: 'Pelanggan Ujian',
              emailVerified: ${options.verifiedCustomer === true},
              reload: async () => {},
              providerData: ${JSON.stringify((options.providerIds ?? ['password']).map(providerId => ({ providerId })))},
              getIdToken: async () => 'e2e-mock-token',
            };
            export const isNative = false;
            export const isWorkspace = true;
            export const app = { options: { apiKey: 'e2e-key' } };
            export const db = {};
            export const analytics = null;
            export const auth = {
              currentUser: ${options.startSignedOut === true} ? null : mockUser,
              authStateReady: async () => {},
              __mockUser: mockUser,
              __listeners: listeners,
              __setUser(next) {
                this.currentUser = next;
                for (const cb of listeners) cb(next);
              },
            };
            export default function getApp() { return app; }
          `,
        });
      }

      if (url.pathname.includes('firebase_auth')) {
        return route.fulfill({
          contentType: 'application/javascript',
          body: `
            window.__e2eDeleteEvents = window.__e2eDeleteEvents || [];
            export const EmailAuthProvider = {
              credential: (email, password) => ({ providerId: 'password', email, password }),
            };
            export class GoogleAuthProvider {
              setCustomParameters() {}
              static credential() { return { providerId: 'google.com' }; }
            }
            export class OAuthProvider { constructor(id) { this.providerId = id; } }
            export function onAuthStateChanged(auth, cb) {
              auth.__listeners?.add(cb);
              const t = setTimeout(() => cb(auth.currentUser), 0);
              return () => { clearTimeout(t); auth.__listeners?.delete(cb); };
            }
            export function onIdTokenChanged(auth, cb) {
              return onAuthStateChanged(auth, cb);
            }
            export async function reauthenticateWithCredential(_user, cred) {
              window.__e2eDeleteEvents.push('reauthenticate:' + cred.password);
              if (cred.password !== 'KataLaluanBetul123!') {
                const err = new Error('auth/invalid-credential');
                err.code = 'auth/invalid-credential';
                throw err;
              }
              return { user: _user };
            }
            export async function reauthenticateWithPopup(user) {
              return { user };
            }
            export async function deleteUser(user) {
              window.__e2eDeleteEvents.push('deleteUser:' + user.uid);
            }
            export async function signOut(auth) {
              window.__e2eDeleteEvents.push('signOut');
              auth.__setUser?.(null);
            }
            export async function signInWithEmailAndPassword(auth, _email, password) {
              if (password !== 'SyntheticPass123!') {
                const error = new Error('Invalid fixture credentials');
                error.code = 'auth/invalid-credential';
                throw error;
              }
              auth.__setUser(auth.__mockUser);
              return { user: auth.currentUser };
            }
            export async function createUserWithEmailAndPassword() { return {}; }
            export async function sendPasswordResetEmail() {}
            export async function sendEmailVerification() {}
            export async function signInWithCustomToken(auth, token) {
              window.__e2eDeleteEvents.push('customToken:' + token);
              const user = Object.assign(Object.create(Object.getPrototypeOf(auth.__mockUser)), auth.__mockUser, { emailVerified: true });
              auth.__setUser(user);
              return { user: auth.currentUser };
            }
            export async function signInWithCredential() { return {}; }
            export async function signInWithPopup(auth) { auth.__setUser(auth.__mockUser); return { user: auth.currentUser }; }
            export async function linkWithCredential() { return {}; }
            export async function linkWithPopup() { return {}; }
          `,
        });
      }

      if (url.pathname.includes('firebase_firestore')) {
        return route.fulfill({
          contentType: 'application/javascript',
          body: `
            window.__e2eDeleteEvents = window.__e2eDeleteEvents || [];
            export function doc(_db, col, id) { return { path: col + '/' + id }; }
            export function collection(_db, col) { return { col }; }
            export function where(field, op, val) { return { field, op, val }; }
            export function query(col, clause) { return { col, clause }; }
            export async function getDocFromServer() { return { exists: () => true, data: () => ({}) }; }
            export async function getDoc() { return { exists: () => false, data: () => ({}) }; }
            export async function getDocs(q) {
              const colName = q?.col?.col || '';
              if (colName === 'calendar_notes') {
                return { docs: [{ ref: { path: 'calendar_notes/cust_e2e_1_2026-12-01' } }] };
              }
              if (colName === 'company_presets') {
                return { docs: [{ ref: { path: 'company_presets/preset_e2e_1' } }] };
              }
              return { docs: [] };
            }
            export function writeBatch() {
              const ops = [];
              return {
                delete(ref) { ops.push('deleteDoc:' + ref.path); },
                async commit() { window.__e2eDeleteEvents.push(...ops); },
              };
            }
            export async function deleteDoc(ref) {
              window.__e2eDeleteEvents.push('deleteDoc:' + ref.path);
            }
            export async function setDoc() {}
            export async function updateDoc(ref, fields) {
              window.__e2eProfileChanges ??= [];
              window.__e2eProfileChanges.push({ path: ref.path, fields });
            }
            let historyRequests = 0;
            export function onSnapshot(source, ...args) {
              const [next, fail] = typeof args[0] === 'function' ? args : args.slice(1);
              if (source?.col?.col !== 'orders') return () => {};
              if (!source.clause && ${options.adminVerified === true}) {
                const timer = setTimeout(() => next({ forEach() {} }), 0);
                return () => clearTimeout(timer);
              }
              if (source.clause?.field !== 'userId') return () => {};
              window.__e2eOrderReads = ++historyRequests;
              const simulateError = ${options.recoverProfileHistory === true} && historyRequests === 1;
              const fixtures = ${JSON.stringify(options.customerOrders ?? [])};
              const ownedOrders = fixtures.filter(order => order.userId === source.clause.val);
              const fromCache = ${options.recoverCachedHistory === true} && historyRequests === 1;
              const docs = ownedOrders.map(order => ({ id: order.id, data: () => order }));
              const emit = fromCache => next({ docs, metadata: { fromCache }, forEach: callback => docs.forEach(callback) });
              const confirm = () => emit(false);
              const timer = setTimeout(() => {
                if (simulateError) fail(new Error('Simulated profile history outage'));
                else {
                  emit(fromCache);
                  if (fromCache) {
                    window.__e2eCachedOrdersSeen = true;
                    window.addEventListener('e2e-confirm-orders', confirm, { once: true });
                  }
                }
              }, 250);
              return () => {
                clearTimeout(timer);
                window.removeEventListener('e2e-confirm-orders', confirm);
              };
            }
          `,
        });
      }
    }

    if (url.pathname === '/api/admin/verify') {
      return route.fulfill({
        status: options.adminVerified ? 200 : 401,
        json: options.adminVerified
          ? { success: true, verified: true, admin: true, user: { admin: true, uid: 'admin' } }
          : { success: false, error: 'Unauthorized' },
      });
    }

    if (url.pathname === '/api/user/delete-account') {
      await page.evaluate(() => (window as unknown as { __e2eDeleteEvents: string[] }).__e2eDeleteEvents.push('deleteAccountOnServer'));
      return route.fulfill({ status: 200, json: { success: true } });
    }

    if (url.pathname.startsWith('/api/')) {
      return route.fulfill({
        status: 200,
        json: { success: true, orders: [], sessions: {}, items: [], menuItems: [], settings: {} },
      });
    }

    return route.continue();
  });
}

async function seedAppStorage(
  page: Page,
  options: { language?: 'bm' | 'en'; theme?: 'light' | 'dark'; isAdmin?: boolean } = {}
) {
  await page.addInitScript(({ language = 'bm', theme = 'light', isAdmin = false }) => {
    localStorage.setItem('wawasan_language', language);
    localStorage.setItem('app_theme', theme);
    localStorage.setItem('CapacitorStorage.app_theme', theme);
    localStorage.setItem('wawasan_privacy_acknowledged', 'true');
    localStorage.setItem('wawasan_ghost_demo_seen_v1', '1');
    localStorage.setItem('wawasan_order_tip_dismissed_v1', '1');
    sessionStorage.setItem('wawasan_session_started', 'true');
    sessionStorage.setItem('wawasan_guest_allowed', 'true');
    if (isAdmin) {
      const adminTokenFixture = 'eyJhbGciOiJub25lIn0.eyJ1aWQiOiJhZG1pbiIsImFkbWluIjp0cnVlfQ.e2e_sig';
      localStorage.setItem('wawasan_admin_token', adminTokenFixture);
      localStorage.setItem('CapacitorStorage.wawasan_admin_token', adminTokenFixture);
      localStorage.setItem('wawasan_admin_authenticated', 'true');
    } else {
      localStorage.removeItem('wawasan_admin_token');
      localStorage.removeItem('CapacitorStorage.wawasan_admin_token');
      localStorage.removeItem('wawasan_admin_authenticated');
    }
  }, options);
}

const nativeWelcomeKey = 'wawasan_native_welcome_completed_session_v1';
const legacyNativeWelcomeKey = 'wawasan_native_welcome_completed_v1';

// Use the actual Capacitor platform detection and preference client with a local Android bridge.
async function seedNativeLaunch(page: Page, options: {
  completed?: boolean;
  pauseSplash?: boolean;
  legacyCompleted?: boolean;
  failWelcomeWrite?: boolean;
  /** Registers the StatusBar plugin and records its calls in window.__statusBarCalls. */
  statusBar?: boolean;
} = {}) {
  await page.addInitScript(({ key, legacyKey, completed, pauseSplash, legacyCompleted, failWelcomeWrite, statusBar }) => {
    if (completed) {
      sessionStorage.setItem(key, 'true');
      sessionStorage.setItem('wawasan_app_initialized', 'true');
    }
    if (legacyCompleted) {
      localStorage.setItem(legacyKey, 'true');
      localStorage.setItem(`CapacitorStorage.${legacyKey}`, 'true');
    }
    if (failWelcomeWrite) {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (this === sessionStorage && name === key) throw new Error('Fixture session storage write failed');
        originalSetItem.call(this, name, value);
      };
    }
    Object.assign(window, {
      androidBridge: {},
      Capacitor: {
        PluginHeaders: [
          { name: 'Preferences', methods: ['get', 'set', 'remove'].map(name => ({ name, rtype: 'promise' })) },
          { name: 'SplashScreen', methods: [{ name: 'hide', rtype: 'promise' }] },
          ...(statusBar ? [{ name: 'StatusBar', methods: ['show', 'hide', 'setStyle', 'setBackgroundColor', 'setOverlaysWebView'].map(name => ({ name, rtype: 'promise' })) }] : []),
        ],
        nativePromise: async (plugin: string, method: string, input?: { key: string; value: string }) => {
          if (plugin === 'StatusBar') {
            const calls = ((window as unknown as { __statusBarCalls?: unknown[] }).__statusBarCalls ??= []);
            calls.push({ method, input });
            return;
          }
          if (plugin === 'SplashScreen') {
            if (!pauseSplash) return;
            return new Promise<void>(resolve => Object.assign(window, { __finishStartupSplash: resolve }));
          }
          if (!input) return;
          const storageKey = `CapacitorStorage.${input.key}`;
          if (method === 'get') return { value: localStorage.getItem(storageKey) };
          if (method === 'remove') localStorage.removeItem(storageKey);
          if (method === 'set') localStorage.setItem(storageKey, input.value);
        },
      },
    });
  }, { ...options, key: nativeWelcomeKey, legacyKey: legacyNativeWelcomeKey });
}

async function measureButtonContrast(locator: ReturnType<Page['locator']>): Promise<number> {
  return locator.evaluate((el) => {
    const toRgba = (cssColor: string): [number, number, number, number] => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = cssColor;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };

    const blendOver = (
      fg: [number, number, number, number],
      bg: [number, number, number]
    ): [number, number, number] => [
      Math.round(fg[0] * fg[3] + bg[0] * (1 - fg[3])),
      Math.round(fg[1] * fg[3] + bg[1] * (1 - fg[3])),
      Math.round(fg[2] * fg[3] + bg[2] * (1 - fg[3])),
    ];

    const stack: Element[] = [];
    let cur: Element | null = el;
    while (cur) {
      stack.unshift(cur);
      cur = cur.parentElement;
    }

    let bg: [number, number, number] = [255, 255, 255];
    for (const node of stack) {
      const nodeBg = toRgba(getComputedStyle(node).backgroundColor);
      if (nodeBg[3] > 0) {
        bg = blendOver(nodeBg, bg);
      }
    }

    const fgRgba = toRgba(getComputedStyle(el).color);
    const fg = blendOver(fgRgba, bg);

    const lum = (rgb: [number, number, number]) =>
      rgb
        .map((c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        })
        .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);

    const l1 = lum(fg);
    const l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
}

const fallbackHeadlessShell = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const defaultExpectedShell =
  '/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell';

test.use({
  reducedMotion: 'reduce',
  ...(!fs.existsSync(defaultExpectedShell) && fs.existsSync(fallbackHeadlessShell)
    ? { launchOptions: { executablePath: fallbackHeadlessShell } }
    : {}),
});

test('delete account button is not shown to guest accounts', async ({ page }) => {
  await setupCommonRoutes(page, { adminVerified: false });
  await seedAppStorage(page, { language: 'bm', theme: 'light', isAdmin: false });
  await page.goto('/#/settings');
  await expect(page.locator('#settings-account')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Semuanya dalam satu akaun')).toBeVisible();
  await expect(page.getByRole('button', { name: /Padam akaun|Delete account/i })).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: a guest runs App diagnostics and copies the result; an account gets its own test`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 412, height: 915 });
    await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true });
    const asked: string[] = [];
    page.on('request', request => asked.push(new URL(request.url()).pathname));
    await page.route('**/readyz', route => route.fulfill({ status: 503, json: {} }));
    await page.route('https://identitytoolkit.googleapis.com/**', route => {
      expect(route.request().method()).toBe('GET');
      return route.fulfill({ json: {}, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.route('**/api/menu', route => route.fulfill({ json: { items: [{}] } }));
    await seedAppStorage(page, { language: 'bm', theme });
    await page.goto('/#/settings');
    await page.getByRole('button', { name: 'Diagnostik app' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Jalankan diagnostik' }).click();
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Server restoran' })).toContainText('Gagal');
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Servis log masuk' })).toContainText('Lulus');
    // What needs an account is one line, and never a failure.
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Log masuk, Sesi, Data akaun anda' })).toContainText('Tak diujiPerlu log masuk');
    await expect(dialog.getByRole('status')).toContainText('1 Gagal');
    await dialog.getByRole('button', { name: 'Salin keputusan' }).click();
    await expect(dialog.getByRole('button', { name: 'Disalin' })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('Diagnostik app: Wawasan Hub ');
    expect(copied).toContain('Server restoran: Gagal (HTTP 503)');
    expect(asked.filter(path => path.startsWith('/api/diagnostics'))).toEqual([]);

    // Signing in, or out, while it is open: nobody sees the other one's result.
    const setUser = (signedIn: boolean) => page.evaluate(async value => {
      const { auth } = await import(/* @vite-ignore */ String('/src/firebaseConfig.ts')) as { auth: { __mockUser: unknown; __setUser: (user: unknown) => void } };
      auth.__setUser(value ? auth.__mockUser : null);
    }, signedIn);
    await setUser(true);
    await expect(dialog.getByText('menghantar keputusan kepada admin')).toBeVisible();
    await expect(dialog.getByRole('listitem')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Jalankan diagnostik' }).click();
    await expect(dialog.getByText('Laporan sudah sampai kepada admin.')).toBeVisible();
    await expect(dialog.getByRole('listitem')).toHaveCount(11);
    await expect(dialog.getByText('Salin keputusan')).toHaveCount(0);
    await setUser(false);
    await expect(dialog.getByText('Menyemak app ini tanpa akaun.')).toBeVisible();
    await expect(dialog.getByRole('listitem')).toHaveCount(0);
  });
}

test('delete account button is not shown to admin accounts', async ({ page }) => {
  await setupCommonRoutes(page, { adminVerified: true });
  await seedAppStorage(page, { language: 'bm', theme: 'light', isAdmin: true });
  await page.goto('/#/settings');
  await expect(page.locator('#settings-account')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Admin Wawasan')).toBeVisible();
  await expect(page.getByRole('button', { name: /Padam akaun|Delete account/i })).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: theme-aligned delete account button meets touch target, WCAG AA contrast and 320px responsiveness`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await setupCommonRoutes(page, { simulateCustomer: true });
    await seedAppStorage(page, { language: 'bm', theme });

    await page.goto('/#/settings');
    const deleteBtn = page.getByRole('button', { name: 'Padam akaun', exact: true });
    await expect(deleteBtn).toBeVisible({ timeout: 20_000 });

    const box = await deleteBtn.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);

    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBeLessThanOrEqual(2);

    const triggerRatio = await measureButtonContrast(deleteBtn);
    expect(triggerRatio).toBeGreaterThanOrEqual(4.5);

    await deleteBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('pelanggan.ujian@example.com')).toBeVisible();

    // Fill password so confirm CTA renders in its enabled resting state for contrast check
    await dialog.locator('#delete-account-password').fill('SamplePass123!');
    const confirmBtn = dialog.getByRole('button', { name: 'Padam akaun kekal', exact: true });
    await expect(confirmBtn).toBeEnabled();
    const confirmRatio = await measureButtonContrast(confirmBtn);
    expect(confirmRatio).toBeGreaterThanOrEqual(4.5);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: account deletion sits apart in the last section and Profile keeps one share entry`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCommonRoutes(page, { simulateCustomer: true });
    await seedAppStorage(page, { language: 'en', theme });
    await page.goto('/#/settings');
    const account = page.locator('#settings-account');
    await expect(account.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(account.getByRole('button', { name: 'Delete account', exact: true })).toHaveCount(0);
    const danger = page.locator('#settings-danger');
    await expect(danger.getByRole('heading', { name: 'Danger zone' })).toBeAttached();
    await expect(danger.getByRole('button', { name: 'Delete account', exact: true })).toBeVisible();
    // The danger zone follows every everyday customer section.
    const order = await page.locator('main section.settings-section h2').allTextContents();
    expect(order.at(-1)).toBe('Danger zone');

    await page.goto('/#/profile');
    await expect(page.getByRole('tab', { name: 'Notifications', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Share form', exact: true })).toHaveCount(0);
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: the Usage Analytics switch stores its own choice and keeps it after reload`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCommonRoutes(page, { simulateCustomer: true });
    await seedAppStorage(page, { language: 'en', theme });
    await page.goto('/#/settings');
    const analytics = page.getByRole('switch', { name: 'Usage Analytics' });
    await expect(analytics).toHaveAttribute('aria-checked', 'true', { timeout: 20_000 });
    await analytics.click();
    await expect(analytics).toHaveAttribute('aria-checked', 'false');
    const stored = () => page.evaluate(() => [localStorage.getItem('wawasan_usage_analytics'), localStorage.getItem('developerMode')]);
    // The choice no longer rides on the old shared key.
    await expect.poll(stored).toEqual(['false', null]);
    await page.reload();
    await expect(page.getByRole('switch', { name: 'Usage Analytics' })).toHaveAttribute('aria-checked', 'false', { timeout: 20_000 });
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: both privacy policy views describe analytics and where to switch it off`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCommonRoutes(page, { simulateCustomer: true });
    await seedAppStorage(page, { language: 'en', theme });
    await page.goto('/#/settings');
    await expect(page.locator('#settings-account')).toBeVisible({ timeout: 20_000 });
    // The footer's privacy link opens the full policy with this event.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('app:open-privacy-policy')));
    const footerPolicy = page.getByRole('dialog', { name: 'Privacy Policy & Terms' });
    await expect(footerPolicy.getByRole('heading', { name: /Usage Analytics & Error Reports$/ })).toBeVisible({ timeout: 20_000 });
    await expect(footerPolicy).toContainText('Settings → Usage Analytics');
    await expect(footerPolicy).not.toContainText('strictly used');
    await footerPolicy.getByRole('button', { name: 'I Understand & Continue' }).click();
    await expect(footerPolicy).toHaveCount(0);

    await page.locator('.settings-row', { hasText: 'Privacy Policy' }).getByRole('button').click();
    const settingsPolicy = page.getByRole('dialog', { name: 'Privacy Policy' });
    await expect(settingsPolicy.getByRole('heading', { name: '5. Usage Analytics & Error Reports' })).toBeVisible();
    await expect(settingsPolicy).toContainText('Settings → Usage Analytics');
    await expect(settingsPolicy).not.toContainText('used exclusively');
  });
}

// A long text scrolls inside the dialog body. The panel itself never scrolls,
// so its batik edge, title and Close button stay in place.
for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: long Settings dialogs scroll their text, not the panel`, async ({ page }) => {
    await page.setViewportSize({ width: 432, height: 960 });
    await setupCommonRoutes(page, { simulateCustomer: true });
    await seedAppStorage(page, { language: 'en', theme });
    await page.goto('/#/settings');
    await expect(page.locator('#settings-account')).toBeVisible({ timeout: 20_000 });
    for (const [row, title] of [
      ['Privacy policy', 'Privacy policy'],
      ['Terms of service', 'Terms of service'],
      ['Open-source licenses', 'Open-source licenses'],
      ['FAQ', 'Frequently asked questions'],
    ] as const) {
      // The words of a row open it too, not only its small button.
      await page.locator('.settings-row', { has: page.getByText(row, { exact: true }) }).click({ position: { x: 90, y: 24 } });
      const dialog = page.getByRole('dialog', { name: title });
      await expect(dialog).toBeVisible();
      const body = dialog.locator('[data-slot=dialog-header] + div');
      await body.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      await dialog.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      const layout = await dialog.evaluate((panel) => {
        const box = panel.getBoundingClientRect();
        const header = panel.querySelector('[data-slot=dialog-header]')!.getBoundingClientRect();
        const close = panel.querySelector('[data-slot=dialog-footer] button')!.getBoundingClientRect();
        return { panelScroll: panel.scrollTop, headerInside: header.top >= box.top, closeInside: close.bottom <= box.bottom && close.bottom <= innerHeight };
      });
      expect(layout, title).toEqual({ panelScroll: 0, headerInside: true, closeInside: true });
      if (title === 'Terms of service') expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
      await expect(dialog).toHaveCount(0);
    }
  });
}

// Light theme frames one brand block per screen in forest green with gold
// highlights; dark keeps its existing colours.
// Light brand frame: forest green #354A32 (restored by the owner 2026-12-16).
const FRAME = 'rgb(53, 74, 50)';
for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: brand frame colours on Order, Profile and the privacy policy`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCommonRoutes(page, { simulateCustomer: true });
    await seedAppStorage(page, { language: 'bm', theme });
    const contrast = (fg: string, bg: string) => page.evaluate(([a, b]) => {
      const lum = (c: string) => {
        const [r, g, bl] = c.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((v) => {
          v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      };
      const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
      return (x + 0.05) / (y + 0.05);
    }, [fg, bg]);
    const colours = (selector: string, part: string) => page.locator(selector).first().evaluate((el, inner) => {
      const target = inner ? el.querySelector(inner)! : el;
      return { bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(target).color };
    }, part);

    await page.goto('/#/order');
    await expect(page.locator('.lc-paper-tag')).toBeVisible({ timeout: 20_000 });
    const scene = await colours('.lc-paper-scene', '.lc-paper-copy h2');
    const tag = await colours('.lc-paper-scene', '.lc-paper-tag');
    if (theme === 'light') {
      expect(scene.bg).toBe(FRAME);
      expect(await contrast(scene.fg, scene.bg)).toBeGreaterThanOrEqual(7);
      expect(await contrast(tag.fg, tag.bg)).toBeGreaterThanOrEqual(4.5);
    } else {
      expect(scene.bg).not.toBe(FRAME);
      expect(tag.fg).toBe(scene.fg);
    }

    await page.goto('/#/profile');
    await expect(page.locator('.profile-welcome h2')).toBeVisible({ timeout: 20_000 });
    const welcome = await colours('.profile-welcome', 'h2');
    const greeting = await colours('.profile-welcome', 'p');
    if (theme === 'light') {
      expect(welcome.bg).toBe(FRAME);
      expect(await contrast(welcome.fg, welcome.bg)).toBeGreaterThanOrEqual(7);
      expect(await contrast(greeting.fg, greeting.bg)).toBeGreaterThanOrEqual(4.5);
    } else {
      // Dark frames the welcome in the feature orange, like the Calendar month.
      expect(welcome.bg).not.toBe('rgba(0, 0, 0, 0)');
      expect(welcome.bg).not.toBe(FRAME);
      expect(await contrast(welcome.fg, welcome.bg)).toBeGreaterThanOrEqual(4.5);
      expect(await contrast(greeting.fg, greeting.bg)).toBeGreaterThanOrEqual(4.5);
    }

    await page.evaluate(() => window.dispatchEvent(new CustomEvent('app:open-privacy-policy')));
    const title = page.locator('#privacy-policy-title');
    await expect(title).toBeVisible({ timeout: 20_000 });
    const [icon, header] = await title.evaluate((el) => {
      const head = el.closest('.bg-gradient-to-r')!;
      return [getComputedStyle(el.parentElement!.querySelector('svg')!).color, getComputedStyle(head).backgroundImage];
    });
    // Icons are non-text graphics: 3:1 against the green header.
    const green = header.match(/rgb\([^)]+\)/)![0];
    expect(await contrast(icon, green)).toBeGreaterThanOrEqual(3);
  });
}

// The owner's Jawi calligraphy sits under the text of each brand frame: faint
// gold in light, carved dark into the orange Order card in dark.
for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: Jawi calligraphy layers keep frame text readable`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCommonRoutes(page, { simulateCustomer: true });
    await seedAppStorage(page, { language: 'bm', theme });
    const mask = await page.request.get('/assets/heritage/jawi-calligraphy-mask.jpg');
    expect(mask.ok()).toBe(true);
    expect(mask.headers()['content-type']).toContain('image/jpeg');

    // Worst case: a text pixel directly over a full-strength stroke.
    const layer = (host: string, text: string) => page.locator(host).first().evaluate((el, inner) => {
      const parse = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map((v) => (c.startsWith('color(') ? Number(v) * 255 : Number(v)));
      const lum = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
      const cal = el.querySelector(':scope > .jawi-calligraphy') as HTMLElement;
      const style = getComputedStyle(cal);
      const backdrop = getComputedStyle(el).backgroundImage.match(/rgb\([^)]+\)/)?.[0] ?? getComputedStyle(el).backgroundColor;
      const opacity = Number(style.opacity);
      const base = parse(backdrop);
      const ink = parse(style.backgroundColor);
      const under = base.map((v, i) => v * (1 - opacity) + ink[i] * opacity);
      const fg = parse(getComputedStyle(el.querySelector(inner)!).color);
      return { display: style.display, opacity, mask: style.maskImage, zIndex: style.zIndex, ink, worst: ratio(fg, under) };
    }, text);

    await page.goto('/#/order');
    await expect(page.locator('.lc-paper-copy h2')).toBeVisible({ timeout: 20_000 });
    const order = await layer('.lc-paper-scene', '.lc-paper-copy h2');
    expect(order.display).toBe('block');
    expect(order.mask).toContain('jawi-calligraphy-mask.jpg');
    expect(order.zIndex).toBe('-1');
    expect(order.opacity).toBeCloseTo(theme === 'light' ? 0.15 : 0.3, 2);
    // Light uses gold strokes; dark carves them darker than the orange card.
    if (theme === 'dark') expect(Math.max(...order.ink)).toBeLessThan(80);
    expect(order.worst).toBeGreaterThanOrEqual(4.5);

    // Docked, the step bar carries the Discover frame and its calligraphy.
    const steps = page.locator('#wawasan-order-wizard');
    await expect(steps.locator(':scope > .jawi-calligraphy')).toBeHidden();
    await page.mouse.wheel(0, 900);
    await expect(steps).toHaveAttribute('data-preview-docked', 'true');
    const bar = await layer('#wawasan-order-wizard', '.lc-preview-mini-copy strong');
    expect(bar.display).toBe('block');
    expect(bar.opacity).toBeCloseTo(theme === 'light' ? 0.15 : 0.3, 2);
    expect(bar.worst).toBeGreaterThanOrEqual(4.5);
    for (const line of ['.lc-preview-mini-copy strong span', '.lc-preview-live-count']) {
      expect((await layer('#wawasan-order-wizard', line)).worst, line).toBeGreaterThanOrEqual(4.5);
    }

    await page.goto('/#/profile');
    await expect(page.locator('.profile-welcome h2')).toBeVisible({ timeout: 20_000 });
    // Profile's welcome is a brand frame in both themes.
    for (const text of ['h2', 'p']) {
      const profile = await layer('.profile-welcome', text);
      expect(profile.display).toBe('block');
      expect(profile.opacity).toBeCloseTo(theme === 'light' ? 0.15 : 0.3, 2);
      if (theme === 'dark') expect(Math.max(...profile.ink)).toBeLessThan(80);
      expect(profile.worst, text).toBeGreaterThanOrEqual(4.5);
    }

    // Home's welcome is framed like Profile's, in both themes.
    await page.goto('/#/app');
    await expect(page.locator('.customer-dashboard-welcome h2')).toBeVisible({ timeout: 20_000 });
    for (const text of ['h2', '.customer-dashboard-identity']) {
      const home = await layer('.customer-dashboard-welcome', text);
      expect(home.display).toBe('block');
      expect(home.opacity).toBeCloseTo(theme === 'light' ? 0.15 : 0.3, 2);
      if (theme === 'dark') expect(Math.max(...home.ink)).toBeLessThan(80);
      expect(home.worst, text).toBeGreaterThanOrEqual(4.5);
    }

    // The customer's month header is the Calendar's brand frame in both themes.
    await page.goto('/#/calendar');
    await expect(page.locator('.customer-calendar-month-title')).toBeVisible({ timeout: 20_000 });
    const month = await layer('.customer-calendar-range--customer .customer-calendar-month', '.customer-calendar-month-title');
    expect(month.display).toBe('block');
    expect(month.opacity).toBeCloseTo(theme === 'light' ? 0.15 : 0.3, 2);
    expect(month.worst).toBeGreaterThanOrEqual(4.5);

    await page.evaluate(() => window.dispatchEvent(new CustomEvent('app:open-privacy-policy')));
    await expect(page.locator('#privacy-policy-title')).toBeVisible({ timeout: 20_000 });
    const privacy = await layer('.bg-gradient-to-r:has(#privacy-policy-title)', '#privacy-policy-title');
    expect(privacy.display).toBe('block');
    expect(privacy.worst).toBeGreaterThanOrEqual(4.5);
  });
}

// On a low, wide frame the artwork is narrower than the frame. The fade must
// end with the artwork, or its left edge shows as a hard line (owner, 2026-12-26).
for (const theme of ['light', 'dark'] as const) {
  for (const width of [390, 1280]) {
    test(`${theme} ${width}px: Jawi calligraphy fades out before the artwork ends`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 844 });
      await setupCommonRoutes(page, { simulateCustomer: true });
      await seedAppStorage(page, { language: 'en', theme });

      for (const [route, frame, text] of [
        ['app', '.customer-dashboard-welcome', '.customer-dashboard-welcome-copy h2'],
        ['profile', '.profile-welcome', 'h2'],
        ['order', '.lc-paper-scene', '.lc-paper-copy h2'],
        ['calendar', '.customer-calendar-range--customer .customer-calendar-month', '.customer-calendar-month-title'],
      ]) {
        await page.goto(`/#/${route}`);
        const host = page.locator(frame).first();
        await expect(host.locator(text)).toBeVisible({ timeout: 20_000 });
        const fade = await host.locator(':scope > .jawi-calligraphy').evaluate((el) => {
          const style = getComputedStyle(el);
          const box = { width: (el as HTMLElement).offsetWidth, height: (el as HTMLElement).offsetHeight };
          // The artwork is 1000 x 545, sized by `cover` or by a share of the frame's height.
          const size = style.maskSize.split(',')[0].trim();
          const drawn = size === 'cover'
            ? Math.max(box.width, box.height * 1000 / 545)
            : box.height * parseFloat(size.split(' ')[1]) / 100 * 1000 / 545;
          const clear = Number(style.maskImage.match(/rgba\(0, 0, 0, 0\) ([\d.]+)%/)![1]) / 100;
          return { drawn, clearAt: box.width * clear, right: getComputedStyle(el).right };
        });
        expect(fade.right, route).toBe('0px');
        expect(fade.clearAt, route).toBeGreaterThan(0);
        expect(fade.clearAt, route).toBeLessThanOrEqual(fade.drawn + 1);
        await host.screenshot({ path: testInfo.outputPath(`jawi-${route}-${theme}-${width}.png`) });
      }
    });
  }
}

test('delete account flow handles offline guard, wrong password error, and ordered permanent deletion', async ({
  page,
  context,
}) => {
  await setupCommonRoutes(page, { simulateCustomer: true });
  await seedAppStorage(page, { language: 'bm', theme: 'light' });

  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Padam akaun', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 20_000 });

  const confirmBtn = dialog.getByRole('button', { name: 'Padam akaun kekal', exact: true });
  const passwordInput = dialog.locator('#delete-account-password');

  await context.setOffline(true);
  await expect(dialog.getByRole('status')).toContainText('luar talian');
  await expect(confirmBtn).toBeDisabled();

  await context.setOffline(false);
  await expect(dialog.getByRole('status')).toHaveCount(0);

  await passwordInput.fill('Salah123');
  await confirmBtn.click();
  await expect(dialog.getByRole('alert')).toContainText('Kata laluan tidak betul');

  let events = await page.evaluate(
    () => (window as unknown as { __e2eDeleteEvents?: string[] }).__e2eDeleteEvents || []
  );
  expect(events.some((e) => e.startsWith('deleteDoc:'))).toBe(false);
  expect(events.some((e) => e.startsWith('deleteUser:'))).toBe(false);

  await passwordInput.fill('KataLaluanBetul123!');
  await confirmBtn.click();

  await expect(page.getByText('Akaun dipadamkan')).toBeVisible({ timeout: 10_000 });
  events = await page.evaluate(
    () => (window as unknown as { __e2eDeleteEvents?: string[] }).__e2eDeleteEvents || []
  );

  expect(events).toEqual([
    'reauthenticate:Salah123',
    'reauthenticate:KataLaluanBetul123!',
    'deleteAccountOnServer',
    'signOut',
  ]);
});

for (const [language, theme, width] of [
  ['bm', 'light', 390], ['en', 'dark', 390], ['bm', 'dark', 1280], ['en', 'light', 1280],
] as const) {
  test(`${language} ${theme} ${width}: signed-out sign-in and registration labels match the language`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupCommonRoutes(page);
    await seedAppStorage(page, { language, theme });
    await page.goto('/#/login');
    const bm = language === 'bm';
    await expect(page.getByRole('button', { name: bm ? 'Akses admin' : 'Admin access' })).toBeVisible();
    const signIn = page.getByRole('button', { name: bm ? 'Log masuk / Daftar' : 'Sign in / Register' });
    await signIn.click();
    const dialog = page.getByRole('dialog');
    // Customers land on Google and an e-mail code; the password form is one link away.
    await expect(dialog.locator('#auth-code-email')).toHaveAttribute('placeholder', bm ? 'cth. nama@syarikat.my' : 'e.g. name@company.my');
    await expect(dialog.locator('#auth-password')).toHaveCount(0);
    await dialog.getByRole('button', { name: bm ? 'Guna kata laluan' : 'Use a password' }).click();
    const email = dialog.locator('#auth-email');
    await expect(email).toHaveAttribute('placeholder', bm ? 'cth. nama@organisasi.gov.my' : 'e.g. name@organisation.gov.my');
    await dialog.getByRole('button', { name: bm ? 'Lupa kata laluan?' : 'Forgot password?' }).click();
    await expect(dialog.getByRole('heading', { name: bm ? 'Set semula kata laluan' : 'Reset password' })).toBeFocused();
    await dialog.getByRole('button', { name: bm ? 'Kembali ke log masuk' : 'Back to sign in' }).click();
    await expect(dialog.getByRole('heading', { name: bm ? 'Log masuk' : 'Sign in' })).toBeFocused();
    await dialog.getByRole('button', { name: bm ? 'Daftar akaun' : 'Register account', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: bm ? 'Daftar akaun baru' : 'Register account' })).toBeFocused();
    await expect(dialog.locator('#signup-name')).toHaveAttribute('placeholder', bm ? 'cth. Dato’ Ahmad' : 'e.g. Dato’ Ahmad');
    await expect(dialog.locator('#signup-contact')).toHaveAttribute('placeholder', bm ? 'cth. 012-345 6789' : 'e.g. 012-345 6789');
    await page.keyboard.press('Escape');
    await expect(signIn).toBeFocused();
  });

  test(`${language} ${theme} ${width}: member navigation opens settings with localized switch names`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupCommonRoutes(page, { simulateCustomer: true });
    await seedAppStorage(page, { language, theme });
    await page.goto('/#/app');
    const bm = language === 'bm';
    await expect(page.getByText('Pelanggan Ujian', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(bm ? 'E-mel anda belum disahkan. Kami hantar kod semasa anda menghantar tempahan.' : 'Your email is not verified yet. We send a code when you submit an order.')).toBeVisible();
    await expect(page.getByText(bm ? 'Belum ada tempahan.' : 'No bookings yet.', { exact: true })).toBeVisible();
    // The empty booking card is text and one action: no carton artwork (owner, 2026-12-16).
    await expect(page.locator('.customer-dashboard-empty svg:not(.lucide)')).toHaveCount(0);
    // Web: the top navigation shows its links from 1024px; narrower screens open them from the menu button.
    await expect(page.locator('#bottom-navigation')).toHaveCount(0);
    if (width < 1024) {
      await page.getByRole('button', { name: bm ? 'Buka menu' : 'Open menu', exact: true }).click();
      await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: bm ? 'Tetapan' : 'Settings', exact: true }).click();
    } else {
      await page.locator('#customer-top-navigation').getByRole('link', { name: bm ? 'Tetapan' : 'Settings', exact: true }).click();
    }
    await expect(page).toHaveURL(/#\/settings$/);
    await page.locator('.settings-advanced summary').click();
    const haptics = page.getByRole('switch', { name: bm ? 'Getaran maklum balas (haptic)' : 'Haptic Feedback' });
    const checked = await haptics.getAttribute('aria-checked');
    await haptics.focus();
    await page.keyboard.press('Space');
    await expect(haptics).toHaveAttribute('aria-checked', checked === 'true' ? 'false' : 'true');
  });
}

for (const [theme, width] of [['light', 390], ['dark', 1280]] as const) {
  test(`${theme}: simulated administrator can open each admin view`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupCommonRoutes(page, { adminVerified: true });
    await seedAppStorage(page, { language: 'en', theme, isAdmin: true });
    await page.goto('/#/admin');
    const navigation = page.getByRole('navigation', { name: 'Admin navigation' });
    await expect(navigation).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('main')).toHaveCount(1);
    // Log out sits in the account menu, never one stray tap away.
    await expect(page.getByRole('button', { name: 'Log out', exact: true })).toHaveCount(0);
    const account = page.getByRole('button', { name: 'Account and preferences', exact: true });
    await account.click();
    await expect(page.getByRole('menu', { name: 'Account and preferences' }).getByRole('menuitem'))
      .toHaveText([
        // The calendar fixture is not connected. Phones hide the bar's calendar status, so the menu carries it.
        ...(width < 768 ? ['Set up calendar'] : []),
        'Tukar ke Bahasa Melayu', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme', 'Settings', 'Log out',
      ]);
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.getByRole('menuitem', { name: 'Log out' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(account).toBeFocused();
    // With nothing waiting, Today says so once instead of listing zero counts.
    const main = page.getByRole('main');
    await expect(main.getByRole('status').filter({ hasText: 'All clear. Nothing needs attention.' })).toBeVisible();
    await expect(main.getByRole('button', { name: /New orders/ })).toHaveCount(0);
    for (const name of ['Schedule', 'More', 'Orders', 'Today']) {
      const button = navigation.getByRole('button', { name, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      if (name === 'More') {
        await page.getByRole('button', { name: 'Menu manager' }).click();
        await expect(page.getByRole('heading', { name: 'Menu manager', exact: true })).toBeVisible();
      }
      if (name === 'Orders') {
        await page.getByRole('button', { name: 'Table', exact: true }).click();
        await page.getByRole('button', { name: 'Filters', exact: true }).click();
        await expect(page.getByRole('combobox', { name: 'Order status' })).toBeVisible();
        await expect(page.getByRole('combobox', { name: 'Rows per page' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
      }
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
  });
}

for (const [width, height, theme] of [[320, 640, 'dark'], [393, 780, 'light'], [1280, 900, 'dark']] as const) {
  test(`admin restoration at ${width}px uses the same records for agenda and order filters`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date('2026-11-27T16:00:05Z'));
    const native = width === 393;
    await setupCommonRoutes(page, { adminVerified: true, simulateCustomer: native, startSignedOut: native });
    await seedAppStorage(page, { language: 'en', theme, isAdmin: true });
    if (native) await seedNativeLaunch(page, { completed: true });
    const base = { contact: '', email: '', dateTime: '', location: '', meals: ['lunch'], quantity: 2 };
    const records = [
      { ...base, id: 'pending', name: 'Pending fixture', to: 'Pending fixture', date: '2026-11-28', status: 'pending' },
      { ...base, id: 'event', name: 'Programme fixture', to: 'Programme fixture', date: '2026-11-28', time: '12:00', quantity: 26, meals: ['lunch', 'lunch', 'hi_tea'], status: 'approved', delivery: 'pickup' },
      { ...base, id: 'rider', name: 'Rider fixture', to: 'Rider fixture', date: '2026-11-28', time: '10:00', quantity: 4, status: 'in_transit', invoiceNo: 'RW260012' },
      { ...base, id: 'tomorrow', name: 'Tomorrow fixture', to: 'Tomorrow fixture', date: '2026-11-29', time: '09:00', quantity: 40, meals: ['breakfast'], status: 'billed', invoiceNo: 'RW260015' },
    ];
    await page.route('**/api/admin/orders', route => route.fulfill({ json: { success: true, orders: records } }));
    await page.route('**/api/admin/conflicts', route => route.fulfill({ json: { success: true, conflicts: [{ id: 'conflict-1', orderId: 'event' }] } }));
    await page.goto('/#/admin');
    const nav = page.getByRole('navigation', { name: 'Admin navigation' });
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Today', exact: true })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Refresh orders', exact: true }).click();
    await expect(main.getByRole('button', { name: /30 Guests today/ })).toBeVisible();
    await expect(main.getByRole('button', { name: /2 Events today/ })).toBeVisible();
    await expect(main.getByRole('button', { name: /Pricing needed 1/ })).toBeVisible();
    await expect(main.getByRole('button', { name: /Pricing conflicts 1/ })).toBeVisible();
    await expect(main.getByRole('button', { name: /Programme fixture.*Self-pickup/ })).toBeVisible();
    await expect(main.getByRole('button', { name: /Rider fixture.*Location unavailable/ })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width < 768) {
      const delivery = await main.getByRole('button', { name: /Rider fixture.*Location unavailable/ }).boundingBox();
      const bottomNav = await nav.boundingBox();
      expect(delivery!.y + delivery!.height).toBeLessThanOrEqual(bottomNav!.y);
    }
    await page.screenshot({ path: testInfo.outputPath('admin-today.png'), animations: 'disabled' });

    const event = main.getByRole('button', { name: /Programme fixture.*Self-pickup/ });
    await event.click();
    const detail = page.getByRole('dialog');
    await expect(detail.getByText('Self-pickup', { exact: true })).toBeVisible();
    // A self-pickup order without an address is not missing one.
    await expect(detail.getByText('Collect at the restaurant', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(detail).toHaveCount(0);
    await expect(event).toBeFocused();
    if (native) {
      const delivery = main.getByRole('button', { name: /Rider fixture.*Location unavailable/ });
      await delivery.click();
      await expect(page.getByRole('dialog', { name: 'Track your order' })).toContainText('#RW260012');
      await page.getByRole('button', { name: 'Close map' }).click();
      await expect(delivery).toBeFocused();
    }

    // Today covers today only; ranges and form sharing live on Schedule and More.
    await expect(main.getByRole('button', { name: 'Tomorrow', exact: true })).toHaveCount(0);
    await expect(main.getByRole('button', { name: 'Share form', exact: true })).toHaveCount(0);
    // Needs attention lists only what is waiting.
    await expect(main.getByRole('button', { name: /^Cancel requests/ })).toHaveCount(0);
    await nav.getByRole('button', { name: 'Schedule', exact: true }).click();
    await main.getByRole('button', { name: 'Tomorrow', exact: true }).click();
    await expect(main.getByText('1 event · 40 pax', { exact: true })).toBeVisible();
    await expect(main.getByRole('button', { name: /Tomorrow fixture/ })).toBeVisible();
    await main.getByRole('button', { name: '7 days', exact: true }).click();
    await expect(main.getByText('3 events · 70 pax', { exact: true })).toBeVisible();
    await nav.getByRole('button', { name: 'Today', exact: true }).click();
    await main.getByRole('button', { name: /Pricing needed 1/ }).click();
    await expect(main.getByRole('region', { name: 'Filters' }).getByRole('status')).toHaveText('1 order found');
    await expect(main.getByText('Programme fixture', { exact: true }).filter({ visible: true }).first()).toBeVisible();

    const search = main.getByRole('searchbox', { name: 'Search orders' });
    await search.fill('pending fixture');
    await expect(main.getByRole('region', { name: 'Filters' }).getByRole('status')).toHaveText('0 orders found');
    await main.getByRole('button', { name: 'Remove filter Pricing needed' }).click();
    await expect(main.getByRole('region', { name: 'Filters' }).getByRole('status')).toHaveText('1 order found');
    if (width >= 768) {
      await main.getByRole('row').filter({ hasText: 'Pending fixture' }).getByRole('checkbox').check();
    }
    await main.getByRole('button', { name: width < 768 ? 'Table' : 'List', exact: true }).click();
    await expect(search).toHaveValue('pending fixture');
    await expect(main.getByRole('region', { name: 'Filters' }).getByRole('status')).toHaveText('1 order found');
    if (width >= 768) {
      await expect(main.getByRole('checkbox', { name: 'Select order Pending fixture' })).toBeChecked();
      const cardDetail = main.getByRole('button', { name: 'View details Pending fixture' });
      await cardDetail.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(cardDetail).toBeFocused();
    }

    await nav.getByRole('button', { name: 'More', exact: true }).click();
    await expect(main.getByText(/individual invoice numbers/)).toBeVisible();
    await main.getByRole('button', { name: /^Invoiced orders/ }).click();
    await expect(search).toHaveValue('');
    await expect(main.getByRole('region', { name: 'Filters' }).getByRole('status')).toHaveText('2 orders found');
  });
}

const adminDetailOrders = [
  {
    id: 'detail-pending', status: 'pending', date: '2027-01-14', time: '12:30', quantity: 40, meals: ['lunch'], preparationType: 'buffet', delivery: 'delivery',
    to: 'Syarikat Contoh Sdn Bhd', department: 'Teknologi Maklumat', attn: 'Puan Rosnah Contoh', name: 'Aina Contoh', contact: '012-000 0000', email: 'aina@example.com',
    location: 'Dewan Contoh, Jalan Contoh, Presint 2, 62100 Putrajaya', locationDetails: 'Blok C, Aras 5', notes: 'Dua orang vegetarian',
    menu: 'Tengahari: Asam Pedas Ikan Pari, Ayam Masak Merah | Minuman: Teh O Ais',
  },
  {
    id: 'detail-billed', status: 'billed', invoiceNo: 'RW000000', officialInvoiceNo: 'RW000000', billedAt: '2026-12-20T04:00:00Z', date: '2027-01-20', time: '08:00', quantity: 60,
    meals: ['breakfast'], preparationType: 'meal_box', delivery: 'delivery', to: 'Klien Contoh Berhad', name: 'Badrul Contoh', contact: '013-000 0000', email: 'badrul@example.com',
    location: 'Aras 2, Menara Contoh', menu: 'Sarapan: Nasi Lemak | Minuman: Kopi O', prices: { breakfast: 12 }, deliveryCharge: 50, totalAmount: 770,
  },
];

for (const [theme, width, height, textScale] of [
  ['dark', 390, 844, 1], ['light', 320, 640, 1], ['dark', 320, 640, 2], ['light', 1280, 900, 1],
] as const) {
  test(`admin order details ${theme} ${width}px text x${textScale}: one main action, the rest one tap away`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date('2026-12-25T04:00:00Z'));
    await setupCommonRoutes(page, { adminVerified: true });
    await seedAppStorage(page, { language: 'bm', theme, isAdmin: true });
    await page.route('**/api/admin/orders', route => route.fulfill({ json: { success: true, orders: adminDetailOrders } }));
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Muat semula tempahan', exact: true }).click({ timeout: 20_000 });
    await page.getByRole('navigation', { name: 'Navigasi admin' }).getByRole('button', { name: 'Tempahan', exact: true }).click();
    const openDetails = async (client: string) => {
      const row = page.getByRole('main').getByText(client, { exact: true }).filter({ visible: true }).first();
      await expect(row).toBeVisible({ timeout: 20_000 });
      const named = page.getByRole('button', { name: `Lihat butiran ${client}` }).filter({ visible: true });
      if (await named.count()) { await named.first().focus(); await page.keyboard.press('Enter'); } else await row.click();
      return page.getByRole('dialog', { name: /^Butiran tempahan/ });
    };
    if (textScale > 1) await page.evaluate((scale) => { document.documentElement.style.fontSize = `${16 * scale}px`; }, textScale);
    const fits = async (dialog: Locator) => {
      for (const part of ['#order-detail-dialog-container', '#order-detail-body', '#order-detail-footer']) {
        expect(await dialog.locator(part).evaluate(element => element.scrollWidth - element.clientWidth), part).toBeLessThanOrEqual(0);
      }
      await expect(dialog.locator('#order-detail-close-btn')).toBeInViewport({ ratio: 1 });
      for (const button of await dialog.locator('button:visible').all()) {
        const box = await button.boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(43.9);
        expect(box!.width).toBeGreaterThanOrEqual(43.9);
      }
    };

    const pending = await openDetails('Syarikat Contoh Sdn Bhd');
    await expect(pending).toBeVisible();
    for (const text of ['12:30 PM · 40 pax · Bufet', 'Syarikat Contoh Sdn Bhd', 'Ayam Masak Merah', 'Blok C, Aras 5', 'Dua orang vegetarian']) {
      const part = pending.getByText(text, { exact: true });
      await part.scrollIntoViewIfNeeded();
      await expect(part).toBeInViewport();
    }
    // With no price yet, the main button says so and leads to the field; it cannot bill at zero.
    await expect(pending.locator('#btn-approve-pending')).toHaveText('Isi harga');
    await expect(pending.locator('.order-details-total')).toHaveText(/Belum ditetapkan/);
    await pending.locator('#btn-approve-pending').click();
    await expect(pending.locator('#meal-price-lunch')).toBeFocused();
    await expect(pending.locator('#meal-price-lunch')).toBeInViewport();
    await pending.locator('#meal-price-lunch').fill('12.50');
    await expect(pending.locator('.order-details-total')).toHaveText(/RM 500\.00/);
    await expect(pending.locator('#btn-approve-pending')).toHaveText('Tetapkan harga & bil');
    await expect(pending.locator('#btn-delete-order-modal')).toHaveCount(0);
    await fits(pending);
    await page.screenshot({ path: info.outputPath('admin-pending.png'), animations: 'disabled' });
    await pending.getByRole('button', { name: 'Tolak', exact: true }).click();
    const plain = pending.getByRole('group', { name: 'Sebab tolak' }).getByRole('button', { name: 'Tolak tanpa sebab' });
    await plain.scrollIntoViewIfNeeded();
    await expect(plain).toBeInViewport();
    await pending.getByRole('button', { name: 'Tindakan lain' }).click();
    await expect(pending.getByRole('group', { name: 'Sebab tolak' })).toHaveCount(0);
    await pending.locator('#btn-delete-order-modal').scrollIntoViewIfNeeded();
    await expect(pending.locator('#btn-delete-order-modal')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(pending).toHaveCount(0);

    // An issued invoice: sending it is the main action; the price is one line until it is opened.
    const billed = await openDetails('Klien Contoh Berhad');
    await expect(billed.locator('#btn-send-invoice')).toBeVisible();
    await expect(billed.getByText('RW000000', { exact: true }).first()).toBeAttached();
    await expect(billed.locator('#btn-update-invoice')).toBeHidden();
    await billed.getByRole('heading', { name: 'Harga' }).click();
    await expect(billed.locator('#btn-update-invoice')).toBeVisible();
    await expect(billed.locator('#meal-price-breakfast')).toHaveValue('12');
    await billed.getByRole('heading', { name: 'PIC' }).click();
    await expect(billed.getByText('013-000 0000', { exact: true })).toBeVisible();
    await fits(billed);
    // The event is weeks away, so the rider's steps wait behind the three dots with cancelling and deleting.
    await expect(billed.getByRole('button', { name: 'Dalam perjalanan' })).toHaveCount(0);
    await billed.getByRole('button', { name: 'Tindakan lain' }).click();
    const more = billed.getByRole('group', { name: 'Tindakan lain' });
    for (const name of ['Dalam perjalanan', 'Telah dihantar', 'Jejak penghantaran', 'Batalkan tempahan']) {
      await expect(more.getByRole('button', { name, exact: true })).toBeAttached();
    }
    // A debt stays on the list until it is paid or cancelled.
    await expect(more.getByRole('button', { name: 'Padam tempahan', exact: true })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('admin-billed-more.png'), animations: 'disabled' });
  });
}

test('simulated admin invoice preview recovers after a failed PDF request', async ({ page }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({ width: 390, height: 900 });
  await setupCommonRoutes(page, { adminVerified: true });
  await seedAppStorage(page, { language: 'en', theme: 'light', isAdmin: true });
  const fixture = {
    id: 'audit-invoice', name: 'Invoice audit sample', status: 'billed', invoiceNo: 'RW260001',
    officialInvoiceNo: 'RW260001', billedAt: '2026-11-23T04:00:00Z',
    date: '2026-11-23', guests: 20, quantity: 20, meals: ['lunch'], prices: { lunch: 10 }, totalAmount: 200,
  };
  await page.route('**/api/admin/orders', route => route.fulfill({ json: { success: true, orders: [fixture] } }));
  const pdf = new jsPDF();
  pdf.text('Simulated invoice RW260001', 20, 20);
  let unavailable = true;
  await page.route('**/api/invoice/audit-invoice/pdf?*', route => unavailable
    ? route.fulfill({ status: 503, json: { error: 'Simulated PDF service outage' } })
    : route.fulfill({ contentType: 'application/pdf', body: Buffer.from(pdf.output('arraybuffer')) }));
  await page.goto('/#/admin');
  await page.getByRole('navigation', { name: 'Admin navigation' }).getByRole('button', { name: 'Orders', exact: true }).click({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Refresh orders', exact: true }).click();
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.getByText('Details and actions', { exact: true }).click();
  const preview = page.getByRole('button', { name: 'Preview PDF', exact: true });
  await preview.click();
  await expect(page.getByText(/Failed to generate PDF from server/)).toBeVisible();
  unavailable = false;
  await preview.click();
  const pdfPreview = page.getByRole('dialog', { name: 'Invoice_RW260001.pdf' });
  await expect(pdfPreview.getByLabel('PDF document dimensions')).toBeVisible();
  await expect(pdfPreview.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pdfPreview).toBeHidden();
  await page.getByRole('button', { name: 'View order', exact: true }).click();
  const detail = page.getByRole('dialog');
  await expect(detail.getByRole('heading', { name: 'Invoice', exact: true })).toBeVisible();
  await expect(detail.getByText('RW260001', { exact: true })).toBeVisible();
  const request = page.waitForRequest(req => new URL(req.url()).pathname === '/api/invoice/audit-invoice/pdf');
  await detail.getByRole('button', { name: 'View invoice', exact: true }).click();
  expect(new URL((await request).url()).searchParams.get('final')).toBe('true');
  await expect(pdfPreview.getByLabel('PDF document dimensions')).toBeVisible();
  await expect(pdfPreview.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pdfPreview).toBeHidden();
  const revisionId = '11111111-1111-4111-8111-111111111111';
  await page.route('**/api/admin/invoice/audit-invoice/revisions', route => route.fulfill({ json: { evidence: 'archived', revisions: [{ id: revisionId, issuedAt: '2026-11-23T04:00:00Z', totalCents: 20000 }] } }));
  await page.route(`**/api/admin/invoice/audit-invoice/revisions/${revisionId}/pdf`, route => route.fulfill({ contentType: 'application/pdf', body: Buffer.from(pdf.output('arraybuffer')) }));
  await page.getByRole('button', { name: 'View order', exact: true }).click();
  await detail.getByRole('button', { name: 'Invoice history' }).click();
  await expect(detail.getByText(/Latest archived version/)).toBeVisible();
  await detail.getByRole('button', { name: 'Preview revision 1' }).click();
  const revisionPreview = page.getByRole('dialog', { name: `Invoice_RW260001_${revisionId}.pdf` });
  await expect(revisionPreview.getByLabel('PDF document dimensions')).toBeVisible();
});

test('verified customer completes a simulated catering submission', async ({ page }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true, customerOrders: [
    { id: 'audit-booking-ref', userId: 'cust_e2e_1', status: 'pending', date: '2026-12-15' },
  ] });
  await seedAppStorage(page, { language: 'bm', theme: 'dark' });
  const submissionKeys: string[] = [];
  await page.route('**/api/orders', route => {
    if (route.request().method() !== 'POST') return route.fallback();
    submissionKeys.push(route.request().postDataJSON().idempotencyKey);
    if (submissionKeys.length === 1) return route.fulfill({ status: 400, json: { error: 'Invalid booking' } });
    if (submissionKeys.length === 2) return route.fulfill({ status: 503, json: { error: 'Simulated outage' } });
    return route.fulfill({ json: { success: true, id: 'audit-booking-ref' } });
  });
  await page.goto('/#/order');
  await page.locator('[data-tour="step1-event-type"] button').last().click();
  await page.locator('[data-tour="step1-meal-tengahari"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  await page.locator('[data-tour="step2-next"]').click();
  await page.locator('#contact-name').fill('Contoh Ujian');
  await page.locator('#contact-phone').fill('0100000000');
  await page.locator('#contact-email').fill('pelanggan.ujian@example.com');
  await page.locator('#event-date').fill('2026-12-15');
  await page.locator('#event-time').fill('09:00');
  await page.locator('#contact-location').fill('Lokasi simulasi');
  await page.getByRole('radio', { name: /Ambil sendiri/ }).click();
  await page.locator('[data-tour="step3-next"]').click();
  const submit = page.locator('[data-tour="step4-submit"]');
  await submit.click();
  await expect(page.getByText('Tempahan tidak dapat dihantar', { exact: true })).toBeVisible();
  expect(submissionKeys).toHaveLength(1);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText('Tempahan disimpan', { exact: true })).toBeVisible();
  const pendingCount = () => page.evaluate(async () => {
    const queueModule = '/src/lib/pendingOrdersQueue.ts';
    const { rehydrateQueueFromNative } = await import(queueModule);
    return (await rehydrateQueueFromNative()).length;
  });
  await expect.poll(pendingCount).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('wawasan_pending_orders'))).toBeNull();
  await submit.click();
  await expect(page.locator('#booking-sent-heading')).toBeVisible();
  await expect.poll(pendingCount).toBe(0);
  await expect(page.locator('#booking-summary').getByText('audit-booking-ref', { exact: true })).toBeVisible();
  await expect(page.locator('.customer-order-summary')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Kemajuan tempahan' })).toHaveCount(0);
  expect(submissionKeys).toHaveLength(3);
  expect(submissionKeys[1]).toBeTruthy();
  expect(submissionKeys[2]).toBe(submissionKeys[1]);
  await page.getByRole('link', { name: 'Lihat tempahan ini' }).click();
  await expect(page).toHaveURL(/#\/profile\?booking=audit-booking-ref$/);
  await expect(page.getByRole('group', { name: 'Nombor rujukan audit-booking-ref' })).toBeFocused();
});

async function fillOrderToReview(page: Page) {
  await page.goto('/#/order');
  await page.locator('[data-tour="step1-event-type"] button').last().click();
  await page.locator('[data-tour="step1-meal-tengahari"]').click();
  await page.locator('[data-tour="step1-next"]').click();
  await page.locator('[data-tour="step2-next"]').click();
  await page.locator('#contact-name').fill('Nama Ditaip');
  await page.locator('#contact-phone').fill('0100000000');
  await page.locator('#contact-email').fill('ditaip@example.com');
  await page.locator('#event-date').fill('2026-12-15');
  await page.locator('#event-time').fill('09:00');
  await page.getByRole('radio', { name: /Ambil sendiri/ }).click();
  await page.locator('[data-tour="step3-next"]').click();
}

/** Answers the two e-mail code routes: 123456 is right, anything else is not. */
async function mockEmailCode(page: Page) {
  const calls = { sent: [] as Record<string, unknown>[], tried: [] as Record<string, unknown>[] };
  await page.route('**/api/auth/email-code', route => {
    calls.sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { success: true, requestId: `req-${calls.sent.length}`, expiresInSeconds: 600, resendAfterSeconds: 60 } });
  });
  await page.route('**/api/auth/email-code/verify', route => {
    const body = route.request().postDataJSON();
    calls.tried.push({ ...body, authorization: route.request().headers().authorization });
    return body.code === '123456'
      ? route.fulfill({ json: { success: true, customToken: 'e2e-custom-token' } })
      : route.fulfill({ status: 400, json: { success: false, code: 'CODE_INVALID', attemptsLeft: 5 - calls.tried.length } });
  });
  return calls;
}

for (const way of ['google', 'code', 'password'] as const) {
  test(`guest signs in by ${way} at the last step and lands on Submit with every detail kept`, async ({ page }) => {
    test.setTimeout(75_000);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
    await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true, startSignedOut: true });
    await seedAppStorage(page, { language: 'bm', theme: 'dark' });
    let sent: Record<string, unknown> | undefined;
    await page.route('**/api/orders', route => {
      if (route.request().method() !== 'POST') return route.fallback();
      sent = route.request().postDataJSON();
      return route.fulfill({ json: { success: true, id: 'audit-booking-ref' } });
    });
    const codes = await mockEmailCode(page);
    await fillOrderToReview(page);

    const panel = page.locator('[data-tour="step4-sign-in"]');
    const submit = page.locator('[data-tour="step4-submit"]');
    await expect(panel.getByRole('heading', { name: 'Log masuk untuk menghantar' })).toBeVisible();
    await expect(panel.getByRole('button')).toHaveText(['Teruskan dengan Google', 'Guna kod e-mel']);
    await expect(submit).toHaveCount(0);
    // The page's dark text colour must not reach the label on Google's white button.
    await expect(panel.getByText('Teruskan dengan Google')).toHaveCSS('color', 'rgb(31, 31, 31)');

    if (way === 'google') {
      await panel.getByRole('button', { name: 'Teruskan dengan Google' }).click();
    } else {
      await panel.getByRole('button', { name: 'Guna kod e-mel' }).click();
      const dialog = page.getByRole('dialog', { name: 'Log masuk', exact: true });
      await expect(dialog).toContainText('Butiran tempahan anda kekal di sini.');
      // Google sits above the e-mail field for customers.
      const googleY = (await dialog.getByRole('button', { name: 'Teruskan dengan Google' }).boundingBox())!.y;
      const emailY = (await dialog.locator('#auth-code-email').boundingBox())!.y;
      expect(googleY).toBeLessThan(emailY);
      if (way === 'password') {
        await dialog.getByRole('button', { name: 'Guna kata laluan' }).click();
        await dialog.locator('#auth-email').fill('pelanggan.ujian@example.com');
        await dialog.locator('#auth-password').fill('SyntheticPass123!');
        await dialog.locator('button[type="submit"]').click();
      } else {
        await dialog.locator('#auth-code-email').fill('bukan-emel');
        await dialog.getByRole('button', { name: 'Hantar kod' }).click();
        await expect(dialog.getByRole('alert')).toHaveText('Masukkan alamat e-mel yang sah.');
        expect(codes.sent).toHaveLength(0);
        await dialog.locator('#auth-code-email').fill(' Pelanggan.Ujian@example.com ');
        await dialog.getByRole('button', { name: 'Hantar kod' }).click();

        const codeSheet = page.getByRole('dialog', { name: 'Semak e-mel anda' });
        const code = codeSheet.locator('#auth-code');
        await expect(code).toBeFocused();
        await expect(codeSheet).toContainText('Kod dihantar ke pelanggan.ujian@example.com');
        expect(codes.sent).toEqual([{ email: 'pelanggan.ujian@example.com', lang: 'bm' }]);
        await expect(codeSheet.getByRole('button', { name: /^Hantar kod baharu \(\d+\)$/ })).toBeDisabled();
        // Wrong once: said in place, with the tries that are left, and not sent again by itself.
        await code.pressSequentially('111111');
        await expect(codeSheet.getByRole('alert')).toHaveText('Kod itu tidak betul. Tinggal 4 cubaan.');
        // Copied from the mail with a space in it.
        await code.fill('123 456');
        await expect(code).toHaveValue('123456');
        expect(codes.tried).toHaveLength(1);
        await codeSheet.getByRole('button', { name: 'Log masuk', exact: true }).click();
        await expect(codeSheet).toHaveCount(0);
        expect(codes.tried[1]).toMatchObject({ requestId: 'req-1', email: 'pelanggan.ujian@example.com', code: '123456' });
        expect(await page.evaluate(() => sessionStorage.getItem('wawasan_email_code_request'))).toBeNull();
      }
      await expect(dialog).toHaveCount(0);
    }

    await expect(panel).toHaveCount(0);
    await expect(submit).toBeFocused();
    await expect(submit).toBeInViewport();
    await expect(page.locator('.customer-order-signed-in')).toContainText('pelanggan.ujian@example.com');
    // Signing in fills what is empty; it never replaces what was typed.
    await expect(page.locator('[data-tour="step4-review"]')).toContainText('Nama Ditaip');
    await expect(page.locator('[data-tour="step4-review"]')).toContainText('ditaip@example.com');
    await submit.click();
    await expect(page.locator('#booking-sent-heading')).toBeVisible();
    expect(sent).toMatchObject({ name: 'Nama Ditaip', email: 'ditaip@example.com', contact: '0100000000', eventDate: '2026-12-15' });
    expect(await page.evaluate(() => sessionStorage.getItem('wawasan_order_contact_draft'))).toBeNull();
  });
}

test('a signed-in customer with an unverified address verifies it with a code while sending', async ({ page }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
  await setupCommonRoutes(page, { simulateCustomer: true });
  await seedAppStorage(page, { language: 'bm', theme: 'light' });
  await page.route('**/api/orders', route => route.request().method() === 'POST'
    ? route.fulfill({ json: { success: true, id: 'audit-booking-ref' } }) : route.fallback());
  const codes = await mockEmailCode(page);
  await fillOrderToReview(page);

  const submit = page.locator('[data-tour="step4-submit"]');
  await submit.click();
  // Straight to the code: the address is known, so there is nothing to type first.
  const sheet = page.getByRole('dialog', { name: 'Sahkan e-mel anda' });
  await expect(sheet).toContainText('Kod dihantar ke pelanggan.ujian@example.com');
  await expect(sheet.getByRole('button', { name: 'Teruskan dengan Google' })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Tukar e-mel' })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Hantar pautan pengesahan pula' })).toBeVisible();
  expect(codes.sent).toHaveLength(1);

  // Closing and opening it again keeps the code that was sent; no second e-mail.
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'Sahkan dengan kod' }).click();
  await sheet.locator('#auth-code').pressSequentially('123456');
  await expect(sheet).toHaveCount(0);
  expect(codes.sent).toHaveLength(1);
  // The open session goes along, so the server verifies this account instead of opening another.
  expect(codes.tried).toEqual([expect.objectContaining({ code: '123456', authorization: 'Bearer e2e-mock-token' })]);

  await expect(page.getByRole('button', { name: 'Sahkan dengan kod' })).toHaveCount(0);
  await submit.click();
  await expect(page.locator('#booking-sent-heading')).toBeVisible();
});

test('when no code can be sent the sheet says so and Google and the password still work', async ({ page }) => {
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true, startSignedOut: true });
  await seedAppStorage(page, { language: 'bm' });
  await page.route('**/api/auth/email-code', route => route.fulfill({ status: 503, json: { success: false, code: 'EMAIL_CODE_UNAVAILABLE' } }));
  await page.goto('/#/login');
  await page.getByRole('button', { name: 'Log masuk / Daftar' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#auth-code-email').fill('pelanggan.ujian@example.com');
  await dialog.getByRole('button', { name: 'Hantar kod' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Kod tidak dapat dihantar sekarang. Guna Google atau kata laluan.');
  await expect(dialog.getByRole('button', { name: 'Teruskan dengan Google' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Guna kata laluan' }).click();
  // The address already typed is carried over.
  await expect(dialog.locator('#auth-email')).toHaveValue('pelanggan.ujian@example.com');
  await dialog.locator('#auth-password').fill('SyntheticPass123!');
  await dialog.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/#\/app$/);
});

test('a customer without a password confirms account deletion with a code', async ({ page }) => {
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true, providerIds: [] });
  await seedAppStorage(page, { language: 'bm' });
  const codes = await mockEmailCode(page);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Padam akaun', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('input')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Hantar kod' }).click();
  const erase = dialog.getByRole('button', { name: 'Padam akaun kekal' });
  await expect(erase).toBeDisabled();
  await dialog.locator('#delete-account-code').fill('111111');
  await erase.click();
  await expect(dialog.getByRole('alert')).toHaveText('Kod itu tidak betul.');
  const events = () => page.evaluate(() => (window as unknown as { __e2eDeleteEvents: string[] }).__e2eDeleteEvents);
  expect(await events()).toEqual([]);
  await dialog.locator('#delete-account-code').fill('123456');
  await erase.click();
  await expect(dialog).toHaveCount(0);
  expect(codes.sent).toHaveLength(1);
  expect(await events()).toEqual(['customToken:e2e-custom-token', 'deleteAccountOnServer', 'signOut']);
});

test('migrates an offline booking to encrypted browser storage and recovers it after reload', async ({ page }) => {
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true });
  await seedAppStorage(page, { language: 'bm', theme: 'dark' });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('encrypted-queue-fixture')) return;
    sessionStorage.setItem('encrypted-queue-fixture', '1');
    localStorage.setItem('wawasan_pending_orders', JSON.stringify([{
      idempotencyKey: 'legacy-booking',
      orderPayload: { to: 'Example private booking', userId: 'cust_e2e_1' },
      queuedAt: 1,
    }]));
  });

  const readSavedBooking = () => page.evaluate(async () => {
    const queueModule = '/src/lib/pendingOrdersQueue.ts';
    const { rehydrateQueueFromNative } = await import(queueModule);
    return (await rehydrateQueueFromNative()).map((item: { idempotencyKey: string }) => item.idempotencyKey);
  });

  await page.goto('/#/app');
  await expect.poll(readSavedBooking).toEqual(['legacy-booking']);
  const disk = await page.evaluate(async () => {
    const record = await new Promise<{ key: CryptoKey; iv: Uint8Array; ciphertext: ArrayBuffer }>((resolve, reject) => {
      const db = indexedDB.open('WawasanOfflineBookings');
      db.onerror = () => reject(db.error);
      db.onsuccess = () => {
        const read = db.result.transaction('protected').objectStore('protected').get('queue');
        read.onerror = () => reject(read.error);
        read.onsuccess = () => { db.result.close(); resolve(read.result); };
      };
    });
    const plaintext = new TextDecoder().decode(record.ciphertext);
    return {
      legacy: localStorage.getItem('wawasan_pending_orders'),
      extractable: record.key.extractable,
      ivLength: record.iv.length,
      hasPlaintext: plaintext.includes('Example private booking') || plaintext.includes('legacy-booking'),
    };
  });
  expect(disk).toEqual({ legacy: null, extractable: false, ivLength: 12, hasPlaintext: false });
  await page.reload();
  await expect.poll(readSavedBooking).toEqual(['legacy-booking']);
});

for (const [language, theme, width] of [['bm', 'dark', 320], ['en', 'light', 1280]] as const) {
  test(`${language}: priority booking shows the nearest upcoming visible order and opens it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-11-28T08:00:00Z'));
    await setupCommonRoutes(page, {
      simulateCustomer: true,
      recoverProfileHistory: true,
      customerOrders: [
        { id: 'older-audit-booking', userId: 'cust_e2e_1', createdAt: '2026-11-23', date: '2026-12-30', status: 'pending' },
        { id: 'latest-audit-booking', userId: 'cust_e2e_1', createdAt: '2026-11-21', date: '2026-12-15', status: 'approved', quoteNo: 'QT 2026-00041' },
        { id: 'hidden-audit-booking', userId: 'cust_e2e_1', createdAt: '2026-11-23', deletedByUser: true },
        { id: 'other-account-booking', userId: 'other-fixture-user', createdAt: '2026-11-24' },
      ],
    });
    await seedAppStorage(page, { language, theme });
    await page.goto('/#/app');
    const bm = language === 'bm';
    const card = page.getByRole('region', { name: bm ? 'Tempahan anda' : 'Your booking' });
    await expect(card.getByRole('alert')).toBeVisible();
    await card.getByRole('button', { name: bm ? 'Cuba lagi' : 'Try again' }).click();
    // The customer reads the document number, never the database id.
    await expect(card.getByText('QT 2026-00041', { exact: true })).toBeVisible();
    await expect(card.getByText('latest-audit-booking', { exact: true })).toHaveCount(0);
    await expect(card.getByText(bm ? '15 Dis 26' : '15 Dec 26', { exact: true })).toBeVisible();
    await expect(card.getByText(bm ? 'Diluluskan' : 'Approved', { exact: true })).toBeVisible();
    await expect(card.getByRole('alert')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
    await card.screenshot({ path: test.info().outputPath('latest-booking.png') });
    await card.getByRole('link', { name: bm ? 'Lihat tempahan' : 'View booking' }).click();
    await expect(page).toHaveURL(/#\/profile\?booking=latest-audit-booking$/);
    await expect(page.getByRole('group', { name: bm ? 'Nombor rujukan latest-audit-booking' : 'Booking reference latest-audit-booking' })).toBeFocused();
    await expect(page.locator('.profile-order-card')).toHaveCount(2);
  });
}

test('unknown booking link shows only the signed-in customer history', async ({ page }) => {
  await setupCommonRoutes(page, { simulateCustomer: true, customerOrders: [
    { id: 'other-account-booking', userId: 'other-fixture-user', createdAt: '2026-11-24' },
  ] });
  await seedAppStorage(page, { language: 'en' });
  await page.goto('/#/profile?booking=other-account-booking');
  await expect(page.getByText('This booking is unavailable. Your booking history is shown below.')).toBeVisible();
  await expect(page.getByText('No past orders found', { exact: true })).toBeVisible();
  await expect(page.locator('.profile-order-card')).toHaveCount(0);
});

test('Android welcome waits for Get Started on each cold launch and preserves the customer session', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupCommonRoutes(page, { simulateCustomer: true });
  await seedAppStorage(page, { language: 'en', theme: 'dark' });
  await seedNativeLaunch(page, { legacyCompleted: true });
  await page.clock.install();
  await page.goto('/#/');
  const getStarted = page.getByRole('button', { name: 'Get Started' });
  await expect(getStarted).toBeEnabled();
  await expect(page.locator('.native-welcome')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.native-welcome')).toHaveAttribute('data-sign-ready', 'true');
  await page.clock.fastForward(5500);
  await expect(getStarted).toBeInViewport();
  await expect(page.locator('.customer-dashboard-welcome')).toHaveCount(0);
  expect(await page.evaluate(key => sessionStorage.getItem(key), nativeWelcomeKey)).toBeNull();

  await getStarted.focus();
  await expect(getStarted).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/app$/);
  await expect(page.locator('.customer-dashboard-welcome')).toBeVisible();
  expect(await page.evaluate(key => sessionStorage.getItem(key), nativeWelcomeKey)).toBe('true');

  // Reload within the same WebView session: do not mount or load the artwork.
  const requestedArtwork: string[] = [];
  page.on('request', request => {
    if (/wawasan-native-(neon|wall)/.test(request.url())) requestedArtwork.push(request.url());
  });
  await page.reload();
  await expect(page).toHaveURL(/#\/app$/);
  await expect(page.locator('.customer-dashboard-welcome')).toBeVisible();
  await expect(getStarted).toHaveCount(0);
  expect(requestedArtwork).toHaveLength(0);

  // Simulated process restart: clear session storage only. Durable legacy
  // preferences and the selected theme survive but do not bypass onboarding.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(getStarted).toBeEnabled();
  await expect(page.locator('.native-welcome')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.customer-dashboard-welcome')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(`CapacitorStorage.${key}`), legacyNativeWelcomeKey)).toBe('true');
  await getStarted.click();
  await expect(page).toHaveURL(/#\/app$/);
  await expect(page.locator('.customer-dashboard-welcome')).toBeVisible();
});

test('Android visitor with completed welcome in the current session sees the startup cover and reaches sign-in', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true });
  await seedAppStorage(page, { language: 'en' });
  await seedNativeLaunch(page, { completed: true, pauseSplash: true });
  await page.goto('/#/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('status').getByText('Opening the app…')).toBeAttached();
  await expect(page.getByRole('button', { name: 'Get Started' })).toHaveCount(0);
  await page.waitForFunction(() => '__finishStartupSplash' in window);
  await page.evaluate(() => (window as unknown as { __finishStartupSplash: () => void }).__finishStartupSplash());
  await expect(page).toHaveURL(/#\/login$/);
  await expect(page.getByRole('button', { name: 'Sign in / Register', exact: true })).toBeVisible();
});

test('returning Android administrator keeps the existing admin landing screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true, adminVerified: true });
  await seedAppStorage(page, { language: 'en', isAdmin: true });
  await seedNativeLaunch(page, { completed: true });
  const [verification] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/verify'
      && response.request().method() === 'GET' && response.status() === 200),
    page.goto('/#/'),
  ]);
  expect(await verification.json()).toMatchObject({ verified: true, admin: true });
  await expect(page).toHaveURL(/#\/admin$/);
  await expect(page.getByRole('navigation', { name: 'Admin navigation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get Started' })).toHaveCount(0);
});

for (const theme of ['dark', 'light'] as const) {
  // Owner decisions K7, K3 and D1: admin header icons show the icon only (no box, border or
  // shadow), keep a 44px target at every width, and the wordmark stays on one line.
  test(`${theme}: admin header icons are icon-only 44px targets beside a one-line wordmark`, async ({ page }) => {
    for (const width of [320, 412]) {
      await page.setViewportSize({ width, height: 760 });
      await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true, adminVerified: true });
      await seedAppStorage(page, { language: 'bm', isAdmin: true, theme });
      await seedNativeLaunch(page, { completed: true });
      await page.goto('/#/');
      await expect(page).toHaveURL(/#\/admin$/);
      const tools = page.locator('.admin-topbar .admin-header-tools .admin-control:visible');
      await expect(tools.first()).toBeVisible();
      const styles = await tools.evaluateAll(nodes => nodes.map(node => {
        const cs = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return { bg: cs.backgroundColor, border: cs.borderTopColor, shadow: cs.boxShadow, w: rect.width, h: rect.height };
      }));
      for (const style of styles) {
        expect(style.bg).toBe('rgba(0, 0, 0, 0)');
        expect(style.border).toBe('rgba(0, 0, 0, 0)');
        expect(style.shadow).toBe('none');
        expect(style.w).toBeGreaterThanOrEqual(44);
        expect(style.h).toBeGreaterThanOrEqual(44);
      }
      const wordmark = page.locator('.admin-mobile-brand .font-artistic');
      const lines = await wordmark.evaluate(node => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)));
      expect(lines).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}

test('Android administrator can open Settings and return without signing out', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true, adminVerified: true });
  await seedAppStorage(page, { language: 'bm', isAdmin: true });
  await seedNativeLaunch(page, { completed: true });
  await page.goto('/#/');

  const adminNavigation = page.getByRole('navigation', { name: 'Navigasi admin' });
  await expect(adminNavigation).toBeVisible();
  const account = page.locator('.admin-topbar').getByRole('button', { name: 'Akaun dan pilihan' });
  await expect(account).toBeInViewport();
  await account.click();
  const settings = page.getByRole('menuitem', { name: 'Tetapan' });
  await expect(settings).toBeInViewport();
  await settings.click();

  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.getByRole('heading', { name: 'Tetapan', exact: true })).toBeAttached();
  await expect(page.getByRole('heading', { name: 'Kawalan admin' })).toBeVisible();

  // Settings has no header ←; the admin keeps the panel's own bar there and goes back with it.
  await expect(page.locator('.customer-page-header .customer-back-button')).toHaveCount(0);
  await page.locator('#bottom-navigation').getByRole('button', { name: 'Hari ini', exact: true }).click();
  await expect(page).toHaveURL(/#\/admin$/);
  await expect(adminNavigation).toBeVisible();
});

for (const language of ['en', 'bm'] as const) {
  test(`${language}: admin gate offers email and Google sign-in, without customer registration`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true });
    await seedAppStorage(page, { language, theme: 'dark' });
    await page.goto('/#/login');
    const bm = language === 'bm';
    await page.getByRole('button', { name: bm ? 'Akses admin' : 'Admin access' }).click();
    await expect(page.getByRole('heading', { name: bm ? 'Akses admin terhad' : 'Admin access restricted' })).toBeVisible();
    await expect(page.getByText(bm ? 'Log masuk dengan e-mel atau akaun Google admin.' : 'Sign in with an administrator email or Google account.')).toBeVisible();
    await expect(page.getByRole('button', { name: bm ? 'Log masuk dengan kata laluan' : 'Log in with password' })).toHaveCount(0);
    await page.getByRole('button', { name: bm ? 'Log masuk' : 'Sign in', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(bm ? 'Guna e-mel atau akaun Google admin' : 'Use an administrator email or Google account')).toBeVisible();
    await expect(dialog.getByRole('button', { name: bm ? 'Log masuk dengan Google' : 'Sign in with Google' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: bm ? 'Daftar akaun' : 'Register account', exact: true })).toHaveCount(0);
    await expect(dialog.locator('#remember-biometrics')).toHaveCount(0); // no biometric hardware in the browser
    await page.screenshot({ path: `test-results/admin-gate-signin-${language}.png` });
  });
}

test('returning Android administrator cannot restore a rejected stored token', async ({ page }) => {
  await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true, adminVerified: false });
  await seedAppStorage(page, { language: 'en', isAdmin: true });
  await seedNativeLaunch(page, { completed: true });
  const [verification] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/verify'
      && response.request().method() === 'GET' && response.status() === 401),
    page.goto('/#/'),
  ]);
  expect(await verification.json()).toMatchObject({ success: false, error: 'Unauthorized' });
  await expect(page.getByRole('heading', { name: 'Admin access restricted' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Admin navigation' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('wawasan_admin_token'))).toBeNull();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('CapacitorStorage.wawasan_admin_token'))).toBeNull();
  await expect(page.getByRole('button', { name: 'Get Started' })).toHaveCount(0);
});

test('Android welcome remains usable when session storage cannot save completion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true });
  await seedAppStorage(page, { language: 'en' });
  await seedNativeLaunch(page, { failWelcomeWrite: true });
  await page.goto('/#/');
  const getStarted = page.getByRole('button', { name: 'Get Started' });
  await expect(getStarted).toBeEnabled();
  await expect(page.locator('.native-welcome')).toHaveAttribute('data-theme', 'light');
  await getStarted.click();
  await expect(page).toHaveURL(/#\/login$/);
  await expect(page.getByRole('button', { name: 'Sign in / Register', exact: true })).toBeVisible();
  expect(await page.evaluate(key => sessionStorage.getItem(key), nativeWelcomeKey)).toBeNull();
  await expect(getStarted).toHaveCount(0);
  await page.reload();
  await expect(getStarted).toBeEnabled();
  await getStarted.click();
  await expect(page).toHaveURL(/#\/login$/);
});

test('public landing aliases and fallback reach the same home screen', async ({ page }) => {
  test.setTimeout(75_000);
  await setupCommonRoutes(page);
  await seedAppStorage(page);
  for (const route of ['/home', '/main', '/unregistered-audit-route']) {
    await page.goto(`/#${route}`);
    await expect(page.locator('.landing-hero')).toBeVisible();
  }
  await expect(page).toHaveURL(/#\/$/);
});

test('signed-in profile distinguishes history failure from an empty result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await setupCommonRoutes(page, { simulateCustomer: true, recoverProfileHistory: true });
  await seedAppStorage(page, { language: 'en', theme: 'dark' });
  await page.goto('/#/profile');
  await expect(page.getByText('Could not load orders', { exact: true })).toBeVisible();
  await expect(page.getByText('No past orders found', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText('No past orders found', { exact: true })).toBeVisible();
});

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: profile booking cards show the guest count of every record shape`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await setupCommonRoutes(page, { simulateCustomer: true, customerOrders: [
      { id: 'quantity-only', userId: 'cust_e2e_1', createdAt: '2026-11-24', date: '2026-12-20', status: 'approved', quantity: 30 },
      { id: 'guests-only', userId: 'cust_e2e_1', createdAt: '2026-11-23', date: '2026-12-21', status: 'approved', guests: 45 } as never,
    ] });
    await seedAppStorage(page, { language: 'en', theme });
    await page.goto('/#/profile');
    const cards = page.locator('.profile-order-card');
    await expect(cards).toHaveCount(2, { timeout: 15_000 });
    await expect(cards.filter({ hasText: '30 pax' })).toHaveCount(1);
    await expect(cards.filter({ hasText: '45 pax' })).toHaveCount(1);
  });
}

test('cached empty history waits for server confirmation without showing an error', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupCommonRoutes(page, { simulateCustomer: true, recoverCachedHistory: true });
  await seedAppStorage(page, { language: 'en' });
  await page.goto('/#/profile');
  await page.waitForFunction(() => Boolean(Reflect.get(window, '__e2eCachedOrdersSeen')));
  await expect(page.getByRole('status', { name: 'Loading bookings' })).toBeVisible();
  await expect(page.getByText('Could not load orders', { exact: true })).toHaveCount(0);
  await expect(page.getByText('No past orders found', { exact: true })).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('e2e-confirm-orders')));
  await expect(page.getByText('No past orders found', { exact: true })).toBeVisible();
});

for (const failure of ['offline', 'timeout']) {
  test(`unconfirmed cached history can be retried after ${failure}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await setupCommonRoutes(page, { simulateCustomer: true, recoverCachedHistory: true });
    await seedAppStorage(page, { language: 'en' });
    await page.goto('/#/profile');
    await page.waitForFunction(() => Boolean(Reflect.get(window, '__e2eCachedOrdersSeen')));
    if (failure === 'offline') await page.context().setOffline(true);
    else await page.clock.fastForward(8_100);
    await expect(page.getByText('Could not load orders', { exact: true })).toBeVisible();
    await expect(page.getByText('No past orders found', { exact: true })).toHaveCount(0);
    if (failure === 'offline') await page.context().setOffline(false);
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(page.getByText('No past orders found', { exact: true })).toBeVisible();
  });
}

for (const width of [320, 390]) {
  test(`customer invoice retries downloads and renders with CSP at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    await setupCommonRoutes(page, { simulateCustomer: true, customerOrders: [
      { id: 'audit-mobile', userId: 'cust_e2e_1', invoiceNo: 'RW260001', status: 'completed', date: '2026-11-20', totalAmount: 100, guests: 40 },
    ] });
    await seedAppStorage(page, { language: 'en' });
    const pdf = new jsPDF();
    pdf.text('Synthetic invoice', 20, 20);
    let requests = 0;
    await page.route('**/api/invoice/audit-mobile/pdf?*', route => {
      requests += 1;
      if (requests === 1) return route.abort('internetdisconnected');
      return route.fulfill({
        contentType: 'application/pdf',
        body: requests === 2 ? 'Invalid PDF content' : Buffer.from(pdf.output('arraybuffer')),
      });
    });
    const response = await page.goto('/#/profile');
    expect(response?.headers()['content-security-policy']).toContain("connect-src 'self' https: wss: ws:");
    await page.locator('.profile-order-card').getByRole('button', { name: 'View details' }).click();
    await page.getByRole('dialog', { name: /^Booking details/ }).getByRole('button', { name: 'View invoice' }).click();
    const modal = page.getByRole('dialog', { name: 'Official invoice' });
    const retry = modal.getByRole('button', { name: 'Retry' });
    const download = modal.getByRole('button', { name: 'Download PDF' });
    await expect(retry).toBeVisible();
    await expect(download).toBeDisabled();
    await retry.click();
    await expect(retry).toBeVisible();
    await expect(download).toBeDisabled();
    await retry.click();
    await expect(modal.locator('canvas').first()).toBeVisible();
    const downloadLink = modal.getByRole('link', { name: 'Download PDF' });
    await expect(downloadLink).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const downloadEvent = page.waitForEvent('download');
    await downloadLink.click();
    expect((await downloadEvent).suggestedFilename()).toBe('Invoice_RW260001.pdf');
    expect(requests).toBe(3);
  });
}

test('local sign-in fixture covers reset, invalid credentials and successful entry', async ({ page }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await setupCommonRoutes(page, { simulateCustomer: true, startSignedOut: true });
  await seedAppStorage(page, { language: 'en', theme: 'dark' });
  await page.goto('/#/login');
  await page.getByRole('button', { name: 'Sign in / Register', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Use a password' }).click();
  await dialog.getByRole('button', { name: 'Forgot password?' }).click();
  const email = dialog.locator('#auth-email');
  await email.fill('invalid');
  expect(await email.evaluate((input: HTMLInputElement) => input.validity.typeMismatch)).toBe(true);
  await email.fill('pelanggan.ujian@example.com');
  await dialog.locator('button[type="submit"]').click();
  await expect(page.getByText('Email sent', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Sign in' })).toBeFocused();

  const password = dialog.locator('#auth-password');
  await password.fill('wrong-fixture-value');
  await dialog.locator('button[type="submit"]').click();
  await expect(page.getByText('Invalid email or password.', { exact: true })).toBeVisible();
  await password.fill('SyntheticPass123!');
  await dialog.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/#\/app$/);
  await expect(page.getByText('Pelanggan Ujian', { exact: true })).toBeVisible();
});


test('customer booking filters separate active and history without changing invoice selection', async ({ page }) => {
  await setupCommonRoutes(page, { simulateCustomer: true, customerOrders: [
    { id: 'active-booking-fixture', userId: 'cust_e2e_1', status: 'pending', date: '2026-12-15' },
    { id: 'history-booking-fixture', userId: 'cust_e2e_1', status: 'completed', date: '2026-11-20' },
  ] });
  await seedAppStorage(page, { language: 'en' });
  await page.goto('/#/profile');
  const filters = page.getByRole('group', { name: 'Filter bookings' });
  await expect(page.locator('.profile-order-card')).toHaveCount(2);
  await filters.getByRole('button', { name: 'Active 1' }).click();
  await expect(page.locator('.profile-order-card')).toHaveCount(1);
  await filters.getByRole('button', { name: 'History 1' }).click();
  await expect(page.locator('.profile-order-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Combine invoices' }).click();
  await expect(page.locator('.profile-order-card')).toHaveCount(2);
  // The tick stands where "View details" was, so choosing adds no line to a card.
  await expect(page.getByRole('button', { name: 'View details' })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Select 15 December 2026' }).check();
  await expect(page.getByRole('button', { name: 'Export 1 Invoices' })).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`a booking the restaurant removed says so, and only a paid invoice can be hidden, ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 1400 });
    const billed = { userId: 'cust_e2e_1', status: 'billed', officialInvoiceNo: 'RW000001', totalAmount: 500, billedAt: '2026-11-20' };
    await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true, customerOrders: [
      { id: 'removed-fixture', userId: 'cust_e2e_1', status: 'pending', date: '2026-12-15', deletedByAdmin: true },
      { ...billed, id: 'unpaid-fixture', date: '2026-12-14', deletedByUser: true },
      { ...billed, id: 'paid-fixture', date: '2026-12-13', officialInvoiceNo: 'RW000002', paymentStatus: 'paid' },
    ] as never });
    await seedAppStorage(page, { language: 'bm', theme });
    await page.goto('/#/profile');
    const card = (day: string) => page.locator('.profile-order-card').filter({ has: page.getByRole('heading', { name: day }) });
    await expect(page.locator('.profile-order-card')).toHaveCount(3);
    const removed = card('15 Disember 2026');
    await expect(removed.getByText('Dibuang', { exact: true })).toBeVisible();
    await expect(removed.getByText(/Restoran telah membuang tempahan ini/)).toBeVisible();
    await expect(page.getByText('Dibuang', { exact: true })).toHaveCount(1);
    await page.screenshot({ path: info.outputPath('removed.png'), animations: 'disabled' });
    for (const [day, hides] of [['15 Disember 2026', 1], ['14 Disember 2026', 0], ['13 Disember 2026', 1]] as const) {
      await card(day).getByRole('button', { name: /^Tindakan tempahan/ }).click();
      const actions = page.getByRole('dialog', { name: 'Tindakan tempahan' });
      await expect(actions.getByRole('button', { name: 'Tempah semula' })).toBeVisible();
      await expect(actions.getByRole('button', { name: 'Sorok dari senarai saya' })).toHaveCount(hides);
      await page.keyboard.press('Escape');
      await expect(actions).toHaveCount(0);
    }
    await removed.getByRole('button', { name: 'Lihat butiran' }).click();
    const details = page.getByRole('dialog');
    await expect(details.getByText(/Restoran telah membuang tempahan ini/)).toBeVisible();
    await expect(details.getByRole('button', { name: /Ingatkan|Batal/ })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('removed-sheet.png'), animations: 'disabled' });
  });
}

test('customer booking cards: short, alternating shades, gold only for live tracking', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true, customerOrders: [
    { id: 'approved-fixture', userId: 'cust_e2e_1', status: 'approved', date: '2026-12-15', guests: 30 },
    { id: 'transit-fixture', userId: 'cust_e2e_1', status: 'in_transit', date: '2026-12-14', guests: 30 },
    { id: 'completed-fixture', userId: 'cust_e2e_1', status: 'completed', date: '2026-11-20', guests: 30 },
    { id: 'pending-fixture', userId: 'cust_e2e_1', status: 'pending', date: '2026-12-16', guests: 30 },
  ] });
  await seedAppStorage(page, { language: 'bm', theme: 'dark' });
  await seedNativeLaunch(page, { completed: true });
  await page.goto('/#/app');
  await page.getByRole('link', { name: /^Semua tempahan/ }).click();
  await page.mouse.move(0, 0);
  const cards = page.locator('.profile-order-card');
  await expect(cards).toHaveCount(4);
  // Audit P2: one gold button on the list, and only for the action that is live now.
  const gold = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-sunshine-cta').trim());
  const golden = await cards.locator('button').evaluateAll((buttons) => buttons
    .map((button) => getComputedStyle(button).backgroundColor)
    .filter((colour) => colour !== 'rgba(0, 0, 0, 0)'));
  expect(gold).not.toBe('');
  for (const [status, live] of [
    ['Diluluskan', false],
    ['Dalam perjalanan', true],
    ['Selesai', false],
  ] as const) {
    const card = cards.filter({ hasText: status });
    // Details is plain text in the action colour; Track is on the card only while the food is on its way.
    await expect(card.getByRole('button', { name: 'Lihat butiran', exact: true })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(card.getByRole('button', { name: 'Jejak penghantaran', exact: true })).toHaveCount(live ? 1 : 0);
    const actions = card.locator('.profile-order-footer button');
    await expect(actions).toHaveCount(live ? 3 : 2);
    const boxes = await actions.evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect()).map(({ top, width, height }) => ({ top: Math.round(top), width, height })));
    expect(new Set(boxes.map(box => box.top)).size).toBe(1);
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(43.9);
      expect(box.height).toBeGreaterThanOrEqual(43.9);
    }
  }
  const pending = cards.filter({ hasText: 'Menunggu' });
  await expect(pending.getByRole('button', { name: 'Jejak penghantaran', exact: true })).toHaveCount(0);
  // Owner, 2026-12-25: a card is short, and every second one has its own shade.
  const looks = await cards.evaluateAll(items => items.map(item => ({ height: item.getBoundingClientRect().height, shade: getComputedStyle(item).backgroundColor })));
  for (const look of looks) expect(look.height).toBeLessThanOrEqual(150);
  expect(looks[0].shade).toBe(looks[2].shade);
  expect(looks[1].shade).toBe(looks[3].shade);
  expect(looks[0].shade).not.toBe(looks[1].shade);
  const trackFill = await cards.filter({ hasText: 'Dalam perjalanan' }).getByRole('button', { name: 'Jejak penghantaran', exact: true })
    .evaluate((button) => getComputedStyle(button).backgroundColor);
  expect(golden.filter((colour) => colour === trackFill)).toHaveLength(1);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await cards.filter({ hasText: 'Dalam perjalanan' }).screenshot({ path: info.outputPath('profile-card-320.png'), animations: 'disabled' });
});

const detailsBooking = {
  id: 'details-fixture', userId: 'cust_e2e_1', status: 'billed', invoiceNo: 'RW000000', date: '2027-01-14', time: '12:30',
  to: 'Syarikat Contoh Sdn Bhd', department: 'Teknologi Maklumat', attn: 'Puan Rosnah Contoh', name: 'Aina Contoh',
  contact: '012-000 0000', email: 'aina@example.com', location: 'Dewan Contoh, Jalan Contoh, Presint 2, 62100 Putrajaya', locationDetails: 'Blok C, Aras 5',
  quantity: 40, meals: ['lunch'], preparationType: 'buffet', dishes: ['Asam Pedas Ikan Pari', 'Ayam Masak Merah', 'Teh O Ais'],
  menu: 'Tengahari: Asam Pedas Ikan Pari, Ayam Masak Merah | Minuman: Teh O Ais', notes: 'Dua orang vegetarian',
  prices: { lunch: 12.5 }, deliveryCharge: 50, totalAmount: 550,
} as unknown as Partial<Order> & { id: string; userId: string };

for (const [theme, width, height, textScale] of [
  ['dark', 390, 844, 1], ['light', 320, 640, 1], ['dark', 320, 640, 2], ['light', 768, 1024, 1],
] as const) {
  test(`${theme} ${width}px text x${textScale}: "Lihat butiran" holds the whole booking and its invoice`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true, customerOrders: [detailsBooking] });
    await seedAppStorage(page, { language: 'bm', theme });
    const pdf = new jsPDF();
    pdf.text('Synthetic invoice', 20, 20);
    await page.route('**/api/invoice/details-fixture/pdf?*', route => route.fulfill({ contentType: 'application/pdf', body: Buffer.from(pdf.output('arraybuffer')) }));
    await page.goto('/#/profile');
    const open = page.locator('.profile-order-card').getByRole('button', { name: 'Lihat butiran', exact: true });
    await expect(open).toBeVisible({ timeout: 15_000 });
    if (textScale > 1) await page.evaluate((scale) => { document.documentElement.style.fontSize = `${16 * scale}px`; }, textScale);
    await open.click();
    const sheet = page.getByRole('dialog', { name: 'Butiran tempahan: 14 Januari 2027 Khamis' });
    await expect(sheet).toBeVisible();
    // Who booked is folded down to the name; one tap opens the rest.
    const people = sheet.locator('.order-details-rows');
    await expect(people).toBeHidden();
    await sheet.getByRole('heading', { name: 'PIC' }).click();
    await expect(people).toBeVisible();
    for (const text of ['12:30 PM · 40 pax · Bufet', 'Ayam Masak Merah', 'Blok C, Aras 5', '40 × RM 12.50', 'RM 550.00', 'Dua orang vegetarian', 'Puan Rosnah Contoh', 'Aina Contoh', '012-000 0000']) {
      const part = sheet.getByText(text, { exact: true }).last();
      await part.scrollIntoViewIfNeeded();
      await expect(part).toBeInViewport();
    }
    // Nothing is cut at the sides, and the foot and the close button stay on screen.
    expect(await sheet.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    expect(await sheet.locator('.order-details-body').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    const invoice = sheet.getByRole('button', { name: 'Lihat invois' });
    await expect(invoice).toBeInViewport({ ratio: 1 });
    await expect(sheet.locator('[data-slot="dialog-close"]')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('details.png'), animations: 'disabled' });

    // The document opens on its own, and closing it comes back to the details.
    await invoice.click();
    const preview = page.getByRole('dialog', { name: 'Invois rasmi' });
    await expect(preview).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await preview.getByRole('button', { name: 'Tutup', exact: true }).click();
    await expect(preview).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });
}

for (const [language, theme, width, height, native] of [
  ['bm', 'dark', 320, 640, true],
  ['bm', 'light', 320, 640, true],
  ['en', 'light', 390, 780, true],
  ['en', 'light', 1280, 844, false],
] as const) {
  test(`customer hub ${language} ${theme} ${width}px: ready state fits and account opens directly`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date('2026-11-28T08:00:00Z'));
    await setupCommonRoutes(page, {
      simulateCustomer: true,
      verifiedCustomer: true,
      customerOrders: [{ id: 'compact-booking-reference', userId: 'cust_e2e_1', status: 'approved', date: '2026-12-15', guests: 30 }],
    });
    await seedAppStorage(page, { language, theme });
    if (native) await seedNativeLaunch(page, { completed: true });
    const bm = language === 'bm';
    await page.goto('/#/app');
    const welcome = page.locator('.customer-dashboard-welcome');
    const booking = page.getByRole('region', { name: bm ? 'Tempahan anda' : 'Your booking' });
    const viewBooking = booking.getByRole('link', { name: bm ? 'Lihat tempahan' : 'View booking' });
    await expect(viewBooking).toBeVisible();
    const header = page.locator('.customer-page-header');
    await expect.poll(async () => {
      const [headerRect, welcomeRect] = await Promise.all([header.boundingBox(), welcome.boundingBox()]);
      return Boolean(headerRect && welcomeRect && welcomeRect.y >= headerRect.y + headerRect.height - 1);
    }).toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (native) {
      const shortcuts = page.getByRole('region', { name: bm ? 'Urus katering' : 'Manage catering' });
      const dock = page.locator('#bottom-navigation');
      await expect.poll(async () => {
        const [action, actions, navigation] = await Promise.all([
          viewBooking.boundingBox(), shortcuts.boundingBox(), dock.boundingBox(),
        ]);
        return Boolean(action && actions && navigation &&
          action.y + action.height <= navigation.y && actions.y + actions.height <= navigation.y);
      }).toBe(true);
    }

    await page.screenshot({ path: info.outputPath('customer-hub.png'), animations: 'disabled' });
    await welcome.getByRole('link', { name: bm ? 'Maklumat akaun' : 'Account details' }).click();
    await expect(page).toHaveURL(/#\/profile\?tab=profile$/);
    await expect(page.getByRole('tab', { name: bm ? 'Profil' : 'Profile', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: bm ? 'Tempahan' : 'Orders', exact: true }).click();
    const details = page.getByRole('button', { name: bm ? 'Lihat butiran' : 'View details', exact: true });
    await expect(details).toBeVisible();
    await page.screenshot({ path: info.outputPath('customer-orders.png'), animations: 'disabled' });
    if (native) {
      await expect.poll(async () => {
        const [action, dock] = await Promise.all([details.boundingBox(), page.locator('#bottom-navigation').boundingBox()]);
        return Boolean(action && dock && action.y + action.height <= dock.y);
      }).toBe(true);
    }
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: new messages push nothing under the bottom bar at 320px`, async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.clock.setFixedTime(new Date('2026-11-28T08:00:00Z'));
    await setupCommonRoutes(page, {
      simulateCustomer: true,
      verifiedCustomer: true,
      customerOrders: [{ id: 'compact-booking-reference', userId: 'cust_e2e_1', status: 'approved', date: '2026-12-15', guests: 30 }],
    });
    await page.route('**/api/inbox**', (route) => route.fulfill({ json: route.request().method() === 'POST' ? { success: true } : {
      success: true,
      unread: 2,
      messages: ['m2', 'm1'].map((id) => ({
        id, orderId: 'compact-booking-reference', status: 'approved', title: 'Tempahan anda diluluskan',
        body: 'Restoran telah meluluskan tempahan anda.', at: '2026-11-28T07:00:00.000Z', unread: true,
      })),
    } }));
    await seedAppStorage(page, { language: 'bm', theme });
    await seedNativeLaunch(page, { completed: true });
    const dock = page.locator('#bottom-navigation');
    const isAboveDock = (target: Locator) => expect.poll(async () => {
      const [box, bar] = await Promise.all([target.boundingBox(), dock.boundingBox()]);
      return Boolean(box && bar && box.y + box.height <= bar.y);
    }).toBe(true);

    await page.goto('/#/app');
    await expect(page.getByText('2 mesej baharu')).toBeVisible();
    await isAboveDock(page.getByRole('link', { name: 'Lihat tempahan' }));
    await isAboveDock(page.getByRole('region', { name: 'Urus katering' }));

    await page.goto('/#/profile');
    const bell = page.getByRole('button', { name: 'Mesej (2 baharu)' });
    await expect(bell).toBeVisible();
    const bellBox = await bell.boundingBox();
    expect(bellBox?.width).toBeGreaterThanOrEqual(43.9);
    expect(bellBox?.height).toBeGreaterThanOrEqual(43.9);
    await isAboveDock(page.getByRole('button', { name: 'Lihat butiran', exact: true }));
    await page.screenshot({ path: info.outputPath('inbox-news-320.png'), animations: 'disabled' });

    await bell.click();
    await expect(page.getByRole('dialog', { name: 'Mesej' }).getByRole('heading', { name: /Tempahan anda diluluskan/ })).toHaveCount(2);
  });
}

test('signed-in customer can open Settings from the mobile navigation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true });
  await seedAppStorage(page, { language: 'en' });
  await seedNativeLaunch(page, { completed: true });
  await page.goto('/#/');

  await expect(page).toHaveURL(/#\/app$/);
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await navigation.getByRole('button', { name: 'Settings', exact: true }).click();

  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeAttached();
  await expect(page.getByRole('button', { name: 'Account notification preferences', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Admin controls' })).toHaveCount(0);
});

test('customer settings opens the existing preferences and saves notification fields only', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true });
  await seedAppStorage(page, { language: 'en', theme: 'dark' });

  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Account notification preferences', exact: true }).click();
  await expect(page).toHaveURL(/#\/profile\?tab=preferences$/);
  const preferences = page.getByRole('tab', { name: 'Notifications', exact: true });
  await expect(preferences).toHaveAttribute('aria-selected', 'true');
  const preferencesPanel = page.getByRole('tabpanel');
  const switchControl = preferencesPanel.getByRole('switch').first();
  await expect(switchControl).toHaveAttribute('aria-checked', 'true');
  await expect(switchControl).toBeEnabled();
  await switchControl.click();
  await preferencesPanel.getByRole('button', { name: /save/i }).click();
  await expect(page.getByText('Notification preferences saved', { exact: true })).toBeVisible();
  const writes = await page.evaluate(() =>
    (window as unknown as { __e2eProfileChanges: Array<{ path: string; fields: Record<string, unknown> }> }).__e2eProfileChanges
  );
  expect(writes).toEqual([{
    path: 'users/cust_e2e_1',
    fields: {
      notifyOrderStatus: false,
      notifyBilledUpdates: true,
      notifyCancelApproval: true,
      updatedAt: expect.any(String),
    },
  }]);

  await page.getByRole('tab', { name: 'Locations', exact: true }).click();
  await expect(page).toHaveURL(/#\/profile\?tab=locations$/);
  await preferences.click();
  await expect(preferences).toHaveAttribute('aria-selected', 'true');
  await expect(preferencesPanel.getByRole('switch').first()).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => (window as unknown as { __e2eOrderReads: number }).__e2eOrderReads)).toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(/#\/settings$/);
});

// The Android status bar is transparent over the app's own top edge, so it
// shows the colour on screen. Its icons follow the theme: dark in light,
// light in dark. There is no longer a status bar colour setting.
test('Android status bar shows the screen colour and its icons follow the theme', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 780 });
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true });
  await seedAppStorage(page, { language: 'en', theme: 'light' });
  await seedNativeLaunch(page, { completed: true, statusBar: true });
  await page.addInitScript(() => localStorage.setItem('statusBarColor', '#E83D20'));
  await page.goto('/#/app');
  await expect(page.locator('.customer-page-header')).toBeVisible({ timeout: 20_000 });

  type Call = { method: string; input?: { style?: string; color?: string } };
  const calls = () => page.evaluate(() => ((window as unknown as { __statusBarCalls?: unknown[] }).__statusBarCalls ?? []) as Call[]);
  const lastStyle = async () => (await calls()).filter(call => call.method === 'setStyle').at(-1)?.input?.style;
  await expect.poll(lastStyle).toBe('LIGHT');
  await expect.poll(async () => (await calls()).filter(call => call.method === 'setBackgroundColor').map(call => call.input?.color)).toEqual(expect.arrayContaining(['#00000000']));
  expect((await calls()).every(call => call.method !== 'setBackgroundColor' || call.input?.color === '#00000000')).toBe(true);
  await expect(page.getByTestId('android-status-bar-backdrop')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('statusBarColor'))).toBeNull();
  // The light header is one colour up to the very top, with no green strip.
  expect(await page.locator('.customer-page-header').evaluate(el => getComputedStyle(el).backgroundImage)).toBe('none');

  await page.locator('.customer-theme-toggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(lastStyle).toBe('DARK');

  await page.goto('/#/settings');
  await expect(page.locator('#settings-account')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Status Bar Color', { exact: true })).toHaveCount(0);
});

// The sign-in card is liquid glass: the faded batik shows through, blurred.
// Every line of card text must stay at WCAG AA (4.5:1) over the pixels that
// are really behind it. The wordmark and "Pak Usop" are logo text.
for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: glass sign-in card keeps its text readable over the batik`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupCommonRoutes(page, { startSignedOut: true });
    await seedAppStorage(page, { language: 'en', theme });
    await page.goto('/#/login');
    const card = page.locator('.login-card');
    await expect(card).toBeVisible({ timeout: 20_000 });
    expect(await card.evaluate(el => getComputedStyle(el).backdropFilter)).toContain('blur');
    await page.waitForTimeout(800);

    const texts = await card.evaluate((el) => {
      const box = el.getBoundingClientRect();
      // Real pixels are measured, so text on buttons and chips counts too.
      const leaves = [...el.querySelectorAll('p, span, div, button')].filter(node =>
        [...node.childNodes].some(child => child.nodeType === Node.TEXT_NODE && child.textContent!.trim())
        && !node.closest('h1, .font-accent'));
      return leaves.map((node) => {
        // The text's own box, not its element's: a button's rounded corners show the card.
        const range = document.createRange();
        const textNodes = [...node.childNodes].filter(child => child.nodeType === Node.TEXT_NODE && child.textContent!.trim());
        range.setStartBefore(textNodes[0]);
        range.setEndAfter(textNodes[textNodes.length - 1]);
        const r = range.getBoundingClientRect();
        return { text: node.textContent!.trim().slice(0, 30), color: getComputedStyle(node).color, x: r.x - box.x, y: r.y - box.y, w: r.width, h: r.height };
      });
    });
    expect(texts.length).toBeGreaterThan(1);
    await page.addStyleTag({ content: '.login-card *{color:transparent!important;caret-color:transparent!important}.login-card :is(svg,img){visibility:hidden!important}' });
    await page.waitForTimeout(200);
    const shot = (await card.screenshot({ animations: 'disabled' })).toString('base64');
    const results = await page.evaluate(async ({ shot, texts }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(image, 0, 0);
      const scale = image.width / document.querySelector('.login-card')!.getBoundingClientRect().width;
      const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const rgba = (color: string) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = color; probe.fillRect(0, 0, 1, 1); const d = probe.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const lum = (c: number[]) => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return texts.map(({ text, color, x, y, w, h }) => {
        const fg = rgba(color);
        const data = ctx.getImageData(Math.round(x * scale), Math.round(y * scale), Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))).data;
        const ratios: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const bg = [data[i], data[i + 1], data[i + 2]];
          const text = fg.slice(0, 3).map((v, k) => v * fg[3] + bg[k] * (1 - fg[3]));
          const [a, b] = [lum(text), lum(bg)].sort((m, n) => n - m);
          ratios.push((a + 0.05) / (b + 0.05));
        }
        ratios.sort((a, b) => a - b);
        return { text, ratio: ratios[Math.floor(ratios.length * 0.02)] };
      });
    }, { shot, texts });
    for (const { text, ratio } of results) expect(ratio, text).toBeGreaterThanOrEqual(4.5);
  });
}

// Admin controls on a phone are 44px touch targets (K3, audit A5/G5). Inline
// links inside table text and the skip link are exempt; switches and the icon-size
// Copy ID button keep their look and extend the hit area with a 12px ::before.
test('admin controls at 390px are 44px touch targets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupCommonRoutes(page, { adminVerified: true });
  await seedAppStorage(page, { language: 'en', theme: 'dark', isAdmin: true });
  const base = { contact: '', email: '', dateTime: '', location: '', meals: ['lunch'], quantity: 30 };
  await page.route('**/api/admin/orders', route => route.fulfill({ json: { success: true, orders: [
    { ...base, id: 'pending-a', name: 'Target fixture', to: 'Target fixture', date: '2026-12-20', time: '12:00', status: 'pending' },
  ] } }));
  await page.goto('/#/admin');
  const nav = page.getByRole('navigation', { name: 'Admin navigation' });
  await expect(nav).toBeVisible({ timeout: 20_000 });
  const small = () => page.evaluate(() => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('main button, main select, main [role=switch], main [role=tab]')) {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('td, .admin-table-cell')) continue;
      const before = getComputedStyle(el, '::before');
      const extra = before.content !== 'none' && before.position === 'absolute' ? -2 * parseFloat(before.top || '0') : 0;
      if (r.width + extra < 44 || r.height + extra < 44) found.push(`${Math.round(r.width)}x${Math.round(r.height)} ${(el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 30)}`);
    }
    return found;
  });
  for (const view of ['Today', 'Schedule', 'Orders']) {
    await nav.getByRole('button', { name: view, exact: true }).click();
    await page.waitForTimeout(500);
    expect(await small(), view).toEqual([]);
  }
  await nav.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: 'Menu manager' }).click();
  await expect(page.getByRole('heading', { name: 'Menu manager', exact: true })).toBeVisible();
  expect(await small(), 'Menu manager').toEqual([]);
});
