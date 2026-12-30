import { Router, type Request, type RequestHandler, type Response } from 'express';
import { createLocalRateLimiter, rateLimitKeyGenerator } from '../distributedRateLimit.js';

const router = Router();

interface CachedEntry<T> {
  data: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CLIENT_PACER_ENTRIES = 4096;
const CLIENT_REQUEST_INTERVAL_MS = 1_000;
const searchCache = new Map<string, CachedEntry<unknown>>();
const reverseCache = new Map<string, CachedEntry<unknown>>();
const perClientNextRequestAt = new Map<string, number>();

type UpstreamOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

const inFlightSearch = new Map<string, Promise<UpstreamOutcome<LocationSuggestion[]>>>();
const inFlightReverse = new Map<string, Promise<UpstreamOutcome<Record<string, any>>>>();

const locationLookupLimiter = createLocalRateLimiter({
  windowMs: 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many location lookups. Please try again later.' },
});

function applyRateLimiter(limiter: RequestHandler, req: Request, res: Response): Promise<boolean> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (allow: boolean) => {
      if (settled) return;
      settled = true;
      res.off('finish', onEnd);
      res.off('close', onEnd);
      resolve(allow);
    };
    const onEnd = () => finish(false);
    res.once('finish', onEnd);
    res.once('close', onEnd);

    limiter(req, res, (err?: unknown) => {
      if (err) {
        if (!settled) {
          settled = true;
          res.off('finish', onEnd);
          res.off('close', onEnd);
          reject(err);
        }
        return;
      }
      finish(!res.headersSent);
    });
  });
}

// Pace uncached Nominatim requests per client IP so one caller cannot exhaust a shared global slot.
function reserveClientGeocoderRequest(req: Request, res: Response): boolean {
  const now = Date.now();
  const clientKey = rateLimitKeyGenerator(req);

  if (perClientNextRequestAt.size >= MAX_CLIENT_PACER_ENTRIES && !perClientNextRequestAt.has(clientKey)) {
    for (const [k, nextAllowed] of perClientNextRequestAt) {
      if (nextAllowed <= now) perClientNextRequestAt.delete(k);
    }
    if (perClientNextRequestAt.size >= MAX_CLIENT_PACER_ENTRIES) {
      const oldestKey = perClientNextRequestAt.keys().next().value;
      if (oldestKey) perClientNextRequestAt.delete(oldestKey);
    }
  }

  const nextAllowedAt = perClientNextRequestAt.get(clientKey) ?? 0;
  if (now < nextAllowedAt) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((nextAllowedAt - now) / 1000))));
    res.status(429).json({ success: false, error: 'Location lookup is busy. Please try again.' });
    return false;
  }

  perClientNextRequestAt.set(clientKey, now + CLIENT_REQUEST_INTERVAL_MS);
  return true;
}

function getFromCache<T>(cache: Map<string, CachedEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function setInCache<T>(cache: Map<string, CachedEntry<T>>, key: string, data: T, ttlMs = CACHE_TTL_MS): void {
  // Prune older entries if cache grows past 200 items
  if (cache.size > 200) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

export interface LocationSuggestion {
  id: string;
  displayName: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
}

function formatNominatimItem(item: any): LocationSuggestion | null {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const displayName = typeof item.display_name === 'string' ? item.display_name.trim() : '';
  const parts = displayName.split(',').map((p: string) => p.trim()).filter(Boolean);
  const title = parts[0] || displayName;
  const subtitle = parts.slice(1).join(', ');

  return {
    id: String(item.place_id || `${lat},${lng}`),
    displayName,
    title,
    subtitle,
    lat,
    lng,
  };
}

/**
 * GET /api/locations/search?q=query
 * Free OpenStreetMap Nominatim geocoding proxy for Malaysian delivery venues.
 */
router.get('/locations/search', async (req: Request, res: Response) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  if (query.length < 2) {
    return res.status(400).json({
      success: false,
      error: 'Query parameter q must be at least 2 characters long.',
      suggestions: [],
    });
  }

  const normalizedKey = query.toLowerCase();
  const cached = getFromCache<LocationSuggestion[]>(searchCache as Map<string, CachedEntry<LocationSuggestion[]>>, normalizedKey);
  if (cached) {
    return res.json({ success: true, suggestions: cached, cached: true });
  }

  const existingFlight = inFlightSearch.get(normalizedKey);
  if (existingFlight) {
    const outcome = await existingFlight;
    if (!outcome.ok) {
      return res.status(outcome.status).json({ success: false, error: outcome.error, suggestions: [] });
    }
    return res.json({ success: true, suggestions: outcome.data, cached: false });
  }

  if (!reserveClientGeocoderRequest(req, res)) return;
  if (!(await applyRateLimiter(locationLookupLimiter, req, res))) return;

  const flight: Promise<UpstreamOutcome<LocationSuggestion[]>> = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=my&limit=6&q=${encodeURIComponent(query)}`;
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'RestoranWawasan/1.3 (wawasan.orders@gmail.com)',
          'Accept-Language': 'ms, en',
        },
      });

      if (!response.ok) {
        return { ok: false, status: 502, error: 'Geocoding service unavailable.' };
      }

      const rawList = await response.json();
      const suggestions: LocationSuggestion[] = Array.isArray(rawList)
        ? (rawList.map(formatNominatimItem).filter(Boolean) as LocationSuggestion[])
        : [];

      setInCache<LocationSuggestion[]>(searchCache as Map<string, CachedEntry<LocationSuggestion[]>>, normalizedKey, suggestions);
      return { ok: true, data: suggestions };
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: isAbort ? 504 : 500,
        error: isAbort ? 'Geocoding lookup timed out.' : 'Failed to search locations.',
      };
    } finally {
      clearTimeout(timeout);
      inFlightSearch.delete(normalizedKey);
    }
  })();

  inFlightSearch.set(normalizedKey, flight);
  const outcome = await flight;
  if (!outcome.ok) {
    return res.status(outcome.status).json({
      success: false,
      error: outcome.error,
      suggestions: [],
    });
  }
  return res.json({ success: true, suggestions: outcome.data, cached: false });
});

/**
 * GET /api/locations/reverse?lat=...&lon=...
 * Free reverse geocoding to resolve address details from dropped pin coordinates.
 */
router.get('/locations/reverse', async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon ?? req.query.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({
      success: false,
      error: 'Valid lat and lon coordinates are required.',
    });
  }

  const normalizedKey = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  const cached = getFromCache<any>(reverseCache, normalizedKey);
  if (cached) {
    return res.json({ success: true, ...cached, cached: true });
  }

  const existingFlight = inFlightReverse.get(normalizedKey);
  if (existingFlight) {
    const outcome = await existingFlight;
    if (!outcome.ok) {
      return res.status(outcome.status).json({ success: false, error: outcome.error });
    }
    return res.json({ success: true, ...outcome.data, cached: false });
  }

  if (!reserveClientGeocoderRequest(req, res)) return;
  if (!(await applyRateLimiter(locationLookupLimiter, req, res))) return;

  const flight: Promise<UpstreamOutcome<Record<string, any>>> = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`;
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'RestoranWawasan/1.3 (wawasan.orders@gmail.com)',
          'Accept-Language': 'ms, en',
        },
      });

      if (!response.ok) {
        return { ok: false, status: 502, error: 'Reverse geocoding service unavailable.' };
      }

      const data = (await response.json()) as Record<string, any>;
      const displayName = typeof data?.display_name === 'string' ? data.display_name.trim() : `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
      const parts = displayName.split(',').map((p: string) => p.trim()).filter(Boolean);
      const title = parts[0] || displayName;
      const result = {
        displayName,
        title,
        address: data.address || {},
        lat,
        lng: lon,
      };

      setInCache(reverseCache, normalizedKey, result);
      return { ok: true, data: result };
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: isAbort ? 504 : 500,
        error: isAbort ? 'Reverse geocoding timed out.' : 'Failed to reverse geocode coordinates.',
      };
    } finally {
      clearTimeout(timeout);
      inFlightReverse.delete(normalizedKey);
    }
  })();

  inFlightReverse.set(normalizedKey, flight);
  const outcome = await flight;
  if (!outcome.ok) {
    return res.status(outcome.status).json({
      success: false,
      error: outcome.error,
    });
  }
  return res.json({ success: true, ...outcome.data, cached: false });
});

/** One road in the shape both apps already read (the OSRM one): points are [longitude, latitude]. */
export interface RoadRoute {
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  duration: number | null;
  distance: number | null;
}

type RoadProvider = 'openrouteservice' | 'osrm';
interface RoadAnswer {
  routes: RoadRoute[];
  provider: RoadProvider;
}

const ROUTE_CACHE_TTL_MS = 30 * 1000;
const routeCache = new Map<string, CachedEntry<RoadAnswer>>();
const inFlightRoute = new Map<string, Promise<UpstreamOutcome<RoadAnswer>>>();

// A tracking map asks twice a minute. This also keeps one caller from spending the day's quota quickly.
const routeLimiter = createLocalRateLimiter({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many route lookups. Please try again later.' },
});

/** "lat,lng" inside Malaysia, where the deliveries are; anything else is refused. */
function parsePoint(value: unknown): { lat: number; lng: number } | null {
  if (typeof value !== 'string') return null;
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(value);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return lat >= 0.8 && lat <= 7.5 && lng >= 99.5 && lng <= 119.5 ? { lat, lng } : null;
}

function toRoad(coordinates: unknown, duration: unknown, distance: unknown): RoadRoute | null {
  if (!Array.isArray(coordinates)) return null;
  const points = coordinates.filter(
    (point): point is [number, number] => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]),
  ).map(point => [point[0], point[1]] as [number, number]);
  if (points.length < 2) return null;
  return {
    geometry: { type: 'LineString', coordinates: points },
    duration: typeof duration === 'number' && Number.isFinite(duration) ? duration : null,
    distance: typeof distance === 'number' && Number.isFinite(distance) ? distance : null,
  };
}

/**
 * openrouteservice when ORS_API_KEY is set on the server. Until then the OSRM demo server, as the
 * apps used directly before; its terms allow non-commercial use only, so the key ends that.
 */
async function lookUpRoad(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  signal: AbortSignal,
): Promise<UpstreamOutcome<RoadAnswer>> {
  const key = process.env.ORS_API_KEY?.trim();
  const start = `${from.lng},${from.lat}`;
  const end = `${to.lng},${to.lat}`;
  const response = key
    ? await fetch(`https://api.heigit.org/openrouteservice/v2/directions/driving-car?start=${start}&end=${end}`, {
        signal,
        headers: { Authorization: key, Accept: 'application/geo+json, application/json' },
      })
    : await fetch(`https://router.project-osrm.org/route/v1/driving/${start};${end}?overview=full&geometries=geojson`, {
        signal,
        headers: { 'User-Agent': 'RestoranWawasan/1.3' },
      });

  if (!response.ok) return { ok: false, status: 502, error: 'Route service unavailable.' };

  const body = (await response.json()) as any;
  const road = key
    ? toRoad(
        body?.features?.[0]?.geometry?.coordinates,
        body?.features?.[0]?.properties?.summary?.duration,
        body?.features?.[0]?.properties?.summary?.distance,
      )
    : toRoad(body?.routes?.[0]?.geometry?.coordinates, body?.routes?.[0]?.duration, body?.routes?.[0]?.distance);
  return { ok: true, data: { routes: road ? [road] : [], provider: key ? 'openrouteservice' : 'osrm' } };
}

/**
 * GET /api/locations/route?from=lat,lng&to=lat,lng
 * The road between the rider and the venue, for the delivery maps of Pu and PakHub.
 */
router.get('/locations/route', async (req: Request, res: Response) => {
  const from = parsePoint(req.query.from);
  const to = parsePoint(req.query.to);
  if (!from || !to) {
    return res.status(400).json({ success: false, error: 'from and to must be "lat,lng" points in Malaysia.', routes: [] });
  }

  // About 11 m: the customer and the admin looking at one delivery share the answer.
  const cacheKey = [from.lat, from.lng, to.lat, to.lng].map(value => value.toFixed(4)).join(',');
  const cached = getFromCache<RoadAnswer>(routeCache, cacheKey);
  if (cached) return res.json({ success: true, ...cached, cached: true });

  let flight = inFlightRoute.get(cacheKey);
  if (!flight) {
    if (!(await applyRateLimiter(routeLimiter, req, res))) return;
    flight = (async (): Promise<UpstreamOutcome<RoadAnswer>> => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const outcome = await lookUpRoad(from, to, controller.signal);
        if (outcome.ok) setInCache(routeCache, cacheKey, outcome.data, ROUTE_CACHE_TTL_MS);
        return outcome;
      } catch (err: unknown) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        return {
          ok: false,
          status: isAbort ? 504 : 502,
          error: isAbort ? 'Route lookup timed out.' : 'Failed to look up the route.',
        };
      } finally {
        clearTimeout(timeout);
        inFlightRoute.delete(cacheKey);
      }
    })();
    inFlightRoute.set(cacheKey, flight);
  }

  const outcome = await flight;
  if (!outcome.ok) return res.status(outcome.status).json({ success: false, error: outcome.error, routes: [] });
  return res.json({ success: true, ...outcome.data, cached: false });
});

export default router;
