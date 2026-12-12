import { useState, useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Search,
  Loader2,
  Check,
  Navigation,
  Maximize2,
  Minimize2,
  RotateCcw,
  AlertCircle,
  X,
  Lightbulb,
} from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { getApiUrl } from '@/lib/api';
import { RESTORAN_COORDS, validCoordinates } from '@/lib/riderTracking';

export interface LocationSuggestion {
  id: string;
  displayName: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
}

export interface SavedLocation {
  id: string;
  label: string;
  address: string;
  details?: string;
  coordinates?: { lat: number; lng: number };
}

interface LocationAutocompletePickerProps {
  value: string;
  coordinates?: { lat: number; lng: number };
  /** `savedDetails` is passed only when a saved location is chosen. */
  onChange: (address: string, coordinates?: { lat: number; lng: number }, savedDetails?: string) => void;
  onDetectLocation: (signal: AbortSignal) => Promise<{ lat: number; lng: number } | undefined>;
  isDetectingLocation: boolean;
  savedLocations?: SavedLocation[];
  fieldError?: string;
  tText: (en: string, bm: string) => string;
}

const venuePinIcon = () =>
  L.divIcon({
    className: 'wawasan-venue-marker',
    iconSize: [38, 46],
    iconAnchor: [19, 44],
    popupAnchor: [0, -40],
    html: `
      <div style="position:relative; width:38px; height:46px; display:flex; align-items:center; justify-content:center; cursor:grab;">
        <svg viewBox="0 0 24 24" width="38" height="46" style="filter: drop-shadow(0 4px 8px rgba(0,0,0,0.35)); transition: transform 0.15s ease;">
          <path d="M12 2C7.58 2 4 5.58 4 10c0 5.25 8 13 8 13s8-7.75 8-13c0-4.42-3.58-8-8-8z" fill="#e11d48" stroke="#ffffff" stroke-width="1.8"/>
          <circle cx="12" cy="10" r="3.2" fill="#ffffff"/>
        </svg>
      </div>
    `,
  });

export function LocationAutocompletePicker({
  value,
  coordinates,
  onChange,
  onDetectLocation,
  isDetectingLocation,
  savedLocations = [],
  fieldError,
  tText,
}: LocationAutocompletePickerProps) {
  const [query, setQuery] = useState(value);
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [searchStatus, setSearchStatus] = useState<'idle' | 'loading' | 'empty' | 'error'>('idle');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isReverseGeocoding, setIsReverseGeocoding] = useState(false);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [pinStatus, setPinStatus] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<ReturnType<typeof L.map> | null>(null);
  const markerRef = useRef<ReturnType<typeof L.marker> | null>(null);
  const lookupRef = useRef<AbortController | null>(null);
  const expandInvalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialCoordsRef = useRef(coordinates);
  const handleReverseGeocodeRef = useRef<(lat: number, lng: number) => Promise<void>>(async () => {});

  const coordLat = coordinates?.lat;
  const coordLng = coordinates?.lng;

  // Sync external value changes into local input if different
  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => () => {
    lookupRef.current?.abort();
    lookupRef.current = null;
    if (expandInvalidateTimerRef.current !== null) {
      clearTimeout(expandInvalidateTimerRef.current);
      expandInvalidateTimerRef.current = null;
    }
  }, []);

  const cancelLookup = useCallback(() => {
    lookupRef.current?.abort();
    lookupRef.current = null;
    setSearchStatus('idle');
    setIsReverseGeocoding(false);
    setSuggestions([]);
    setIsDropdownOpen(false);
    setActiveIndex(-1);
  }, []);

  const startLookup = useCallback(() => {
    cancelLookup();
    const controller = new AbortController();
    lookupRef.current = controller;
    return controller;
  }, [cancelLookup]);

  const searchAddress = async () => {
    const text = query.trim();
    if (text.length < 3) return;
    const controller = startLookup();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    setSearchStatus('loading');
    try {
      const response = await fetch(getApiUrl(`/api/locations/search?q=${encodeURIComponent(text)}`), {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Address search unavailable');
      const data = await response.json();
      if (lookupRef.current !== controller) return;
      const matches: LocationSuggestion[] = Array.isArray(data.suggestions)
        ? data.suggestions.filter((item: LocationSuggestion) => item && validCoordinates(item.lat, item.lng)) : [];
      setSuggestions(matches);
      setIsDropdownOpen(matches.length > 0);
      setSearchStatus(matches.length ? 'idle' : 'empty');
    } catch {
      if (lookupRef.current === controller) setSearchStatus('error');
    } finally {
      clearTimeout(timeout);
    }
  };

  const editAddress = (address: string) => {
    cancelLookup();
    setQuery(address);
    setPinStatus(null);
    onChange(address, undefined);
  };

  const resolvePin = useCallback(async (lat: number, lng: number, controller: AbortController) => {
    if (!validCoordinates(lat, lng) || lookupRef.current !== controller) return;
    const point = { lat, lng };
    const coordinateText = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    setQuery(coordinateText);
    onChange(coordinateText, point);
    setPinStatus(null);
    setIsReverseGeocoding(true);

    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(getApiUrl(`/api/locations/reverse?lat=${lat}&lon=${lng}`), {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Pin address unavailable');
      const data = await response.json();
      if (lookupRef.current !== controller) return;
      if (typeof data.displayName !== 'string' || !data.displayName.trim()) throw new Error('No address for pin');
      setQuery(data.displayName);
      onChange(data.displayName, point);
    } catch {
      if (lookupRef.current === controller) {
        setPinStatus(tText('Pin saved. Address lookup unavailable.', 'Pin disimpan. Alamat tidak dapat dicari.'));
      }
    } finally {
      clearTimeout(timeout);
      if (lookupRef.current === controller) setIsReverseGeocoding(false);
    }
  }, [onChange, tText]);

  const handleReverseGeocode = useCallback((lat: number, lng: number) =>
    resolvePin(lat, lng, startLookup()), [resolvePin, startLookup]);

  const detectLocation = async () => {
    const controller = startLookup();
    const point = await onDetectLocation(controller.signal);
    if (point && lookupRef.current === controller) await resolvePin(point.lat, point.lng, controller);
  };

  useEffect(() => {
    handleReverseGeocodeRef.current = handleReverseGeocode;
  }, [handleReverseGeocode]);

  // Initialize Leaflet map once on mount so typing or coordinate updates never recreate the map
  useEffect(() => {
    const mapElement = mapElementRef.current;
    if (!mapElement || mapInstanceRef.current) return;

    const initial = initialCoordsRef.current;
    const hasInitialCoords = initial && validCoordinates(initial.lat, initial.lng);
    const initialCenter: [number, number] = hasInitialCoords
      ? [initial.lat, initial.lng]
      : [RESTORAN_COORDS.lat, RESTORAN_COORDS.lng];

    const instance = L.map(mapElement, {
      zoomControl: false,
      attributionControl: true,
    }).setView(initialCenter, hasInitialCoords ? 16 : 14);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(instance);

    L.control.zoom({ position: 'bottomright' }).addTo(instance);

    // Click anywhere on the map to set / adjust the pin
    instance.on('click', (e: { latlng: { lat: number; lng: number } }) => {
      const { lat, lng } = e.latlng;
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        const newMarker = L.marker([lat, lng], {
          icon: venuePinIcon(),
          draggable: true,
        }).addTo(instance);
        markerRef.current = newMarker;
        newMarker.on('dragend', () => {
          const pos = newMarker.getLatLng();
          void handleReverseGeocodeRef.current(pos.lat, pos.lng);
        });
      }
      void handleReverseGeocodeRef.current(lat, lng);
    });

    mapInstanceRef.current = instance;

    // Handle resize observer
    const observer = new ResizeObserver(() => {
      instance.invalidateSize({ animate: false });
    });
    observer.observe(mapElement);

    return () => {
      observer.disconnect();
      instance.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Update marker position on coordinates change
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (coordLat !== undefined && coordLng !== undefined && validCoordinates(coordLat, coordLng)) {
      const targetLatLng: [number, number] = [coordLat, coordLng];
      if (!markerRef.current) {
        const marker = L.marker(targetLatLng, {
          icon: venuePinIcon(),
          draggable: true,
        }).addTo(map);
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          void handleReverseGeocodeRef.current(pos.lat, pos.lng);
        });
        markerRef.current = marker;
        map.setView(targetLatLng, Math.max(map.getZoom(), 16), { animate: true });
      } else {
        const currentPos = markerRef.current.getLatLng();
        const moved =
          Math.abs(currentPos.lat - coordLat) > 1e-6 || Math.abs(currentPos.lng - coordLng) > 1e-6;
        if (moved) {
          markerRef.current.setLatLng(targetLatLng);
          map.setView(targetLatLng, Math.max(map.getZoom(), 16), { animate: true });
        }
      }
    } else if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
      setPinStatus(null);
    }
  }, [coordLat, coordLng]);

  // Handle selecting a suggestion
  const handleSelectSuggestion = (suggestion: LocationSuggestion) => {
    cancelLookup();
    setQuery(suggestion.displayName);
    onChange(suggestion.displayName, { lat: suggestion.lat, lng: suggestion.lng });

    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([suggestion.lat, suggestion.lng], 16, { animate: true });
    }
    setPinStatus(
      tText(
        `Venue pinned to ${suggestion.title}`,
        `Lokasi dipinkan di ${suggestion.title}`
      )
    );
  };

  // Keyboard navigation for dropdown
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isDropdownOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      handleSelectSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsDropdownOpen(false);
    }
  };

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Recenter map on current coordinates or restaurant
  const handleRecenter = () => {
    if (!mapInstanceRef.current) return;
    const center: [number, number] =
      coordinates && validCoordinates(coordinates.lat, coordinates.lng)
        ? [coordinates.lat, coordinates.lng]
        : [RESTORAN_COORDS.lat, RESTORAN_COORDS.lng];
    mapInstanceRef.current.setView(center, 16, { animate: true });
  };

  return (
    <div ref={containerRef} className="space-y-2 relative">
      <div className="flex justify-between items-center">
        <Label
          htmlFor="contact-location"
          className="text-xs font-bold text-deep-forest dark:text-[var(--ui-legacy-white)] uppercase tracking-wider"
        >
          {tText('Event Venue Address & Map Pin', 'Lokasi / Alamat Majlis & Pin Peta *')}
        </Label>
        <button
          type="button"
          onClick={() => void detectLocation()}
          disabled={isDetectingLocation}
          className="inline-flex min-h-6 items-center gap-1 microcopy-12 font-bold text-[var(--ui-action-text)] hover:underline transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isDetectingLocation ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{tText('Detecting GPS...', 'Mengesan GPS...')}</span>
            </>
          ) : (
            <>
              <Navigation className="w-3.5 h-3.5" />
              <span>{tText('Autofill GPS', 'Kesan Lokasi GPS')}</span>
            </>
          )}
        </button>
      </div>

      {savedLocations.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5 pb-1">
          <span className="microcopy-12-upper text-stone font-bold uppercase tracking-wider block w-full text-xs">
            {tText('Choose from Saved Locations:', 'Pilih dari Lokasi Disimpan:')}
          </span>
          {savedLocations.map((loc) => (
            <button
              key={loc.id}
              type="button"
              onClick={() => {
                cancelLookup();
                setPinStatus(null);
                setQuery(loc.address);
                onChange(loc.address, loc.coordinates, loc.details ?? '');
                if (loc.coordinates && mapInstanceRef.current) {
                  mapInstanceRef.current.setView(
                    [loc.coordinates.lat, loc.coordinates.lng],
                    16,
                    { animate: true }
                  );
                }
              }}
              className={cn(
                'px-3 py-1.5 bg-cream/30 dark:bg-card border border-stone/10 hover:border-[var(--color-sunshine-cta)] microcopy-12 font-medium rounded-xl text-deep-forest dark:text-stone-200 transition-all cursor-pointer text-xs',
                query === loc.address &&
                  'border-[var(--color-sunshine-cta)] bg-[var(--color-sunshine-cta)]/10 ring-1 ring-[var(--color-sunshine-cta)] font-bold'
              )}
            >
              {loc.label}
            </button>
          ))}
        </div>
      )}

      {/* Address Textarea with Autocomplete Input Controls */}
      <div className="relative space-y-2">
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-2.5 text-xs text-stone-700 dark:text-stone-300 flex items-start gap-2">
          <span className="text-amber-700 dark:text-amber-400 font-bold shrink-0 inline-flex items-center gap-1"><Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />{tText('Tip:', 'Petua:')}</span>
          <span>
            {tText(
              'Enter the venue address, then tap the search icon to find it on the map. Editing an address clears its pin so you can choose the correct location.',
              'Taip alamat majlis, kemudian tekan ikon carian untuk mencarinya pada peta. Mengubah alamat akan membuang pin lama supaya anda boleh memilih lokasi yang betul.'
            )}
          </span>
        </div>

        <div className="relative">
          <textarea
            id="contact-location"
            data-tour="step3-location"
            value={query}
            onChange={event => editAddress(event.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              if (suggestions.length > 0) setIsDropdownOpen(true);
            }}
            placeholder={tText(
              'e.g. Dewan Banquet, Aras 3, Blok B, Putrajaya (or select from map pin below)',
              'cth: Dewan Banquet, Aras 3, Bilik Mesyuarat Utama, Putrajaya (atau pilih dari peta)'
            )}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? 'location-error' : undefined}
            rows={2}
            className="w-full rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-card py-2.5 ps-3.5 pe-24 text-xs sm:text-sm text-deep-forest dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[var(--ui-action)]/30 focus:border-[var(--ui-action)] transition-all resize-y min-h-[64px]"
          />

          {/* Clear and Search sit inside the field, top-trailing; each keeps a 44px target. */}
          <div className="absolute end-1 top-1 flex items-center">
            {query && (
              <button
                type="button"
                onClick={() => editAddress('')}
                className="inline-flex size-11 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
                aria-label={tText('Clear address', 'Kosongkan alamat')}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void searchAddress()}
              disabled={query.trim().length < 3 || searchStatus === 'loading'}
              aria-label={tText('Search address', 'Cari alamat')}
              className="group inline-flex size-11 items-center justify-center rounded-full disabled:cursor-not-allowed"
            >
              <span className="inline-flex size-9 items-center justify-center rounded-full bg-[var(--ui-action)] text-[var(--ui-on-action)] group-disabled:bg-stone-200 group-disabled:text-stone-500 dark:group-disabled:bg-white/10 dark:group-disabled:text-stone-400">
                {searchStatus === 'loading'
                  ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  : <Search className="h-4 w-4" aria-hidden="true" />}
              </span>
            </button>
          </div>
        </div>

        {searchStatus !== 'idle' && (
          <p role="status" className="text-xs text-stone-600 dark:text-stone-300">
            {searchStatus === 'loading'
              ? tText('Searching…', 'Sedang mencari…')
              : searchStatus === 'empty'
                ? tText('No matching address. Try a different search or set a pin.', 'Tiada padanan alamat. Cuba carian lain atau letakkan pin.')
                : tText('Address search is unavailable. You can enter it manually or try again.', 'Carian alamat tidak tersedia. Taip alamat secara manual atau cuba lagi.')}
          </p>
        )}

        {/* Floating Suggestions Dropdown */}
        {isDropdownOpen && suggestions.length > 0 && (
          <div
            role="listbox"
            aria-label={tText('Address suggestions', 'Cadangan alamat')}
            className="absolute z-50 left-0 right-0 mt-1.5 max-h-64 overflow-y-auto overscroll-contain rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-xl overflow-hidden p-1.5 space-y-1 divide-y divide-stone-100 dark:divide-stone-800 animate-in fade-in-50 duration-150"
          >
            <div className="px-3 py-1.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              <span className="flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[var(--ui-action-text)]" />
                {tText('Location Suggestions (tap to pin)', 'Cadangan Lokasi (pilih untuk pin)')}
              </span>
              <span className="text-xs font-normal normal-case text-stone-400">
                OpenStreetMap (Percuma)
              </span>
            </div>

            {suggestions.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                onClick={() => handleSelectSuggestion(item)}
                onMouseEnter={() => setActiveIndex(idx)}
                className={cn(
                  'w-full text-left p-2.5 rounded-xl transition-all flex items-start gap-2.5 cursor-pointer text-xs',
                  idx === activeIndex
                    ? 'bg-amber-500/10 text-deep-forest dark:text-white border-l-2 border-[var(--ui-action)]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-white/[0.04]'
                )}
              >
                <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                  <MapPin className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-xs leading-snug truncate text-deep-forest dark:text-stone-100">
                    {item.title}
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 leading-tight mt-0.5 line-clamp-1">
                    {item.subtitle || item.displayName}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Leaflet Pin Map Preview */}
      <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 overflow-hidden bg-stone-50 dark:bg-card shadow-xs">
        <div className="px-3 py-2 bg-stone-100/70 dark:bg-stone-800/50 border-b border-stone-200/70 dark:border-white/5 flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--ui-action-text)]" aria-hidden="true" />
            <span className="font-bold text-xs text-deep-forest dark:text-stone-200 truncate">
              {coordinates
                ? tText('Location Pinned', 'Lokasi Dipinkan')
                : tText('Tap map to set pin', 'Sentuh peta untuk letak pin')}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRecenter}
              className="p-[5px] rounded-lg text-stone-500 hover:text-deep-forest dark:hover:text-white hover:bg-white dark:hover:bg-stone-700 transition-colors"
              title={tText('Recenter pin', 'Pusatkan pin')}
              aria-label={tText('Recenter pin', 'Pusatkan pin')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsMapExpanded((prev) => !prev);
                if (expandInvalidateTimerRef.current !== null) {
                  clearTimeout(expandInvalidateTimerRef.current);
                }
                expandInvalidateTimerRef.current = setTimeout(() => {
                  expandInvalidateTimerRef.current = null;
                  mapInstanceRef.current?.invalidateSize({ animate: false });
                }, 240);
              }}
              className="p-[5px] rounded-lg text-stone-500 hover:text-deep-forest dark:hover:text-white hover:bg-white dark:hover:bg-stone-700 transition-colors"
              title={isMapExpanded ? tText('Collapse map', 'Kecilkan peta') : tText('Expand map', 'Besarkan peta')}
              aria-label={isMapExpanded ? tText('Collapse map', 'Kecilkan peta') : tText('Expand map', 'Besarkan peta')}
              aria-expanded={isMapExpanded}
            >
              {isMapExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Keep dynamic height/transition on a wrapper so React never overwrites Leaflet's imperative classes on mapElementRef. */}
        <div
          className={cn(
            'w-full transition-[height] duration-200 relative overflow-hidden',
            isMapExpanded ? 'h-72 sm:h-80' : 'h-44 sm:h-52'
          )}
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget && event.propertyName === 'height') {
              mapInstanceRef.current?.invalidateSize({ animate: false });
            }
          }}
        >
          <div
            ref={mapElementRef}
            className="w-full h-full relative z-0"
          />
        </div>

        <div className="px-3 py-2 bg-white dark:bg-card border-t border-stone-200/70 dark:border-white/5 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-stone-600 dark:text-stone-300 min-w-0">
            {isReverseGeocoding ? (
              <>
                <Loader2 className="w-3 h-3 text-[var(--ui-action-text)] animate-spin shrink-0" />
                <span className="truncate">{tText('Updating address...', 'Mengemas kini alamat...')}</span>
              </>
            ) : coordinates ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate font-medium text-emerald-700 dark:text-emerald-400">
                  {pinStatus || `${coordinates.lat.toFixed(5)}, ${coordinates.lng.toFixed(5)}`}
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="w-3 h-3 text-amber-500 shrink-0" />
                <span className="min-w-0 text-stone-500">
                  {tText('Drag or tap pin for exact drop-off spot', 'Tarik atau sentuh pin untuk lokasi tepat')}
                </span>
              </>
            )}
          </div>
          <span className="text-xs font-semibold text-stone-500 dark:text-stone-400 shrink-0">
            OpenStreetMap
          </span>
        </div>
      </div>
    </div>
  );
}

export default LocationAutocompletePicker;
