import { safeJsonStringify } from '@/lib/utils';
import { auth } from '@/firebaseConfig';
import { updateProtectedQueue } from './pendingOrderStorage';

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

export interface PendingOrder {
  idempotencyKey: string;
  orderPayload: Record<string, unknown>;
  queuedAt: number;
}

export const MAX_PENDING_ORDERS = 20;
let pendingOperation: Promise<unknown> = Promise.resolve();
let counts = new Map<string, number>();

function queueEntryKey(item: PendingOrder): string {
  return JSON.stringify([item.orderPayload.userId, item.idempotencyKey]);
}

function isPendingOrder(item: unknown): item is PendingOrder {
  if (!item || typeof item !== 'object') return false;
  const row = item as Partial<PendingOrder>;
  return typeof row.idempotencyKey === 'string' && row.idempotencyKey.length > 0
    && Boolean(row.orderPayload) && typeof row.orderPayload === 'object'
    && !Array.isArray(row.orderPayload);
}

function parseLegacyRows(raw: string | null): PendingOrder[] {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isPendingOrder) : [];
  } catch {
    return [];
  }
}

function initializeQueue(legacy: Array<string | null>): string {
  const rows = new Map<string, PendingOrder>();
  // Let the browser's legacy localStorage win when its native mirror is older.
  for (const source of [...legacy].reverse()) {
    for (const item of parseLegacyRows(source)) rows.set(queueEntryKey(item), item);
  }
  return safeJsonStringify([...rows.values()]);
}

function updateQueue(update: (queue: PendingOrder[]) => PendingOrder[]): Promise<PendingOrder[]> {
  const operation = pendingOperation.then(async () => {
    const rows = await updateProtectedQueue(initializeQueue, raw => {
      const current = JSON.parse(raw) as PendingOrder[];
      const result = update(current);
      return { result, next: result === current ? undefined : safeJsonStringify(result) };
    });
    const nextCounts = new Map<string, number>();
    for (const row of rows) {
      const uid = row.orderPayload.userId;
      if (typeof uid === 'string' && uid) nextCounts.set(uid, (nextCounts.get(uid) ?? 0) + 1);
    }
    counts = nextCounts;
    return rows;
  });
  pendingOperation = operation.catch(() => undefined);
  return operation;
}

export async function rehydrateQueueFromNative(): Promise<PendingOrder[]> {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  const rows = await updateQueue(queue => queue);
  return uid && auth.currentUser?.uid === uid ? rows.filter(row => row.orderPayload.userId === uid) : [];
}

export function getPendingOrdersCount(): number {
  const uid = auth.currentUser?.uid;
  return uid ? counts.get(uid) ?? 0 : 0;
}

/** Resolves to true once the booking is durably protected on this device. */
export async function addPendingOrder(orderPayload: Record<string, unknown>, idempotencyKey: string): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid || orderPayload.userId !== uid || !idempotencyKey) return false;
  const ownsEntry = (row: PendingOrder) => row.orderPayload.userId === uid && row.idempotencyKey === idempotencyKey;
  try {
    const rows = await updateQueue(queue => {
      if (auth.currentUser?.uid !== uid || queue.some(ownsEntry) ||
          queue.filter(row => row.orderPayload.userId === uid).length >= MAX_PENDING_ORDERS) return queue;
      return [...queue, { idempotencyKey, orderPayload, queuedAt: Date.now() }];
    });
    return auth.currentUser?.uid === uid && rows.some(ownsEntry);
  } catch {
    return false;
  }
}

export async function removePendingOrder(idempotencyKey: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  await updateQueue(queue => {
    if (auth.currentUser?.uid !== uid) return queue;
    const remaining = queue.filter(item => item.orderPayload.userId !== uid || item.idempotencyKey !== idempotencyKey);
    return remaining.length === queue.length ? queue : remaining;
  });
}

export async function clearPendingOrders(uid: string): Promise<void> {
  if (!uid) return;
  await updateQueue(queue => {
    const remaining = queue.filter(item => item.orderPayload.userId !== uid);
    return remaining.length === queue.length ? queue : remaining;
  });
}
