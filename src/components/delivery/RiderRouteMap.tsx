import { useEffect, useRef, useState, type RefObject } from 'react';
import { useReducedMotion } from 'motion/react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, RotateCw } from 'lucide-react';
import { getApiUrl } from '@/lib/api';
import { RESTORAN_COORDS, validCoordinates } from '@/lib/riderTracking';
import { RIDER_MARKER_TWEEN_MS, riderVisualPointAt, shouldTweenRiderMarker } from '@/lib/riderVisualMotion';
import { MAP_TONE_TOKENS, mapToneFilter, parseComputedColor, type MapToneColors } from '@/lib/riderMapTone';

export type MapPoint = { lat: number; lng: number };
const addressCache = new Map<string, MapPoint>();
const markerIcon = (kind: string, label: string) => L.divIcon({
  className: 'rider-map-icon', iconSize: [42, 48], iconAnchor: [21, 43],
  html: `<span class="rider-pin rider-pin--${kind}" role="img" aria-label="${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="${kind === 'destination' ? 'M3 10 12 3 21 10V21H3Z M9 21V13H15V21' : 'M12 3 20 21 12 17 4 21Z'}"/></svg></span>`,
});
const DARK_TONE_FILTER_ID = 'rider-map-dark-tone';

/** Filter values for the dark-orange map, read from the --ui-map-* tokens while
 * the dark theme is active; null in the light theme (standard tiles). */
function useDarkMapTone(probeHost: RefObject<HTMLDivElement | null>) {
  const [tone, setTone] = useState<ReturnType<typeof mapToneFilter> | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const host = probeHost.current;
      if (!host || !root.classList.contains('dark')) { setTone(null); return; }
      const probe = document.createElement('span');
      probe.hidden = true;
      host.appendChild(probe);
      const read = (token: string) => { probe.style.color = `var(${token})`; return parseComputedColor(getComputedStyle(probe).color); };
      const colors = Object.fromEntries(Object.entries(MAP_TONE_TOKENS).map(([key, token]) => [key, read(token)]));
      probe.remove();
      // Unreadable tokens keep the standard tiles rather than a broken filter.
      setTone(Object.values(colors).every(Boolean) ? mapToneFilter(colors as unknown as MapToneColors) : null);
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    sync();
    return () => observer.disconnect();
  }, [probeHost]);
  return tone;
}

export function RiderRouteMap({ address, rider, live, finished = false, bm, onDestination, initialCoordinates, bottomInset = 0 }: {
  address: string; rider: MapPoint | null; live: boolean; finished?: boolean; bm: boolean; onDestination: (point: MapPoint | null) => void;
  initialCoordinates?: MapPoint | null;
  bottomInset?: number;
}) {
  const element = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const tone = useDarkMapTone(wrap);
  const reducedMotion = Boolean(useReducedMotion());
  const riderFrame = useRef<number | null>(null);
  const riderWasLive = useRef(false);
  const latestFinished = useRef(finished);
  useEffect(() => { latestFinished.current = finished; }, [finished]);
  const map = useRef<ReturnType<typeof L.map> | null>(null);
  const tileLayer = useRef<ReturnType<typeof L.tileLayer> | null>(null);
  const riderMarker = useRef<ReturnType<typeof L.marker> | null>(null);
  const destinationMarker = useRef<ReturnType<typeof L.marker> | null>(null);
  const fittedFirstFix = useRef(false);
  const latestRider = useRef(rider);
  useEffect(() => { latestRider.current = rider; }, [rider]);
  const [routeUnavailable, setRouteUnavailable] = useState(false);
  const [destination, setDestination] = useState<MapPoint | null>(null);
  const [lookup, setLookup] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [retry, setRetry] = useState(0);
  const [tilesFailed, setTilesFailed] = useState(false);
  const latestDestinationCallback = useRef(onDestination);
  useEffect(() => { latestDestinationCallback.current = onDestination; }, [onDestination]);

  useEffect(() => {
    if (!element.current) return;
    const instance = L.map(element.current, { zoomControl: false, scrollWheelZoom: false }).setView(RESTORAN_COORDS, 13);
    map.current = instance;
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(instance);
    tileLayer.current = tiles;
    tiles.on('tileerror', () => setTilesFailed(true));
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(element.current);
    return () => {
      if (riderFrame.current !== null) window.cancelAnimationFrame(riderFrame.current);
      riderFrame.current = null;
      observer.disconnect(); instance.remove(); map.current = null; riderMarker.current = null; destinationMarker.current = null;
    };
  }, []);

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

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    if (destinationMarker.current) instance.removeLayer(destinationMarker.current);
    destinationMarker.current = destination ? L.marker(destination, { icon: markerIcon('destination', bm ? 'Destinasi anggaran alamat' : 'Approximate address destination') }).addTo(instance) : null;
    if (destination) instance.fitBounds(L.latLngBounds([latestRider.current || RESTORAN_COORDS, destination]), {
      paddingTopLeft: [60, bottomInset ? 110 : 60],
      paddingBottomRight: [60, Math.min(bottomInset + 60, Math.max(60, instance.getSize().y - 160))],
      maxZoom: 15, animate: false,
    });
  }, [destination, bm, bottomInset]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !destination) return;
    let disposed = false;
    let line: ReturnType<typeof L.polyline> | null = null;
    let controller: AbortController | null = null;
    const loadRoute = async () => {
      if (latestFinished.current) return; // Completed orders never request fresh routes.
      controller?.abort(); controller = new AbortController();
      const origin = latestRider.current || RESTORAN_COORDS;
      try {
        const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`, { signal: controller.signal });
        if (!response.ok) throw new Error('Route unavailable');
        const data = await response.json();
        const coordinates: [number, number][] = data.routes?.[0]?.geometry?.coordinates?.map(([lng, lat]: [number, number]) => [lat, lng]);
        if (!coordinates?.length) throw new Error('Route unavailable');
        if (disposed || latestFinished.current) return;
        line?.remove(); line = L.polyline(coordinates, { weight: 5, opacity: .9, className: 'rider-route-line' }).addTo(instance);
        setRouteUnavailable(false);
      } catch {
        // A late failure must not cut short the completion fade or present a
        // route error after the actual order has finished.
        if (!disposed && !latestFinished.current) {
          line?.remove(); line = null; setRouteUnavailable(true);
        }
      }
    };
    void loadRoute();
    const timer = setInterval(loadRoute, 30_000);
    return () => { disposed = true; clearInterval(timer); controller?.abort(); line?.remove(); };
  }, [destination, retry]);

  const riderLatitude = rider?.lat;
  const riderLongitude = rider?.lng;
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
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

    const wasLive = riderWasLive.current;
    riderWasLive.current = live;
    const icon = markerIcon(live ? 'live' : 'stale', live ? 'GPS' : bm ? 'Lokasi terakhir' : 'Last location');
    if (!riderMarker.current) {
      riderMarker.current = L.marker(position, { icon, zIndexOffset: 500 }).addTo(instance);
    } else {
      const marker = riderMarker.current;
      const from = marker.getLatLng();
      const to = L.latLng(position.lat, position.lng);
      const distance = from.distanceTo(to);
      marker.setIcon(icon);
      if (shouldTweenRiderMarker(distance, live, wasLive, reducedMotion, !document.hidden)) {
        const started = performance.now();
        const frame = (now: number) => {
          const elapsed = Math.max(0, now - started);
          marker.setLatLng(riderVisualPointAt(from, to, elapsed));
          if (elapsed < RIDER_MARKER_TWEEN_MS) {
            riderFrame.current = window.requestAnimationFrame(frame);
          } else {
            riderFrame.current = null;
          }
        };
        riderFrame.current = window.requestAnimationFrame(frame);
      } else {
        // Long jumps, stale fixes and Reduce Motion show the actual GPS point.
        marker.setLatLng(to);
      }
    }
    if (!fittedFirstFix.current) {
      fittedFirstFix.current = true;
      instance.setView(position, 14, { animate: false });
    }
    // Do not pan on every update: users retain control while inspecting the map.
  }, [riderLatitude, riderLongitude, live, bm, reducedMotion]);

  // Modifiers sit on the wrapper: React must not rewrite the map element's
  // className, or it drops the classes Leaflet adds (leaflet-container…).
  return <div ref={wrap} className={['rider-map-wrap', finished && 'rider-map--completed', tone && 'rider-map--dark-tone'].filter(Boolean).join(' ')}>
    {tone && <svg className="rider-map-tone-defs" aria-hidden="true" focusable="false" width="0" height="0">
      <filter id={DARK_TONE_FILTER_ID} colorInterpolationFilters="sRGB">
        <feColorMatrix in="SourceGraphic" type="matrix" values=".2126 .7152 .0722 0 0  .2126 .7152 .0722 0 0  .2126 .7152 .0722 0 0  0 0 0 1 0" result="brightness" />
        <feComponentTransfer in="brightness" result="toned">
          <feFuncR type="table" tableValues={tone.red} />
          <feFuncG type="table" tableValues={tone.green} />
          <feFuncB type="table" tableValues={tone.blue} />
        </feComponentTransfer>
        <feColorMatrix in="SourceGraphic" type="matrix" values={tone.majorOverlay} result="major" />
        <feMerge><feMergeNode in="toned" /><feMergeNode in="major" /></feMerge>
      </filter>
    </svg>}
    <div ref={element} className="rider-map" aria-label={bm ? 'Peta lokasi penghantaran' : 'Delivery location map'} />
    <div className="rider-map-caption"><span className={live ? 'rider-dot is-live' : 'rider-dot'} />{live ? bm ? 'Lokasi GPS sebenar' : 'Actual GPS location' : bm ? 'Peta penghantaran' : 'Delivery map'}</div>
    <button className="rider-map-locate" aria-label={bm ? 'Muatkan lokasi pada peta' : 'Fit locations on map'} onClick={() => {
      const points = [rider, destination].filter((point): point is MapPoint => point !== null);
      if (points.length && map.current) map.current.fitBounds(L.latLngBounds(points), {
        paddingTopLeft: [70, bottomInset ? 110 : 70],
        paddingBottomRight: [70, Math.min(bottomInset + 70, Math.max(70, map.current.getSize().y - 160))],
        maxZoom: 16, animate: !reducedMotion,
      });
    }}><LocateFixed size={20} /></button>
    {(lookup !== 'ready' || tilesFailed || routeUnavailable) && <div className="rider-map-notice" role="status">
      {tilesFailed ? bm ? 'Jubin peta tidak dapat dimuatkan. Status GPS masih tersedia.' : 'Map tiles unavailable. GPS status remains available.' : lookup === 'loading' ? bm ? 'Mencari alamat…' : 'Finding address…' : lookup === 'failed' ? bm ? 'Alamat tidak dapat dipastikan pada peta.' : 'Could not locate this address on the map.' : bm ? 'Laluan tidak tersedia. Penanda lokasi masih boleh dilihat.' : 'Route unavailable. Location markers remain visible.'}
      {(lookup === 'failed' || tilesFailed || routeUnavailable) && <button onClick={() => { setTilesFailed(false); tileLayer.current?.redraw(); setRetry(value => value + 1); }}><RotateCw size={16} />{bm ? 'Cuba lagi' : 'Retry'}</button>}
    </div>}
  </div>;
}
