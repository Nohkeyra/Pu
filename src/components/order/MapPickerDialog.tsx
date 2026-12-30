import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Loader2, LocateFixed, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RESTORAN_COORDS, validCoordinates } from '@/lib/riderTracking';
import { createWawasanMap, type WawasanMap } from '@/lib/wawasanMap';
import { addressAt, coordinateText, searchPlaces, type LocationSuggestion } from './locationSearch';
import { VenuePin } from './VenuePin';

/** Waits for the map to rest before asking for the address under the pin. */
const REST_MS = 700;
/** Close enough to tell one building from the next, as in PakHub. */
const PICK_ZOOM = 16.6;

interface MapPickerDialogProps {
  initial?: { lat: number; lng: number };
  initialQuery: string;
  onDetectLocation: (signal: AbortSignal) => Promise<{ lat: number; lng: number } | undefined>;
  onPick: (address: string, point: { lat: number; lng: number }) => void;
  onClose: () => void;
  tText: (en: string, bm: string) => string;
}

type Picked = { address: string; point: { lat: number; lng: number }; found: boolean };

/** The whole screen: the map moves under a pin that stays in the middle. */
export default function MapPickerDialog({ initial, initialQuery, onDetectLocation, onPick, onClose, tText }: MapPickerDialogProps) {
  const [mapElement, setMapElement] = useState<HTMLDivElement | null>(null);
  const view = useRef<WawasanMap | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [looking, setLooking] = useState(false);
  const [query, setQuery] = useState(/^-?\d+(\.\d+)?\s*,/.test(initialQuery) ? '' : initialQuery);
  const [matches, setMatches] = useState<LocationSuggestion[]>([]);
  const [searchStatus, setSearchStatus] = useState<'idle' | 'loading' | 'empty' | 'error'>('idle');
  const lookup = useRef<AbortController | null>(null);
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopLookup = () => {
    if (rest.current !== null) clearTimeout(rest.current);
    rest.current = null;
    lookup.current?.abort();
    lookup.current = null;
  };

  const resolve = (lat: number, lng: number) => {
    stopLookup();
    const controller = new AbortController();
    lookup.current = controller;
    const point = { lat, lng };
    setLooking(true);
    rest.current = setTimeout(async () => {
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const address = await addressAt(lat, lng, controller.signal);
        if (lookup.current === controller) setPicked({ address, point, found: true });
      } catch {
        if (lookup.current === controller) setPicked({ address: coordinateText(lat, lng), point, found: false });
      } finally {
        clearTimeout(timeout);
        if (lookup.current === controller) setLooking(false);
      }
    }, REST_MS);
  };
  const latestResolve = useRef(resolve);
  useEffect(() => { latestResolve.current = resolve; });

  useEffect(() => {
    if (!mapElement) return;
    const start = initial && validCoordinates(initial.lat, initial.lng) ? initial : null;
    let created: WawasanMap;
    try {
      created = createWawasanMap(mapElement, { center: start ?? RESTORAN_COORDS, zoom: PICK_ZOOM });
    } catch {
      setMapFailed(true);
      return;
    }
    view.current = created;
    // Only a move made with the fingers asks for a new address; searches and GPS set their own.
    created.map.on('movestart', event => {
      if (!event.originalEvent) return;
      stopLookup();
      setMatches([]);
      setLooking(true);
    });
    created.map.on('moveend', event => {
      if (!event.originalEvent) return;
      const centre = created.map.getCenter();
      latestResolve.current(centre.lat, centre.lng);
    });
    if (start) latestResolve.current(start.lat, start.lng);
    return () => {
      stopLookup();
      view.current = null;
      created.destroy();
    };
    // The starting point is read once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapElement]);

  const goTo = (lat: number, lng: number) => view.current?.map.jumpTo({ center: [lng, lat], zoom: PICK_ZOOM });

  const search = async (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (text.length < 3) return;
    stopLookup();
    setLooking(false);
    const controller = new AbortController();
    lookup.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    setSearchStatus('loading');
    try {
      const found = await searchPlaces(text, controller.signal);
      if (lookup.current !== controller) return;
      setMatches(found);
      setSearchStatus(found.length ? 'idle' : 'empty');
    } catch {
      if (lookup.current === controller) setSearchStatus('error');
    } finally {
      clearTimeout(timeout);
    }
  };

  const choose = (match: LocationSuggestion) => {
    stopLookup();
    setLooking(false);
    setMatches([]);
    setSearchStatus('idle');
    goTo(match.lat, match.lng);
    setPicked({ address: match.displayName, point: { lat: match.lat, lng: match.lng }, found: true });
  };

  const locate = async () => {
    stopLookup();
    const controller = new AbortController();
    lookup.current = controller;
    setLooking(true);
    const point = await onDetectLocation(controller.signal);
    if (lookup.current !== controller) return;
    if (!point) { setLooking(false); return; }
    goTo(point.lat, point.lng);
    resolve(point.lat, point.lng);
  };

  const [title, ...others] = picked?.address.split(',') ?? [];

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="!fixed !inset-0 !flex !h-[100dvh] !max-h-[100dvh] !w-screen !max-w-none !translate-x-0 !translate-y-0 !flex-col !gap-0 !overflow-hidden !rounded-none !border-0 !p-0 ![scrollbar-gutter:auto] before:!hidden"
      >
        <DialogTitle className="sr-only">{tText('Choose the event location', 'Pilih lokasi majlis')}</DialogTitle>
        <DialogDescription className="sr-only">{tText('Move the map so the pin is on the venue.', 'Gerakkan peta supaya pin berada di lokasi majlis.')}</DialogDescription>
        <div className="relative min-h-0 flex-1 bg-card">
          {/* The library makes its own element `position: relative`, so the box around it does the placing. */}
          <div className="absolute inset-0">
            <div ref={setMapElement} className="wawasan-picker-map h-full w-full" aria-label={tText('Map of the venue', 'Peta lokasi majlis')} />
          </div>
          {!mapFailed && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full"><VenuePin size={44} /></div>
          )}
          <div className="absolute inset-x-3 top-[calc(0.75rem+var(--sat,env(safe-area-inset-top,0px)))] space-y-2">
            <form onSubmit={search} className="flex items-center gap-1 rounded-2xl border border-secondary bg-card p-1 shadow-lg" role="search">
              <button type="button" onClick={onClose} aria-label={tText('Back', 'Kembali')} className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl">
                <ArrowLeft className="size-5" aria-hidden="true" />
              </button>
              <input
                value={query}
                onChange={event => { setQuery(event.target.value); setSearchStatus('idle'); setMatches([]); }}
                enterKeyHint="search"
                aria-label={tText('Search building or address', 'Cari bangunan atau alamat')}
                placeholder={tText('Search building or address', 'Cari bangunan atau alamat')}
                className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-foreground focus:outline-none"
              />
              <button type="submit" disabled={query.trim().length < 3 || searchStatus === 'loading'} aria-label={tText('Search address', 'Cari alamat')} className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-50">
                {searchStatus === 'loading' ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Search className="size-5" aria-hidden="true" />}
              </button>
            </form>
            {(searchStatus === 'empty' || searchStatus === 'error') && (
              <p role="status" className="rounded-xl bg-card px-3 py-2 text-xs text-foreground shadow">
                {searchStatus === 'empty'
                  ? tText('No matching address. Try other words or move the map.', 'Tiada padanan alamat. Cuba perkataan lain atau gerakkan peta.')
                  : tText('Address search is unavailable. Move the map instead.', 'Carian alamat tidak tersedia. Gerakkan peta sahaja.')}
              </p>
            )}
            {matches.length > 0 && (
              <ul aria-label={tText('Address suggestions', 'Cadangan alamat')} className="max-h-64 overflow-y-auto overscroll-contain rounded-2xl border border-secondary bg-card p-1 shadow-xl">
                {matches.map(match => (
                  <li key={match.id}>
                    <button type="button" onClick={() => choose(match)} className="block min-h-11 w-full rounded-xl px-3 py-2 text-left text-foreground">
                      <span className="block truncate text-sm font-semibold">{match.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{match.subtitle || match.displayName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {!mapFailed && (
            <button type="button" onClick={() => void locate()} aria-label={tText('Use my location', 'Guna lokasi saya')} className="absolute bottom-12 right-3 inline-flex size-12 items-center justify-center rounded-2xl border border-secondary bg-card text-foreground shadow-lg">
              <LocateFixed className="size-5" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="shrink-0 border-t border-secondary bg-card px-4 pb-[calc(1rem+var(--sab,env(safe-area-inset-bottom,0px)))] pt-4">
          <div role="status" className="min-h-14">
            {mapFailed ? (
              <p className="text-sm text-foreground">{tText('This phone cannot draw the map. Go back and type the address.', 'Peta tidak dapat dipaparkan pada telefon ini. Kembali dan taip alamat.')}</p>
            ) : looking ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{tText('Finding the address…', 'Mencari alamat…')}</p>
            ) : picked ? (
              <>
                <p className="line-clamp-2 text-base font-bold text-foreground">{title}</p>
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {picked.found ? others.join(',').trim() : tText('Address not found. The pin is still saved.', 'Alamat tidak dijumpai. Pin tetap disimpan.')}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{tText('Move the map so the pin is on the venue.', 'Gerakkan peta supaya pin berada di lokasi majlis.')}</p>
            )}
          </div>
          <button
            type="button"
            disabled={!picked || looking}
            onClick={() => { if (picked) onPick(picked.address, picked.point); }}
            className="mt-3 min-h-12 w-full rounded-2xl bg-[var(--ui-action)] px-4 text-sm font-bold text-[var(--ui-on-action)] disabled:opacity-50"
          >
            {tText('Deliver here', 'Hantar ke sini')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
