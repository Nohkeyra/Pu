import { getApiUrl } from '@/lib/api';
import { validCoordinates } from '@/lib/riderTracking';

export interface LocationSuggestion {
  id: string;
  displayName: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
}

/** Address matches from the server; throws when the lookup is unavailable. */
export async function searchPlaces(text: string, signal: AbortSignal): Promise<LocationSuggestion[]> {
  const response = await fetch(getApiUrl(`/api/locations/search?q=${encodeURIComponent(text)}`), { signal });
  if (!response.ok) throw new Error('Address search unavailable');
  const data = await response.json();
  return Array.isArray(data.suggestions)
    ? data.suggestions.filter((item: LocationSuggestion) => item && validCoordinates(item.lat, item.lng))
    : [];
}

/** The address at a point; throws when there is none or the lookup is unavailable. */
export async function addressAt(lat: number, lng: number, signal: AbortSignal): Promise<string> {
  const response = await fetch(getApiUrl(`/api/locations/reverse?lat=${lat}&lon=${lng}`), { signal });
  if (!response.ok) throw new Error('Pin address unavailable');
  const data = await response.json();
  if (typeof data.displayName !== 'string' || !data.displayName.trim()) throw new Error('No address for pin');
  return data.displayName;
}

export const coordinateText = (lat: number, lng: number) => `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
