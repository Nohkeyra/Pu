import { getAppEnvironment, getPlatformHeaders } from './platform';

export { getAppEnvironment, getPlatformHeaders };

const DEFAULT_API_ORIGIN = 'https://restoran-wawasan-bio.onrender.com';
const FIREBASE_HOSTING_ORIGINS = new Set([
  'https://restoran-wawasan.web.app',
  'https://restoran-wawasan.firebaseapp.com',
]);

function getConfiguredApiOrigin(configured?: string): string {
  const url = new URL(configured?.trim() || DEFAULT_API_ORIGIN);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('The API URL must be an HTTPS origin.');
  }
  return url.origin;
}

export const getApiUrl = (path: string) => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (cleanPath.startsWith('//') || cleanPath.includes('\\')) throw new Error('Expected a relative API path.');
  const webApiUrl = import.meta.env.VITE_API_URL;
  if (getAppEnvironment() === 'android_apk') {
    const androidApiUrl = import.meta.env.VITE_API_URL_ANDROID?.trim() || webApiUrl;
    return `${getConfiguredApiOrigin(androidApiUrl)}${cleanPath}`;
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
  if (origin && origin !== 'null' && !FIREBASE_HOSTING_ORIGINS.has(origin)) return cleanPath;
  return `${getConfiguredApiOrigin(webApiUrl)}${cleanPath}`;
};

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const fetchCache: Record<string, CacheEntry<any>> = {};

/**
 * Perform a cached JSON fetch to optimize repeated, idempotent network calls.
 * Caches successfully resolved results for the given TTL.
 */
export async function fetchWithCache<T = any>(
  url: string,
  options?: RequestInit & { timeoutMs?: number },
  ttlMs: number = 30000 // default 30-seconds cache TTL
): Promise<T> {
  const timeoutMs = options?.timeoutMs || 15000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const fetchOptions = {
    ...options,
    signal: options?.signal || controller.signal,
  };

  // Only cache GET requests or requests without a method (which default to GET)
  const method = options?.method?.toUpperCase() || 'GET';
  if (method !== 'GET') {
    try {
      const response = await fetch(url, fetchOptions);
      clearTimeout(timeoutId);
      if (!response.ok) {
        throw new Error(`HTTP error! Status: ${response.status}`);
      }
      return response.json() as Promise<T>;
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  }

  const serializableOptions = { ...options };
  delete serializableOptions.signal;
  delete serializableOptions.timeoutMs;
  const cacheKey = `${url}_${JSON.stringify(serializableOptions)}`;
  const now = Date.now();
  const cached = fetchCache[cacheKey];

  if (cached && now - cached.timestamp < ttlMs) {
    clearTimeout(timeoutId);
    return cached.data as T;
  }

  try {
    const response = await fetch(url, fetchOptions);
    clearTimeout(timeoutId);
    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }
    const data = await response.json();
    
    fetchCache[cacheKey] = {
      data,
      timestamp: now,
    };

    sweepFetchCache();

    return data as T;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

const MAX_CACHE_ENTRIES = 50;
const DEFAULT_CACHE_SWEEP_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Sweeps the cache of entries older than TTL (default 5 minutes)
 * and trims the cache to a max capacity of 50 entries (LRU-ish based on timestamp).
 */
export function sweepFetchCache(maxAgeMs: number = DEFAULT_CACHE_SWEEP_TTL_MS) {
  const now = Date.now();
  for (const key in fetchCache) {
    if (now - fetchCache[key].timestamp > maxAgeMs) {
      delete fetchCache[key];
    }
  }
  const keys = Object.keys(fetchCache);
  if (keys.length > MAX_CACHE_ENTRIES) {
    keys.sort((a, b) => fetchCache[a].timestamp - fetchCache[b].timestamp);
    const toDelete = keys.slice(0, keys.length - MAX_CACHE_ENTRIES);
    for (const k of toDelete) {
      delete fetchCache[k];
    }
  }
}

/**
 * Manually invalidate specific cache entries or clear all cache
 */
export function invalidateFetchCache(urlPattern?: string) {
  if (!urlPattern) {
    for (const key in fetchCache) {
      delete fetchCache[key];
    }
    return;
  }
  for (const key in fetchCache) {
    if (key.includes(urlPattern)) {
      delete fetchCache[key];
    }
  }
}


