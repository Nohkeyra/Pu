import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { LngLat, LngLatBounds, Marker } from 'maplibre-gl';
import { LocateFixed, RotateCw } from 'lucide-react';
import { getApiUrl } from '@/lib/api';
import { etaMinutes, RESTORAN_COORDS, validCoordinates } from '@/lib/riderTracking';
import { RIDER_MARKER_TWEEN_MS, riderVisualPointAt, shouldTweenRiderMarker } from '@/lib/riderVisualMotion';
import { createWawasanMap, MAP_BEARING, MAP_MAX_FIT_ZOOM, MAP_TILT, type WawasanMap } from '@/lib/wawasanMap';

export type MapPoint = { lat: number; lng: number; heading?: number };
/** The road still ahead of the rider. */
export type RoadAhead = { minutes: number; metres: number | null };

const addressCache = new Map<string, MapPoint>();

const DESTINATION_SHAPE = 'M3 10 12 3 21 10V21H3Z M9 21V13H15V21';
/** Points north; the marker turns it to the rider's heading. */
const RIDER_SHAPE = 'M12 3 20 21 12 17 4 21Z';

/** The map moves and turns the outer element with `transform`, so the pin's own shape lives inside it. */
const markerElement = (kind: string, label: string) => {
  const element = document.createElement('div');
  element.className = 'rider-map-icon';
  element.innerHTML = `<span class="rider-pin rider-pin--${kind}" role="img"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="${kind === 'destination' ? DESTINATION_SHAPE : RIDER_SHAPE}"/></svg></span>`;
  element.firstElementChild?.setAttribute('aria-label', label);
  return element;
};

export function RiderRouteMap({ address, rider, live, finished = false, bm, onDestination, onRoad, initialCoordinates, bottomInset = 0 }: {
  address: string; rider: MapPoint | null; live: boolean; finished?: boolean; bm: boolean; onDestination: (point: MapPoint | null) => void;
  onRoad?: (road: RoadAhead | null) => void;
  initialCoordinates?: MapPoint | null;
  bottomInset?: number;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<WawasanMap | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const reducedMotion = Boolean(useReducedMotion());
  const riderFrame = useRef<number | null>(null);
  const riderWasLive = useRef(false);
  const latestFinished = useRef(finished);
  useEffect(() => { latestFinished.current = finished; }, [finished]);
  const riderMarker = useRef<Marker | null>(null);
  const riderHeading = useRef(0);
  const fittedFirstFix = useRef(false);
  const latestRider = useRef(rider);
  useEffect(() => { latestRider.current = rider; }, [rider]);
  const [routeDrawn, setRouteDrawn] = useState(false);
  const [routeUnavailable, setRouteUnavailable] = useState(false);
  const [keyedRoute, setKeyedRoute] = useState(false);
  const [destination, setDestination] = useState<MapPoint | null>(null);
  const [lookup, setLookup] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [retry, setRetry] = useState(0);
  const [tilesFailed, setTilesFailed] = useState(false);
  const latestDestinationCallback = useRef(onDestination);
  useEffect(() => { latestDestinationCallback.current = onDestination; }, [onDestination]);
  const latestRoadCallback = useRef(onRoad);
  useEffect(() => { latestRoadCallback.current = onRoad; }, [onRoad]);

  useEffect(() => {
    if (!element.current) return;
    let created: WawasanMap;
    try {
      created = createWawasanMap(element.current, { center: RESTORAN_COORDS, zoom: 13, onTiles: arrived => setTilesFailed(!arrived) });
    } catch {
      setMapFailed(true);
      return;
    }
    setMapFailed(false);
    setView(created);
    fittedFirstFix.current = false;
    return () => {
      if (riderFrame.current !== null) window.cancelAnimationFrame(riderFrame.current);
      riderFrame.current = null;
      riderMarker.current = null;
      setView(null);
      created.destroy();
    };
  }, [retry]);

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    setLookup('loading'); setDestination(null); latestDestinationCallback.current(null);
    const find = async () => {
      try {
        let point = initialCoordinates && validCoordinates(initialCoordinates.lat, initialCoordinates.lng)
          ? initialCoordinates : addressCache.get(address);
        const coordinates = address.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
        if (!point && coordinates && validCoordinates(Number(coordinates[1]), Number(coordinates[2]))) point = { lat: Number(coordinates[1]), lng: Number(coordinates[2]) };
        if (!point) {
          if (!address.trim()) throw new Error('No address');
          const timeout = setTimeout(() => controller.abort(), 10_000);
          try {
            const response = await fetch(getApiUrl(`/api/locations/search?q=${encodeURIComponent(address.trim())}`), {
              signal: controller.signal,
            });
            if (!response.ok) throw new Error('Address lookup unavailable');
            const { suggestions } = await response.json();
            const nearest = Array.isArray(suggestions) ? suggestions[0] : undefined;
            if (!nearest || !validCoordinates(nearest.lat, nearest.lng)) throw new Error('Address not found');
            point = { lat: nearest.lat, lng: nearest.lng };
            if (!disposed) addressCache.set(address, point);
          } finally {
            clearTimeout(timeout);
          }
        }
        if (disposed) return;
        setDestination(point); setLookup('ready'); latestDestinationCallback.current(point);
      } catch { if (!disposed) setLookup('failed'); }
    };
    void find(); return () => { disposed = true; controller.abort(); };
  }, [address, retry, initialCoordinates]);

  /** Room for the header and, on the customer's screen, the card over the map. */
  const fit = useCallback((instance: WawasanMap['map'], points: MapPoint[], side: number, animate: boolean) => {
    const height = instance.getContainer().clientHeight;
    const bounds = points.reduce((all, point) => all.extend([point.lng, point.lat]), new LngLatBounds());
    instance.fitBounds(bounds, {
      padding: {
        left: side, right: side,
        top: bottomInset ? 110 : side,
        bottom: Math.min(bottomInset + side, Math.max(side, height - 160)),
      },
      maxZoom: MAP_MAX_FIT_ZOOM, bearing: MAP_BEARING, pitch: MAP_TILT,
      duration: animate ? 500 : 0,
    });
  }, [bottomInset]);

  useEffect(() => {
    if (!view || !destination) return;
    const label = bm ? 'Destinasi anggaran alamat' : 'Approximate address destination';
    const marker = new Marker({ element: markerElement('destination', label), anchor: 'bottom' })
      .setLngLat([destination.lng, destination.lat]).addTo(view.map);
    fit(view.map, [latestRider.current || RESTORAN_COORDS, destination], 60, false);
    return () => { marker.remove(); };
  }, [view, destination, bm, fit]);

  // The first road is drawn from the restaurant; ask again as soon as the rider is known.
  const hasRider = rider !== null;
  useEffect(() => {
    if (!view || !destination) return;
    let disposed = false;
    let drawn = false;
    let controller: AbortController | null = null;
    const loadRoute = async () => {
      if (latestFinished.current) return; // Completed orders never request fresh routes.
      controller?.abort(); controller = new AbortController();
      const from = latestRider.current;
      const origin = from || RESTORAN_COORDS;
      try {
        const response = await fetch(getApiUrl(`/api/locations/route?from=${origin.lat},${origin.lng}&to=${destination.lat},${destination.lng}`), { signal: controller.signal });
        // Too many lookups: the road on the screen is half a minute old and still right.
        if (response.status === 429 && drawn) return;
        if (!response.ok) throw new Error('Route unavailable');
        const data = await response.json();
        const road = data.routes?.[0];
        if (!road?.geometry?.coordinates?.length) throw new Error('Route unavailable');
        if (disposed || latestFinished.current) return;
        view.setRoute(road.geometry.coordinates);
        drawn = true;
        setRouteDrawn(true);
        setKeyedRoute(data.provider === 'openrouteservice');
        setRouteUnavailable(false);
        latestRoadCallback.current?.(from && typeof road.duration === 'number'
          ? { minutes: etaMinutes(road.duration), metres: typeof road.distance === 'number' ? road.distance : null }
          : null);
      } catch {
        // A late failure must not cut short the end of a delivery or present a
        // route error after the actual order has finished.
        if (!disposed && !latestFinished.current) {
          view.setRoute([]); drawn = false; setRouteDrawn(false); setRouteUnavailable(true); latestRoadCallback.current?.(null);
        }
      }
    };
    void loadRoute();
    const timer = setInterval(loadRoute, 30_000);
    return () => { disposed = true; clearInterval(timer); controller?.abort(); latestRoadCallback.current?.(null); };
  }, [view, destination, hasRider]);

  // The road on the screen fades when the order is handed over.
  useEffect(() => {
    if (finished) view?.fadeRoute(reducedMotion ? 0 : 650);
  }, [finished, view, reducedMotion]);

  const riderLatitude = rider?.lat;
  const riderLongitude = rider?.lng;
  const heading = rider?.heading;
  useEffect(() => {
    if (!view) return;
    if (riderFrame.current !== null) {
      window.cancelAnimationFrame(riderFrame.current);
      riderFrame.current = null;
    }
    if (riderLatitude === undefined || riderLongitude === undefined) {
      riderWasLive.current = false;
      riderMarker.current?.remove(); riderMarker.current = null;
      return;
    }
    const position = { lat: riderLatitude, lng: riderLongitude };
    // A standing phone reports 0; keep the way the rider was last going.
    if (heading) riderHeading.current = heading;

    const wasLive = riderWasLive.current;
    riderWasLive.current = live;
    const kind = live ? 'live' : 'stale';
    const label = live ? 'GPS' : bm ? 'Lokasi terakhir' : 'Last location';
    const marker = riderMarker.current;
    if (!marker) {
      riderMarker.current = new Marker({ element: markerElement(kind, label), rotationAlignment: 'map', pitchAlignment: 'viewport' })
        .setLngLat(position).setRotation(riderHeading.current).addTo(view.map);
      riderMarker.current.getElement().style.zIndex = '2';
    } else {
      const from = marker.getLngLat();
      const distance = from.distanceTo(new LngLat(position.lng, position.lat));
      const pin = marker.getElement().firstElementChild;
      pin?.classList.toggle('rider-pin--live', live);
      pin?.classList.toggle('rider-pin--stale', !live);
      pin?.setAttribute('aria-label', label);
      marker.setRotation(riderHeading.current);
      if (shouldTweenRiderMarker(distance, live, wasLive, reducedMotion, !document.hidden)) {
        const started = performance.now();
        const frame = (now: number) => {
          const elapsed = Math.max(0, now - started);
          marker.setLngLat(riderVisualPointAt(from, position, elapsed));
          riderFrame.current = elapsed < RIDER_MARKER_TWEEN_MS ? window.requestAnimationFrame(frame) : null;
        };
        riderFrame.current = window.requestAnimationFrame(frame);
      } else {
        // Long jumps, stale fixes and Reduce Motion show the actual GPS point.
        marker.setLngLat(position);
      }
    }
    if (!fittedFirstFix.current) {
      fittedFirstFix.current = true;
      // Inside the part of the map that the card does not cover.
      fit(view.map, destination ? [position, destination] : [position], 60, false);
    }
    // Do not pan on every update: users retain control while inspecting the map.
  }, [view, riderLatitude, riderLongitude, heading, live, bm, reducedMotion, destination, fit]);

  return <div className={['rider-map-wrap', finished && 'rider-map--completed'].filter(Boolean).join(' ')}
    data-route={!routeDrawn ? 'none' : finished ? 'faded' : 'shown'}>
    <div ref={element} className="rider-map" aria-label={bm ? 'Peta lokasi penghantaran' : 'Delivery location map'} />
    {keyedRoute && <span className="rider-map-credit">© openrouteservice.org by HeiGIT</span>}
    <button className="rider-map-locate" aria-label={bm ? 'Muatkan lokasi pada peta' : 'Fit locations on map'} onClick={() => {
      const points = [rider, destination].filter((point): point is MapPoint => point !== null);
      if (points.length && view) fit(view.map, points, 70, !reducedMotion);
    }}><LocateFixed size={20} /></button>
    {(lookup !== 'ready' || tilesFailed || mapFailed || routeUnavailable) && <div className="rider-map-notice" role="status">
      {mapFailed ? bm ? 'Peta tidak dapat dipaparkan pada telefon ini. Status GPS masih tersedia.' : 'This phone cannot draw the map. GPS status remains available.' : tilesFailed ? bm ? 'Peta tidak dapat dimuatkan. Status GPS masih tersedia.' : 'Map unavailable. GPS status remains available.' : lookup === 'loading' ? bm ? 'Mencari alamat…' : 'Finding address…' : lookup === 'failed' ? bm ? 'Alamat tidak dapat dipastikan pada peta.' : 'Could not locate this address on the map.' : bm ? 'Laluan tidak tersedia. Penanda lokasi masih boleh dilihat.' : 'Route unavailable. Location markers remain visible.'}
      {(lookup === 'failed' || tilesFailed || routeUnavailable) && <button onClick={() => { setTilesFailed(false); setRouteUnavailable(false); setRetry(value => value + 1); }}><RotateCw size={16} />{bm ? 'Cuba lagi' : 'Retry'}</button>}
    </div>}
  </div>;
}
