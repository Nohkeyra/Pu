import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './wawasanMap.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { MAP_COLOR_NAMES, mapStyle, toMapColor, type MapColors } from './colors';

setWorkerUrl(workerUrl);

/** How the map is looked at, the same as in PakHub. */
export const MAP_TILT = 50;
export const MAP_BEARING = -12;
export const MAP_START_ZOOM = 14.5;
export const MAP_MAX_FIT_ZOOM = 16;

const ROUTE = 'route';

function readColors(host: HTMLElement) {
  const probe = document.createElement('span');
  probe.hidden = true;
  host.appendChild(probe);
  const read = (token: string) => {
    probe.style.color = `var(${token})`;
    return toMapColor(getComputedStyle(probe).color) ?? 'rgb(128, 128, 128)';
  };
  const colors = Object.fromEntries(MAP_COLOR_NAMES.map(name => [name, read(`--ui-map-${name}`)])) as MapColors;
  const route = read('--ui-map-route');
  probe.remove();
  return { colors, route };
}

export interface WawasanMap {
  map: MapLibreMap;
  /** Draws the road to follow, as [longitude, latitude] points; an empty list removes it. */
  setRoute(points: [number, number][]): void;
  /** Lets the road fade away once the delivery is over; `duration` 0 hides it at once. */
  fadeRoute(duration: number): void;
  destroy(): void;
}

/**
 * The one map of the app: OpenFreeMap vector tiles in the colours of the theme, following
 * the theme when it changes. Throws where the phone cannot draw it (no WebGL 2).
 */
export function createWawasanMap(container: HTMLElement, options: {
  center: { lat: number; lng: number };
  zoom?: number;
  interactive?: boolean;
  /** False while nothing of the map could be fetched; true once a tile has arrived. One lost tile is no failure. */
  onTiles?: (arrived: boolean) => void;
}): WawasanMap {
  const root = document.documentElement;
  const first = readColors(root);
  const interactive = options.interactive ?? true;
  const map = new MapLibreMap({
    container,
    style: mapStyle(first.colors),
    center: [options.center.lng, options.center.lat],
    zoom: options.zoom ?? MAP_START_ZOOM,
    pitch: MAP_TILT,
    bearing: MAP_BEARING,
    interactive,
    // Only full-screen maps are interactive, so a mouse wheel zooms them; the pin in the middle stays on its place.
    scrollZoom: interactive ? { around: 'center' } : false,
    attributionControl: { compact: false },
  });
  let tilesArrived = false;
  map.on('sourcedata', event => {
    if (tilesArrived || event.sourceId === ROUTE || event.tile?.state !== 'loaded') return;
    tilesArrived = true;
    options.onTiles?.(true);
  });
  // With this listener the library leaves its own console message out.
  map.on('error', event => {
    console.warn('[Map]', event.error?.message);
    if (!tilesArrived) options.onTiles?.(false);
  });

  let route: [number, number][] = [];
  let ready = false;
  const routeData = () => ({
    type: 'FeatureCollection' as const,
    features: route.length > 1
      ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: route } }]
      : [],
  });

  const paint = () => {
    if (!ready) return;
    const next = readColors(root);
    for (const layer of mapStyle(next.colors).layers) {
      if (!map.getLayer(layer.id)) continue;
      for (const [name, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, name as Parameters<MapLibreMap['setPaintProperty']>[1], value);
    }
    map.setPaintProperty('route-glow', 'line-color', next.route);
    map.setPaintProperty('route-line', 'line-color', next.route);
  };

  let fade: number | null = null;
  const fadeNow = () => {
    if (!ready || fade === null) return;
    for (const id of ['route-glow', 'route-line']) {
      map.setPaintProperty(id, 'line-opacity-transition', { duration: fade, delay: 0 });
      map.setPaintProperty(id, 'line-opacity', 0);
    }
  };

  map.on('load', () => {
    map.addSource(ROUTE, { type: 'geojson', data: routeData() });
    const line = { type: 'line' as const, source: ROUTE, layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const } };
    map.addLayer({ ...line, id: 'route-glow', paint: { 'line-color': first.route, 'line-width': 16, 'line-opacity': 0.25, 'line-blur': 8 } }, 'names');
    map.addLayer({ ...line, id: 'route-line', paint: { 'line-color': first.route, 'line-width': 6 } }, 'names');
    ready = true;
    paint();
    fadeNow();
  });

  const theme = new MutationObserver(paint);
  theme.observe(root, { attributes: true, attributeFilter: ['class', 'data-wawasan-accent'] });
  const size = new ResizeObserver(() => map.resize());
  size.observe(container);

  return {
    map,
    setRoute(points) {
      route = points;
      (map.getSource(ROUTE) as GeoJSONSource | undefined)?.setData(routeData());
    },
    fadeRoute(duration) {
      fade = duration;
      fadeNow();
    },
    destroy() {
      theme.disconnect();
      size.disconnect();
      map.remove();
    },
  };
}
