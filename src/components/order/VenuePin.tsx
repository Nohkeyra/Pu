/** The pin of the venue. Its tip is the bottom middle of the drawing. */
export function VenuePin({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 28" width={size} height={(size * 28) / 24} aria-hidden="true" className="drop-shadow-lg">
      <path d="M12 1C6.9 1 3 4.9 3 10c0 6.2 9 17 9 17s9-10.8 9-17c0-5.1-3.9-9-9-9z" fill="var(--ui-orange)" stroke="var(--ui-paper)" strokeWidth="1.6" />
      <circle cx="12" cy="10" r="3.4" fill="var(--ui-paper)" />
    </svg>
  );
}
