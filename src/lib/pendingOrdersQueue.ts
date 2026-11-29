import { Preferences } from '@capacitor/preferences';
import { safeJsonStringify } from '@/lib/utils';
import { auth } from '@/firebaseConfig';

/** Offline sends require an email-verified session; require the original owner. */
export async function getOrderSubmissionHeaders(payload: Record<string, unknown>): Promise<Record<string, string>> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to send your saved order.');
  const owner = payload.userId;
  if (user.uid !== owner) {
    throw new Error('Sign in to the original account to send this order.');
  }
  await user.reload();
  if (!user.emailVerified) throw new Error('Verify your email address before sending this order.');
  const token = await user.getIdToken(true);
  if (auth.currentUser?.uid !== owner) throw new Error('Sign in to the original account to send this order.');
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

const PENDING_ORDERS_STORAGE_KEY = 'wawasan_pending_orders';

export interface PendingOrder {
  /** Same idempotencyKey embedded in orderPayload; duplicated here for quick lookups without re-parsing. */
  idempotencyKey: string;
  /** The exact object OrderForm was about to JSON.stringify and POST to /api/orders. */
  orderPayload: Record<string, unknown>;
  /** When this entry was queued, for display/staleness only — not used to auto-expire. */
  queuedAt: number;
}

let nativeWrites: Promise<void> = Promise.resolve();
let clearGeneration = 0;
const removedKeys = new Set<string>();

function queueEntryKey(item: PendingOrder): string {
  return JSON.stringify([item.orderPayload.userId, item.idempotencyKey]);
}

function persistNative(operation: () => Promise<unknown>): void {
  // A slow older native write must never overwrite a newer discard/clear.
  nativeWrites = nativeWrites.then(operation).then(() => undefined).catch(() => {});
}

function isPendingOrder(item: unknown): item is PendingOrder {
  if (!item || typeof item !== 'object') return false;
  const row = item as Partial<PendingOrder>;
  return typeof row.idempotencyKey === 'string' && row.idempotencyKey.length > 0
    && Boolean(row.orderPayload) && typeof row.orderPayload === 'object'
    && !Array.isArray(row.orderPayload);
}

function parseQueue(raw: string | null): PendingOrder[] {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isPendingOrder) : [];
  } catch {
    return [];
  }
}

function readQueue(): PendingOrder[] {
  try {
    return parseQueue(localStorage.getItem(PENDING_ORDERS_STORAGE_KEY));
  } catch {
    return [];
  }
}

function updateNativeQueue(update: (queue: PendingOrder[]) => PendingOrder[]): void {
  persistNative(async () => {
    const { value } = await Preferences.get({ key: PENDING_ORDERS_STORAGE_KEY });
    const queue = update(parseQueue(value));
    if (queue.length) {
      await Preferences.set({ key: PENDING_ORDERS_STORAGE_KEY, value: safeJsonStringify(queue) });
    } else {
      await Preferences.remove({ key: PENDING_ORDERS_STORAGE_KEY });
    }
  });
}

export const MAX_PENDING_ORDERS = 20;

function writeQueue(queue: PendingOrder[]): boolean {
  try {
    const jsonStr = safeJsonStringify(queue);
    localStorage.setItem(PENDING_ORDERS_STORAGE_KEY, jsonStr);
    return true;
  } catch {
    return false;
  }
}

/** Rehydrates queue from native Capacitor Preferences into localStorage if needed. */
export async function rehydrateQueueFromNative(): Promise<PendingOrder[]> {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const startedBeforeClear = clearGeneration;
  try {
    await nativeWrites;
    const { value } = await Preferences.get({ key: PENDING_ORDERS_STORAGE_KEY });
    // A snapshot requested before Clear belongs to the previous local queue.
    if (startedBeforeClear !== clearGeneration || auth.currentUser?.uid !== uid) return [];
    const currentLocal = readQueue();
    const existingKeys = new Set(currentLocal.map(queueEntryKey));
    const missing = parseQueue(value).filter(item => {
      const key = queueEntryKey(item);
      if (item.orderPayload.userId !== uid || existingKeys.has(key) || removedKeys.has(key)) return false;
      existingKeys.add(key);
      return true;
    });
    if (missing.length) writeQueue([...currentLocal, ...missing]);
  } catch {
    /* ignore */
  }
  return auth.currentUser?.uid === uid ? getPendingOrders() : [];
}

export function getPendingOrders(): PendingOrder[] {
  const uid = auth.currentUser?.uid;
  return uid ? readQueue().filter(item => item.orderPayload.userId === uid) : [];
}

export function getPendingOrdersCount(): number {
  return getPendingOrders().length;
}

/** Returns whether the order is available in the local queue for retry. */
export function addPendingOrder(orderPayload: Record<string, unknown>, idempotencyKey: string): boolean {
  const uid = auth.currentUser?.uid;
  if (!uid || orderPayload.userId !== uid || !idempotencyKey) return false;
  const queue = readQueue();
  const owned = queue.filter(item => item.orderPayload.userId === uid);
  if (owned.some((item) => item.idempotencyKey === idempotencyKey)) return true;
  // A full queue rejects the new save; it never silently evicts a customer's request.
  if (owned.length >= MAX_PENDING_ORDERS) return false;
  const item = { idempotencyKey, orderPayload, queuedAt: Date.now() };
  queue.push(item);
  const saved = writeQueue(queue);
  if (saved) {
    const key = queueEntryKey(item);
    removedKeys.delete(key);
    updateNativeQueue(queue => [...queue.filter(row => queueEntryKey(row) !== key), item]);
  }
  return saved;
}

export function removePendingOrder(idempotencyKey: string): void {
  const item = getPendingOrders().find(row => row.idempotencyKey === idempotencyKey);
  if (!item) return;
  const key = queueEntryKey(item);
  removedKeys.add(key);
  const keep = (row: PendingOrder) => queueEntryKey(row) !== key;
  writeQueue(readQueue().filter(keep));
  updateNativeQueue(queue => queue.filter(keep));
}

export function clearPendingOrders(uid: string): void {
  if (!uid) return;
  clearGeneration++;
  const belongsToAnotherAccount = (item: PendingOrder) => item.orderPayload.userId !== uid;
  try {
    const remaining = readQueue().filter(belongsToAnotherAccount);
    if (remaining.length) localStorage.setItem(PENDING_ORDERS_STORAGE_KEY, safeJsonStringify(remaining));
    else localStorage.removeItem(PENDING_ORDERS_STORAGE_KEY);
  } catch {
    // Native cleanup can still run when browser storage is unavailable.
  }
  updateNativeQueue(queue => queue.filter(belongsToAnotherAccount));
}

// Offline catering requests must be reviewed individually by the customer.
// Sending is intentionally only available through PendingOrdersDialog's button.
