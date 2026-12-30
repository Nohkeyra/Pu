import { useEffect, useRef } from 'react';
import { createWawasanMap } from '@/lib/wawasanMap';
import { VenuePin } from './VenuePin';

/** A small still picture of the pinned venue. */
export default function MapPreview({ lat, lng }: { lat: number; lng: number }) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current) return;
    try {
      const view = createWawasanMap(element.current, { center: { lat, lng }, zoom: 15.5, interactive: false });
      return () => view.destroy();
    } catch {
      return; // A phone that cannot draw the map keeps the button and the pin.
    }
  }, [lat, lng]);
  return (
    <span className="relative block h-32 w-full">
      <span ref={element} className="block h-full w-full" />
      <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full"><VenuePin size={32} /></span>
    </span>
  );
}
