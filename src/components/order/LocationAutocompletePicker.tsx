import { lazy, Suspense, useState, useEffect, useRef, useCallback } from 'react';
import {
  MapPin,
  Search,
  Loader2,
  Check,
  Navigation,
  X,
} from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { validCoordinates } from '@/lib/riderTracking';
import { addressAt, coordinateText, searchPlaces, type LocationSuggestion } from './locationSearch';

export type { LocationSuggestion };

// The map library is large; it loads only when a map is shown.
const MapPickerDialog = lazy(() => import('./MapPickerDialog'));
const MapPreview = lazy(() => import('./MapPreview'));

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
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [pinStatus, setPinStatus] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const lookupRef = useRef<AbortController | null>(null);

  // Sync external value changes into local input if different
  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => () => {
    lookupRef.current?.abort();
    lookupRef.current = null;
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
      const matches = await searchPlaces(text, controller.signal);
      if (lookupRef.current !== controller) return;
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
    setQuery(coordinateText(lat, lng));
    onChange(coordinateText(lat, lng), point);
    setPinStatus(null);
    setIsReverseGeocoding(true);

    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const address = await addressAt(lat, lng, controller.signal);
      if (lookupRef.current !== controller) return;
      setQuery(address);
      onChange(address, point);
    } catch {
      if (lookupRef.current === controller) {
        setPinStatus(tText('Pin saved. Address lookup unavailable.', 'Pin disimpan. Alamat tidak dapat dicari.'));
      }
    } finally {
      clearTimeout(timeout);
      if (lookupRef.current === controller) setIsReverseGeocoding(false);
    }
  }, [onChange, tText]);

  const detectLocation = async () => {
    const controller = startLookup();
    const point = await onDetectLocation(controller.signal);
    if (point && lookupRef.current === controller) await resolvePin(point.lat, point.lng, controller);
  };

  // Handle selecting a suggestion
  const handleSelectSuggestion = (suggestion: LocationSuggestion) => {
    cancelLookup();
    setQuery(suggestion.displayName);
    onChange(suggestion.displayName, { lat: suggestion.lat, lng: suggestion.lng });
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

  return (
    <div ref={containerRef} className="space-y-2 relative">
      <div className="flex justify-between items-center gap-3">
        <Label
          htmlFor="contact-location"
          className="field-label"
        >
          {tText('Event location *', 'Lokasi majlis *')}
        </Label>
        <button
          type="button"
          onClick={() => void detectLocation()}
          disabled={isDetectingLocation}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 microcopy-12 font-semibold text-[var(--ui-action-text)] hover:underline transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isDetectingLocation ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{tText('Detecting GPS...', 'Mengesan GPS...')}</span>
            </>
          ) : (
            <>
              <Navigation className="w-3.5 h-3.5" />
              <span>{tText('Autofill GPS', 'Kesan lokasi GPS')}</span>
            </>
          )}
        </button>
      </div>

      {savedLocations.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5 pb-1">
          <span className="block w-full text-[0.8125rem] font-medium text-stone">
            {tText('Choose from saved locations:', 'Pilih dari lokasi disimpan:')}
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
              }}
              className={cn(
                'px-3 py-1.5 bg-cream/30 dark:bg-card border border-stone/10 hover:border-[var(--color-sunshine-cta)] microcopy-12 font-medium rounded-xl text-deep-forest dark:text-muted-foreground transition-all cursor-pointer text-xs',
                query === loc.address &&
                  'border-[var(--color-sunshine-cta)] bg-[var(--color-sunshine-cta)]/10 ring-1 ring-[var(--color-sunshine-cta)] font-semibold'
              )}
            >
              {loc.label}
            </button>
          ))}
        </div>
      )}

      {/* Address Textarea with Autocomplete Input Controls */}
      <div className="relative space-y-2">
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
              'e.g. Dewan Banquet, Aras 3, Blok B, Putrajaya',
              'cth: Dewan Banquet, Aras 3, Bilik Mesyuarat Utama, Putrajaya'
            )}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? 'location-error' : undefined}
            rows={2}
            className="w-full rounded-xl border border-secondary/80 dark:border-foreground/10 bg-card py-2.5 ps-3.5 pe-24 text-xs sm:text-sm text-deep-forest dark:text-muted-foreground placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[var(--ui-action)]/30 focus:border-[var(--ui-action)] transition-all resize-y min-h-[64px]"
          />

          {/* Clear and Search sit inside the field, top-trailing; each keeps a 44px target. */}
          <div className="absolute end-1 top-1 flex items-center">
            {query && (
              <button
                type="button"
                onClick={() => editAddress('')}
                className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-card dark:hover:bg-secondary"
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
              <span className="inline-flex size-9 items-center justify-center rounded-full bg-[var(--ui-action)] text-[var(--ui-on-action)] group-disabled:bg-secondary dark:group-disabled:bg-foreground/10 group-disabled:text-muted-foreground">
                {searchStatus === 'loading'
                  ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  : <Search className="h-4 w-4" aria-hidden="true" />}
              </span>
            </button>
          </div>
        </div>

        {searchStatus !== 'idle' && (
          <p role="status" className="text-xs text-muted-foreground">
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
            className="absolute z-50 left-0 right-0 mt-1.5 max-h-64 overflow-y-auto overscroll-contain rounded-2xl bg-card dark:bg-background border border-secondary shadow-xl overflow-hidden p-1.5 space-y-1 divide-y divide-card dark:divide-secondary animate-in fade-in-50 duration-150"
          >
            <div className="px-3 py-1.5 flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span className="flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[var(--ui-action-text)]" />
                {tText('Location suggestions (tap to pin)', 'Cadangan lokasi (pilih untuk pin)')}
              </span>
              <span className="text-xs font-normal normal-case text-stone-400">
                OpenStreetMap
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
                    ? 'bg-amber-500/10 text-deep-forest dark:text-foreground border-l-2 border-[var(--ui-action)]'
                    : 'text-foreground dark:text-muted-foreground hover:bg-stone-50 dark:hover:bg-white/[0.04]'
                )}
              >
                <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                  <MapPin className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-xs leading-snug truncate text-deep-forest dark:text-muted-foreground">
                    {item.title}
                  </p>
                  <p className="text-xs text-muted-foreground leading-tight mt-0.5 line-clamp-1">
                    {item.subtitle || item.displayName}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* The map opens on the whole screen; here only a picture of the pinned spot. */}
      <button
        type="button"
        onClick={() => { cancelLookup(); setIsMapOpen(true); }}
        aria-haspopup="dialog"
        className="block w-full overflow-hidden rounded-2xl border border-secondary/80 dark:border-foreground/10 bg-card text-left"
      >
        {coordinates && validCoordinates(coordinates.lat, coordinates.lng) && (
          <Suspense fallback={<span className="block h-32 w-full" />}>
            <MapPreview lat={coordinates.lat} lng={coordinates.lng} />
          </Suspense>
        )}
        <span className="flex min-h-12 items-center gap-2 px-3 text-sm font-semibold text-foreground">
          {isReverseGeocoding ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[var(--ui-action-text)]" aria-hidden="true" />
          ) : coordinates ? (
            <Check className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : (
            <MapPin className="w-4 h-4 shrink-0 text-[var(--ui-action-text)]" aria-hidden="true" />
          )}
          <span className="min-w-0 truncate">
            {isReverseGeocoding
              ? tText('Updating address...', 'Mengemas kini alamat...')
              : coordinates
                ? pinStatus || tText('Pinned. Change on the map', 'Dipinkan. Ubah pada peta')
                : tText('Choose on the map', 'Pilih pada peta')}
          </span>
        </span>
      </button>

      {isMapOpen && (
        <Suspense fallback={null}>
          <MapPickerDialog
            initial={coordinates}
            initialQuery={query}
            onDetectLocation={onDetectLocation}
            tText={tText}
            onClose={() => setIsMapOpen(false)}
            onPick={(address, point) => {
              cancelLookup();
              setPinStatus(null);
              setQuery(address);
              onChange(address, point);
              setIsMapOpen(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default LocationAutocompletePicker;
