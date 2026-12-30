/**
 * Tracks whose Firestore data may be cached on this device. The SDK can only clear its cache before
 * the first use, so a sign-out is noted here and the next page load or app start does the clearing.
 */
const OWNER_KEY = 'wawasan_cache_owner';
const DUE_KEY = 'wawasan_cache_wipe';

export function noteCacheOwner(uid: string | null): void {
  try {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner && owner !== uid) localStorage.setItem(DUE_KEY, '1');
    if (uid) localStorage.setItem(OWNER_KEY, uid);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    // Storage is unavailable (private mode); there is then no lasting cache to track.
  }
}

export function isCacheWipeDue(): boolean {
  try {
    return localStorage.getItem(DUE_KEY) === '1';
  } catch {
    return false;
  }
}

export function cacheWiped(): void {
  try {
    localStorage.removeItem(DUE_KEY);
  } catch {
    // Nothing to forget.
  }
}
