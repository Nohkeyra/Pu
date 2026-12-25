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
            export const app = {};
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


test.use({ deviceScaleFactor: 2, reducedMotion: 'reduce', timezoneId: 'Asia/Kuala_Lumpur' } as never);
const OUT = process.env.OUT ?? 'gambar';
const uid = 'cust_e2e_1';
const base = { userId: uid, name: 'Aina Contoh', contact: '012-000 0000', email: 'aina@example.com', to: 'Syarikat Contoh Sdn Bhd', department: 'Teknologi Maklumat', attn: 'Puan Rosnah Contoh', location: 'Dewan Contoh, Jalan Contoh, Presint 2, 62100 Putrajaya', locationDetails: 'Blok C, Aras 5, Bilik Cempaka', delivery: 'delivery', preparationType: 'buffet', eventType: 'pejabat' };
const worst = { userId: uid, date: '2027-09-30', time: '12:30', quantity: 1000, meals: ['breakfast', 'lunch', 'hi_tea'], paxByMeal: { breakfast: 1000, lunch: 850, hi_tea: 1000 }, preparationType: 'buffet', delivery: 'delivery', eventType: 'pejabat',
  name: 'Tengku Nur Aleesya Batrisyia binti Tengku Muhammad Khairul Anwar', attn: 'Yang Berbahagia Datuk Seri Ir. Dr. Muhammad Hafizuddin bin Abdul Rahman', to: 'Kementerian Perumahan dan Kerajaan Tempatan Contoh, Jabatan Perancangan Bandar dan Desa Semenanjung', department: 'Bahagian Khidmat Pengurusan dan Pembangunan Sumber Manusia, Unit Majlis Rasmi', contact: '012-000 0000 / 03-0000 0000 samb. 1234', email: 'tengku.nur.aleesya.batrisyia@perancangan-bandar.kementerian-contoh.example.com',
  location: 'Dewan Serbaguna Kompleks Pentadbiran Kerajaan Persekutuan Contoh, Blok B2, Persiaran Perdana Contoh, Presint 4, 62100 Wilayah Persekutuan Putrajaya', locationDetails: 'Masuk ikut pintu belakang, naik lif barang ke Aras 12, Bilik Mesyuarat Utama Cempaka Sari',
  menu: 'Sarapan: Nasi Lemak Ayam Goreng Berempah, Lontong Sayur Lodeh, Mee Kari, Roti Canai | Tengahari: Asam Pedas Ikan Pari, Ayam Masak Merah, Daging Masak Hitam Special, Sayur Campur, Ulam-ulaman dan Sambal Belacan, Kerabu Mangga | Hi Tea: Karipap, Kuih Seri Muka, Kuih Lapis, Pulut Panggang | Minuman: Teh Tarik, Teh O Ais, Kopi O, Air Sirap Bandung | Menu Lain: Tolong sediakan juga sedikit bubur nasi untuk dua tetamu warga emas yang tidak boleh makan pedas, terima kasih banyak',
  notes: 'Mohon sampai awal sebelum 11:30 pagi kerana VIP tiba pukul 12 tengah hari. Parkir lori di hadapan lobi tidak dibenarkan.\nHubungi pengawal di pondok A dahulu.', prices: { breakfast: 25.5, lunch: 45, hi_tea: 32.75 }, deliveryCharge: 350, serviceChargeRate: 10, serviceChargeAmount: 9650, totalAmount: 106500, paymentStatus: 'unpaid' };
const orders = [
  { ...base, id: 'o1', status: 'in_transit', deliveryStage: 'on_the_way', invoiceNo: 'RW000000', date: '2026-12-25', time: '08:00', quantity: 60, meals: ['breakfast'], menu: 'Sarapan: Nasi Lemak Ayam Goreng | Minuman: Teh Tarik', dishes: ['Nasi Lemak Ayam Goreng', 'Teh Tarik'], prices: { breakfast: 12 }, deliveryCharge: 50, totalAmount: 770 },
  { ...base, id: 'o2', status: 'pending', date: '2027-01-14', time: '12:30', quantity: 40, meals: ['lunch'], menu: 'Tengahari: Asam Pedas Ikan Pari, Ayam Masak Merah, Sayur Campur | Minuman: Teh O Ais | Menu Lain: Kek hari jadi kecil untuk ketua', dishes: ['Asam Pedas Ikan Pari', 'Ayam Masak Merah', 'Sayur Campur', 'Teh O Ais'], notes: 'Dua orang vegetarian' },
  { ...base, id: 'o3', status: 'approved', quoteNo: 'QT 2027-00000', date: '2027-01-20', time: '09:00', quantity: 60, paxByMeal: { breakfast: 60, hi_tea: 25 }, meals: ['breakfast', 'hi_tea'], menu: 'Sarapan: Lontong | Hi Tea: Karipap, Kuih Seri Muka | Minuman: Kopi O', menuByMeal: { breakfast: 'Lontong | Minuman: Kopi O', hi_tea: 'Karipap, Kuih Seri Muka' }, dishes: ['Lontong', 'Karipap', 'Kuih Seri Muka', 'Kopi O'] },
  { ...base, id: 'o4', status: 'cancel_requested', date: '2027-02-02', time: '13:00', quantity: 120, meals: ['lunch'], menu: 'Tengahari: Nasi Minyak, Rendang Daging', dishes: ['Nasi Minyak', 'Rendang Daging'] },
  { ...base, id: 'o5', status: 'completed', invoiceNo: 'RW000001', date: '2026-11-20', time: '10:00', quantity: 30, meals: ['breakfast'], menu: 'Sarapan: Mee Goreng', dishes: ['Mee Goreng'], prices: { breakfast: 10 }, totalAmount: 300 },
  { ...base, id: 'o6', status: 'rejected', rejectionReasonCode: 'full', date: '2026-11-18', time: '12:00', quantity: 200, meals: ['lunch'], menu: 'Tengahari: Nasi Ayam', dishes: ['Nasi Ayam'] },
  { ...base, id: 'o7', status: 'cancelled', cancellationCharge: 120, date: '2026-11-10', time: '12:00', quantity: 50, to: 'Majlis Persendirian', department: '', attn: 'Aina Contoh', delivery: 'pickup', location: '', meals: ['lunch'], menu: 'Set Box Makanan & Minuman', preparationType: 'meal_box' },
  { ...worst, id: 'w1', status: 'billed', invoiceNo: 'RW000099' },
  { ...worst, id: 'w2', status: 'pending', time: '', quantity: 1, name: 'Jo', to: 'Majlis Persendirian', department: '', attn: '', contact: '', email: '', location: '', locationDetails: '', notes: '', menu: '', dishes: [], paxByMeal: undefined, meals: ['lunch'], prices: {}, totalAmount: 0 },
] as never[];
const shot = (page: Page, name: string, full = false) => page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 82, fullPage: full, animations: 'disabled' });
async function shotForm(page: Page, name: string) {
  const cdp = await page.context().newCDPSession(page);
  const { data } = await Promise.race([
    cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }),
    page.waitForTimeout(15_000).then(() => ({ data: '' })),
  ]);
  console.log('KIRA borang', name, data.length);
  fs.mkdirSync(OUT, { recursive: true });
  if (data) fs.writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(data, 'base64'));
}
async function open(page: Page, theme: 'dark' | 'light', width: number, height: number, path: string, native = true, only?: string[]) {
  await page.setViewportSize({ width, height });
  await page.clock.setFixedTime(new Date('2026-12-25T01:00:00Z'));
  await setupCommonRoutes(page, { simulateCustomer: true, verifiedCustomer: true, customerOrders: only ? orders.filter((o: any) => only.includes(o.id)) : orders });
  await page.route('**/api/invoice/**', route => route.fulfill({ contentType: 'application/pdf', body: fs.readFileSync('e2e/contoh.pdf') }));
  await seedAppStorage(page, { language: 'bm', theme });
  if (native) await seedNativeLaunch(page, { completed: true });
  await page.goto(path);
  await page.locator('.profile-order-card, .customer-step-one').first().waitFor({ timeout: 40_000 });
  await page.evaluate(() => document.fonts.ready);
}
const cards = (page: Page) => page.locator('.profile-order-card');
for (const theme of ['dark', 'light'] as const) {
  test(`senarai ${theme}`, async ({ page }) => {
    await open(page, theme, 390, 844, '/#/profile');
    await expect(cards(page)).toHaveCount(9, { timeout: 20_000 });
    await page.waitForTimeout(400);
    await shot(page, `senarai-390-${theme}`, true);
    console.log('KIRA', OUT, theme, JSON.stringify(await cards(page).evaluateAll(all => all.map(c => ({
      kata: (c as HTMLElement).innerText.split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length,
      butang: c.querySelectorAll('button').length,
      bingkai: 1 + [...c.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none' && !/, 0\)$|transparent/.test(s.borderTopColor); }).length,
      tinggi: Math.round(c.getBoundingClientRect().height),
    })))));
  });
  for (const id of ['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'w1', 'w2']) {
    test(`butiran ${id} ${theme}`, async ({ page }) => {
      if (OUT.includes('lama') && id !== 'o2') return;
      if (theme === 'light' && !['o2', 'o1', 'o7'].includes(id)) return;
      await open(page, theme, 390, 844, '/#/profile', true, [id]);
      await cards(page).getByRole('button', { name: 'Lihat butiran', exact: true }).click();
      await page.waitForTimeout(OUT.includes('lama') ? 3500 : 700);
      await shot(page, `butiran-${id}-${theme}`);
      const body = page.locator('.order-details-body');
      if (await body.count() && await body.evaluate(e => e.scrollHeight > e.clientHeight + 2)) {
        await body.evaluate(e => { e.scrollTop = e.scrollHeight; });
        await shot(page, `butiran-${id}-${theme}-bawah`);
      }
    });
  }
  test(`borang ${theme}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return /webgl/.test(kind) ? null : (real as any).call(this, kind, ...rest);
      } as never;
    });
    await open(page, theme, 390, 1700, '/#/order');
    await page.locator('[data-tour="step1-event-type"] button').first().click();
    await page.locator('[data-tour="step1-meal-tengahari"]').click();
    await page.waitForTimeout(400);
    await shotForm(page, `langkah1-${theme}`);
    await page.locator('[data-tour="step1-next"]').click();
    await expect(page.locator('[data-tour="step2-next"]')).toBeVisible();
    await page.waitForTimeout(1200);
    await page.locator('[data-tour="step2-dish-list"] button').first().click({ timeout: 5_000 }).catch(error => console.log('KIRA klik', String(error).slice(0, 200)));
    await shotForm(page, `langkah2-${theme}`);
    await page.locator('[data-tour="step2-next"]').click();
    await page.locator('#contact-name').fill('Aina Contoh');
    const fold = page.locator('details:has(#order-attn)');
    if (!await fold.evaluate((d: HTMLDetailsElement) => d.open)) await fold.locator('summary').click();
    await page.waitForTimeout(600);
    await shotForm(page, `langkah3-${theme}`);
    await page.locator('#contact-phone').fill('0100000000');
    await page.locator('#contact-email').fill('aina@example.com');
    await page.locator('#order-attn').fill('Puan Rosnah Contoh');
    await page.locator('#event-date').fill('2027-01-14');
    await page.locator('#event-time').fill('12:30');
    await page.getByRole('radio', { name: /Ambil sendiri/ }).click();
    await page.locator('#order-company-select').click();
    await page.getByRole('option').first().click();
    await page.locator('[data-tour="step3-next"]').click();
    await expect(page.locator('[data-tour="step4-submit"]')).toBeVisible();
    await page.waitForTimeout(500);
    await shotForm(page, `langkah4-${theme}`);
  });
}
test('teruk kecil', async ({ page }) => {
  if (OUT.includes('lama')) return;
  await open(page, 'light', 320, 640, '/#/profile', true, ['w1']);
  await shot(page, 'teruk-320-kad', true);
  await cards(page).getByRole('button', { name: 'Lihat butiran', exact: true }).click();
  await page.getByRole('heading', { name: 'Pemesan' }).click();
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 320, height: 2400 });
  await page.waitForTimeout(400);
  await shot(page, 'teruk-320-butiran');
});
test('kecil', async ({ page }) => {
  await open(page, 'dark', 320, 640, '/#/profile');
  await expect(cards(page)).toHaveCount(9, { timeout: 20_000 });
  await shot(page, 'senarai-320-dark', true);
  if (OUT.includes('lama')) return;
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
  await page.waitForTimeout(300);
  await shot(page, 'senarai-320-dark-besar', true);
  await cards(page).first().getByRole('button', { name: 'Lihat butiran', exact: true }).click();
  await page.waitForTimeout(500);
  await shot(page, 'butiran-320-dark-besar');
});
test('tablet', async ({ page }) => {
  await open(page, 'light', 820, 1180, '/#/profile', false);
  await expect(cards(page)).toHaveCount(9, { timeout: 20_000 });
  await shot(page, 'senarai-820-light', true);
  if (OUT.includes('lama')) return;
  await cards(page).nth(2).getByRole('button', { name: 'Lihat butiran', exact: true }).click();
  await page.waitForTimeout(500);
  await shot(page, 'butiran-820-light');
});
test('tindakan', async ({ page }) => {
  await open(page, 'dark', 390, 844, '/#/profile');
  await cards(page).nth(1).getByRole('button', { name: /^Tindakan tempahan/ }).click();
  await page.waitForTimeout(500);
  await shot(page, 'tindakan-dark');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Gabung Invois' }).click();
  await page.getByRole('checkbox').first().check();
  await page.waitForTimeout(300);
  await shot(page, 'pilih-dark', true);
});

const adminOrders = [
  { ...worst, id: 'aw', status: 'pending', prices: {}, totalAmount: 0, invoiceNo: undefined },
  { ...worst, id: 'ax', status: 'billed', officialInvoiceNo: 'RW000099', invoiceNo: 'RW000099', to: 'Klien Panjang', billedAt: '2026-12-20T04:00:00Z' },
  { ...base, id: 'a1', userId: 'x', status: 'pending', date: '2027-01-14', time: '12:30', quantity: 40, meals: ['lunch'], menu: 'Tengahari: Asam Pedas Ikan Pari, Ayam Masak Merah, Sayur Campur | Minuman: Teh O Ais', notes: 'Dua orang vegetarian', to: 'Klien Satu Contoh', createdAt: '2026-12-24T03:00:00Z' },
  { ...base, id: 'a2', userId: 'x', status: 'billed', invoiceNo: 'RW000000', officialInvoiceNo: 'RW000000', billedAt: '2026-12-20T04:00:00Z', date: '2027-01-20', time: '08:00', quantity: 60, meals: ['breakfast'], menu: 'Sarapan: Nasi Lemak Ayam Goreng | Minuman: Teh Tarik', prices: { breakfast: 12 }, deliveryCharge: 50, totalAmount: 770, to: 'Klien Dua Contoh', createdAt: '2026-12-10T03:00:00Z' },
  { ...base, id: 'a3', userId: 'x', status: 'billed', invoiceNo: 'RW000001', officialInvoiceNo: 'RW000001', billedAt: '2026-12-20T04:00:00Z', deliveryStage: 'on_the_way', paymentStatus: 'paid', paidAt: '2026-12-24T04:00:00Z', date: '2026-12-25', time: '09:00', quantity: 30, meals: ['breakfast'], menu: 'Sarapan: Mee Goreng', prices: { breakfast: 10 }, totalAmount: 300, to: 'Klien Tiga Contoh' },
  { ...base, id: 'a4', userId: 'x', status: 'cancel_requested', date: '2027-02-02', time: '13:00', quantity: 120, meals: ['lunch'], menu: 'Tengahari: Nasi Minyak, Rendang Daging', to: 'Klien Empat Contoh' },
];
for (const [theme, width, height] of [['dark', 390, 844], ['light', 390, 844], ['light', 1280, 900]] as const) {
  for (const [id, client] of [['a1', 'Klien Satu Contoh'], ['a2', 'Klien Dua Contoh'], ['a3', 'Klien Tiga Contoh'], ['a4', 'Klien Empat Contoh'], ['aw', worst.to], ['ax', 'Klien Panjang']]) {
    test(`admin ${id} ${theme} ${width}`, async ({ page }) => {
      if (OUT.includes('lama') && !['a1', 'a2'].includes(id)) return;
      await page.setViewportSize({ width, height });
      await page.clock.setFixedTime(new Date('2026-12-25T01:00:00Z'));
      await setupCommonRoutes(page, { adminVerified: true });
      await seedAppStorage(page, { language: 'bm', theme, isAdmin: true });
      await page.route('**/api/admin/orders', route => route.fulfill({ json: { success: true, orders: adminOrders } }));
      await page.goto('/#/admin');
      await page.getByRole('button', { name: 'Muat semula tempahan', exact: true }).click({ timeout: 20_000 });
      await page.getByRole('navigation', { name: 'Navigasi admin' }).getByRole('button', { name: 'Tempahan', exact: true }).click();
      const row = page.getByRole('main').getByText(client, { exact: true }).filter({ visible: true }).first();
      await row.waitFor({ timeout: 30_000 });
      const named = page.getByRole('button', { name: `Lihat butiran ${client}` }).filter({ visible: true });
      if (await named.count()) { await named.first().focus(); await page.keyboard.press('Enter'); } else await row.click();
      const box = page.locator('#order-detail-dialog-container');
      await box.waitFor();
      await page.waitForTimeout(700);
      console.log('KIRA admin', OUT, id, theme, width, JSON.stringify(await box.evaluate(c => ({
        kata: (c as HTMLElement).innerText.split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length,
        butang: [...c.querySelectorAll('button')].filter(b => b.checkVisibility()).length,
        bingkai: [...c.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); return e.checkVisibility() && parseFloat(s.borderLeftWidth) > 0 && s.borderLeftStyle !== 'none' && !/, 0\)$|transparent/.test(s.borderLeftColor); }).length,
        panjang: c.querySelector('#order-detail-body')!.scrollHeight,
      }))));
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await shot(page, `admin-${id}-${theme}-${width}`);
      const body = page.locator('#order-detail-body');
      if (await body.evaluate(e => e.scrollHeight > e.clientHeight + 2)) {
        await body.evaluate(e => { e.scrollTop = e.scrollHeight; });
        await shot(page, `admin-${id}-${theme}-${width}-bawah`);
      }
      if (OUT.includes('lama')) return;
      if (id === 'a2') { await page.getByRole('heading', { name: 'Harga' }).click(); await page.getByRole('heading', { name: 'Pemesan' }).click(); await page.waitForTimeout(200); await shot(page, `admin-${id}-${theme}-${width}-dibuka`); }
      if (!['a4', 'aw', 'ax'].includes(id)) { await box.getByRole('button', { name: 'Tindakan lain' }).click(); await page.waitForTimeout(200); await shot(page, `admin-${id}-${theme}-${width}-lain`); }
      if (id === 'a1') { await box.getByRole('button', { name: 'Tolak', exact: true }).click(); await page.waitForTimeout(200); await shot(page, `admin-${id}-${theme}-${width}-tolak`); }
    });
  }
}
for (const theme of ['dark', 'light'] as const) test(`bersih ${theme}`, async ({ page }) => {
  await open(page, theme, 390, 1720, '/#/profile', true, ['o1', 'o2', 'o3', 'o4', 'o5', 'o6']);
  await page.waitForTimeout(500);
  await shot(page, `bersih-${theme}`);
});
