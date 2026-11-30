import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addPendingOrder,
  clearPendingOrders,
  getOrderSubmissionHeaders,
  getPendingOrdersCount,
  MAX_PENDING_ORDERS,
  rehydrateQueueFromNative,
  removePendingOrder,
} from './pendingOrdersQueue';

const fixture = vi.hoisted(() => ({
  auth: {
    currentUser: null as null | {
      uid: string;
      emailVerified: boolean;
      reload: () => Promise<void>;
      getIdToken: () => Promise<string>;
    },
    authStateReady: vi.fn().mockResolvedValue(undefined),
  },
  storage: { value: undefined as string | undefined, legacy: [] as Array<string | null>, fail: false },
}));

vi.mock('@/firebaseConfig', () => ({ auth: fixture.auth }));
vi.mock('./pendingOrderStorage', () => ({
  updateProtectedQueue: async <T>(
    initialize: (legacy: Array<string | null>) => string,
    update: (current: string) => { next?: string; result: T },
  ) => {
    if (fixture.storage.fail) throw new Error('Storage unavailable');
    const initial = fixture.storage.value ?? initialize(fixture.storage.legacy);
    const { next, result } = update(initial);
    fixture.storage.value = next ?? initial;
    return result;
  },
}));

function signIn(uid = 'owner', emailVerified = true) {
  fixture.auth.currentUser = { uid, emailVerified, reload: async () => {}, getIdToken: async () => 'token' };
}

function owned(name: string, userId = 'owner') {
  return { name, userId };
}

beforeEach(async () => {
  signIn();
  fixture.storage.value = undefined;
  fixture.storage.legacy = [];
  fixture.storage.fail = false;
  await rehydrateQueueFromNative();
  fixture.storage.value = undefined;
});

describe('pendingOrdersQueue', () => {
  it('requires the signed-in and verified original owner when resending', async () => {
    fixture.auth.currentUser = null;
    await expect(getOrderSubmissionHeaders(owned('Saved'))).rejects.toThrow('Sign in');
    signIn('other');
    await expect(getOrderSubmissionHeaders(owned('Saved'))).rejects.toThrow('original account');
    signIn('owner', false);
    await expect(getOrderSubmissionHeaders(owned('Saved'))).rejects.toThrow('Verify your email');
    signIn();
    await expect(getOrderSubmissionHeaders({ userId: null })).rejects.toThrow('original account');
    await expect(getOrderSubmissionHeaders(owned('Saved'))).resolves.toEqual({
      'Content-Type': 'application/json', Authorization: 'Bearer token',
    });
  });

  it('deduplicates and restores legacy copies without assigning guest drafts to an account', async () => {
    const ownedRow = { idempotencyKey: 'legacy', orderPayload: owned('Browser'), queuedAt: 1 };
    fixture.storage.legacy = [
      JSON.stringify([ownedRow]),
      JSON.stringify([
        { ...ownedRow, orderPayload: owned('Old native copy') },
        { ...ownedRow, idempotencyKey: 'guest', orderPayload: { name: 'Anonymous' } },
        { idempotencyKey: 'malformed' },
      ]),
    ];
    await expect(rehydrateQueueFromNative()).resolves.toEqual([ownedRow]);
    expect(getPendingOrdersCount()).toBe(1);
    await removePendingOrder('legacy');
    await expect(rehydrateQueueFromNative()).resolves.toEqual([]);
  });

  it('isolates two accounts even if they have the same key and clears only the requested owner', async () => {
    await addPendingOrder(owned('Original booking'), 'shared-key');
    signIn('other');
    await expect(rehydrateQueueFromNative()).resolves.toEqual([]);
    await removePendingOrder('shared-key');
    await addPendingOrder(owned('Other booking', 'other'), 'shared-key');
    await clearPendingOrders('other');
    fixture.auth.currentUser = null;
    await expect(rehydrateQueueFromNative()).resolves.toEqual([]);
    signIn();
    expect((await rehydrateQueueFromNative()).map(item => item.orderPayload)).toEqual([owned('Original booking')]);
  });

  it('serializes alternating writes and removals', async () => {
    const outcomes = await Promise.all([
      addPendingOrder(owned('First'), 'first'),
      removePendingOrder('first'),
      addPendingOrder(owned('Second'), 'second'),
      addPendingOrder(owned('Duplicate'), 'second'),
    ]);
    expect(outcomes).toEqual([true, undefined, true, true]);
    expect((await rehydrateQueueFromNative()).map(item => item.orderPayload)).toEqual([owned('Second')]);
  });

  it('only reports success for an owned, durable write', async () => {
    await expect(addPendingOrder(owned('Blank'), '')).resolves.toBe(false);
    await expect(addPendingOrder(owned('Other', 'other'), 'other')).resolves.toBe(false);
    fixture.storage.fail = true;
    await expect(addPendingOrder(owned('Not saved'), 'unsaved')).resolves.toBe(false);
    expect(getPendingOrdersCount()).toBe(0);
    fixture.storage.fail = false;
    await expect(addPendingOrder(owned('Saved'), 'saved')).resolves.toBe(true);
  });

  it('enforces the queue limit without evicting previously saved requests', async () => {
    for (let i = 0; i <= MAX_PENDING_ORDERS; i++) {
      await expect(addPendingOrder(owned(`Order ${i}`), `key-${i}`)).resolves.toBe(i < MAX_PENDING_ORDERS);
    }
    expect(getPendingOrdersCount()).toBe(MAX_PENDING_ORDERS);
    expect((await rehydrateQueueFromNative())[0].idempotencyKey).toBe('key-0');
  });
});
