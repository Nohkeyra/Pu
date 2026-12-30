import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheWiped, isCacheWipeDue, noteCacheOwner } from './signedOutCache';

describe('cached data after sign-out', () => {
  beforeEach(() => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the cache for a guest and a returning account', () => {
    noteCacheOwner(null);
    noteCacheOwner('a');
    noteCacheOwner('a');
    expect(isCacheWipeDue()).toBe(false);
  });

  it('marks the cache after a sign-out, until it has been cleared', () => {
    noteCacheOwner('a');
    noteCacheOwner(null);
    expect(isCacheWipeDue()).toBe(true);
    cacheWiped();
    expect(isCacheWipeDue()).toBe(false);
  });

  it('marks the cache when another account signs in', () => {
    noteCacheOwner('a');
    noteCacheOwner('b');
    expect(isCacheWipeDue()).toBe(true);
  });
});
