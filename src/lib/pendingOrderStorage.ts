import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

const LEGACY_KEY = 'wawasan_pending_orders';
const DB_NAME = 'WawasanOfflineBookings';
const STORE = 'protected';
const RECORD = 'queue';
const nativeStorage = registerPlugin<{
  read(): Promise<{ value: string | null }>;
  write(options: { value: string }): Promise<void>;
}>('OfflineBookingStorage');

interface EncryptedQueue {
  revision: string;
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    let blocked = false;
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Offline booking storage is busy.'));
    };
  });
}

async function readBrowserQueue(): Promise<EncryptedQueue | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(RECORD);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function replaceBrowserQueue(expected: string | undefined, next?: EncryptedQueue): Promise<boolean> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      const store = transaction.objectStore(STORE);
      const read = store.get(RECORD);
      let replaced = false;
      read.onsuccess = () => {
        if (read.result?.revision !== expected) return;
        if (next) store.put(next, RECORD);
        else store.delete(RECORD);
        replaced = true;
      };
      transaction.oncomplete = () => resolve(replaced);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function decrypt(snapshot: EncryptedQueue): Promise<string> {
  const data = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: snapshot.iv },
    snapshot.key,
    snapshot.ciphertext,
  );
  return new TextDecoder().decode(data);
}

async function encrypt(value: string, existingKey?: CryptoKey): Promise<EncryptedQueue> {
  const key = existingKey ?? await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value));
  return { revision: crypto.randomUUID(), key, iv, ciphertext };
}

async function readLegacyQueues(): Promise<Array<string | null>> {
  return [localStorage.getItem(LEGACY_KEY), (await Preferences.get({ key: LEGACY_KEY })).value];
}

async function clearLegacyQueues(): Promise<void> {
  // A durable protected snapshot is already present. Later opens can retry cleanup.
  const cleanup = await Promise.allSettled([
    Promise.resolve().then(() => localStorage.removeItem(LEGACY_KEY)),
    Preferences.remove({ key: LEGACY_KEY }),
  ]);
  if (cleanup.some(result => result.status === 'rejected')) {
    console.warn('Could not remove all legacy offline booking storage.');
  }
}

type Update<T> = (current: string) => { next?: string; result: T };

/** Updates are serialized by the queue and checked against concurrent browser tabs here. */
export async function updateProtectedQueue<T>(
  initialize: (legacy: Array<string | null>) => string,
  update: Update<T>,
): Promise<T> {
  if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('OfflineBookingStorage')) {
    const { value } = await nativeStorage.read();
    const browser = value === null && typeof indexedDB !== 'undefined' ? await readBrowserQueue() : undefined;
    const initial = value ?? (browser ? await decrypt(browser) : initialize(await readLegacyQueues()));
    const { next, result } = update(initial);
    if (next !== undefined || value === null) await nativeStorage.write({ value: next ?? initial });
    if (browser) await replaceBrowserQueue(browser.revision).catch(() => undefined);
    await clearLegacyQueues();
    return result;
  }

  // Web and older APKs use an origin-bound, non-extractable browser key.
  // A revision check protects mutations when several tabs share the same queue.
  for (let attempt = 0; attempt < 5; attempt++) {
    const stored = await readBrowserQueue();
    const initial = stored ? await decrypt(stored) : initialize(await readLegacyQueues());
    const { next, result } = update(initial);
    if (next !== undefined || !stored) {
      const encrypted = await encrypt(next ?? initial, stored?.key);
      if (!await replaceBrowserQueue(stored?.revision, encrypted)) continue;
    }
    await clearLegacyQueues();
    return result;
  }
  throw new Error('Offline bookings changed in another session. Please retry.');
}
