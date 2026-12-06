/**
 * Optional free-text delivery details (block, floor, room) that the customer
 * adds below the map pin. Kept separate from `location` so the pin and the
 * address stay intact. Shown to the owner/rider only (admin, widget, rider
 * screen) — never printed on quotations or invoices.
 */
export const LOCATION_DETAILS_MAX_LENGTH = 150;

/** Server and client share this rule: returns a clean string or '' (absent). */
export function normalizeLocationDetails(value: unknown): string {
  if (typeof value !== 'string') return '';
  // Replace control characters (tabs, line breaks, NUL…) with spaces: one tidy line.
  const printable = Array.from(value, (ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f ? ' ' : ch;
  }).join('');
  return printable
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LOCATION_DETAILS_MAX_LENGTH)
    .trim();
}
