/** The part of System health that only this phone can answer. Same shape as the server's checks. */
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { PushNotifications } from '@capacitor/push-notifications';
import { getApiUrl } from '@/lib/api';
import { riderBatteryExempt } from '@/services/riderTrackingService';
import { compareVersions, CURRENT_APP_VERSION } from '@/services/updateService';

export interface HealthRow {
  id: string;
  ok: boolean;
  name: { en: string; bm: string };
  help?: { en: string; bm: string };
}

const row = (id: string, en: string, bm: string, ok: boolean, help: HealthRow['help']): HealthRow =>
  ({ id, ok, name: { en, bm }, ...(ok ? {} : { help }) });

async function answers<T>(work: () => Promise<T>, otherwise: T): Promise<T> {
  try { return await work(); } catch { return otherwise; }
}

async function server(): Promise<HealthRow> {
  const ok = await answers(async () =>
    (await fetch(getApiUrl('/readyz'), { cache: 'no-store', signal: AbortSignal.timeout(10_000) })).ok, false);
  return row('server', 'Connection to the server', 'Sambungan ke server', ok,
    { en: 'No internet, or the server is waking up. Try again in a minute.', bm: 'Tiada internet, atau server baru bangun. Cuba lagi seminit.' });
}

async function version(native: boolean): Promise<HealthRow> {
  const latest = await answers(async () => {
    const response = await fetch(getApiUrl('/api/app-version'), { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    return String((await response.json()).latestVersion || '');
  }, '');
  const ok = latest !== '' && compareVersions(latest, CURRENT_APP_VERSION) <= 0;
  const fix = !latest
    ? { en: 'Could not ask for the newest version.', bm: 'Tak dapat semak versi terbaru.' }
    : native
      ? { en: `Version ${latest} is out. Press Check for updates below.`, bm: `Versi ${latest} dah keluar. Tekan Semak kemas kini di bawah.` }
      : { en: `Version ${latest} is out. Reload this page.`, bm: `Versi ${latest} dah keluar. Muat semula halaman ini.` };
  return row('version', 'Newest version', 'Versi terbaru', ok, fix);
}

export async function runPhoneChecks(notificationsOn: boolean): Promise<HealthRow[]> {
  const native = Capacitor.isNativePlatform();
  const checks = [server(), version(native)];
  if (native) {
    checks.push((async () => {
      const granted = await answers(async () => (await PushNotifications.checkPermissions()).receive === 'granted', false);
      const ok = granted && notificationsOn && Boolean(localStorage.getItem('wawasan_fcm_token'));
      return row('notify', 'Notifications on this phone', 'Notifikasi pada telefon ini', ok,
        { en: 'Turn on "Notifications on this device" above, then allow it.', bm: 'Hidupkan "Notifikasi pada peranti ini" di atas, kemudian benarkan.' });
    })());
    checks.push((async () => {
      const ok = await answers(async () => (await Geolocation.checkPermissions()).location === 'granted', false);
      return row('location', 'Location for the rider', 'Lokasi untuk rider', ok,
        { en: 'Phone settings > Apps > this app > Permissions > Location > Allow.', bm: 'Tetapan telefon > Apps > app ini > Kebenaran > Lokasi > Benarkan.' });
    })());
  }
  if (Capacitor.getPlatform() === 'android') {
    checks.push((async () => {
      const ok = await answers(riderBatteryExempt, false);
      return row('battery', 'Battery saving', 'Penjimat bateri', ok,
        { en: 'Phone settings > Apps > this app > Battery > Unrestricted, so the rider’s location keeps going.', bm: 'Tetapan telefon > Apps > app ini > Bateri > Tanpa sekatan, supaya lokasi rider tak putus.' });
    })());
  }
  return Promise.all(checks);
}
