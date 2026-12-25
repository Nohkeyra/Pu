/**
 * Dishes counted by the piece (kuih): the customer says how many pieces each person gets
 * (owner, 2026-12-25: 'Letakkan "-[pcs]+ per pax" dalam kotak menu kuih').
 *
 * A menu item with `pricePcs` is such a dish. The chosen number travels in the dish's own name,
 * "Kuih Muih Campur (4 pcs per pax)", so every document, e-mail, calendar event and older app
 * that prints the menu shows it. Orders and apps without a number keep the plain name.
 */
export const MIN_PCS = 1;
export const MAX_PCS = 10;

export function isPcs(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_PCS && value <= MAX_PCS;
}

export function withPcs(name: string, pcs: unknown): string {
  return name && isPcs(pcs) ? `${name} (${pcs} pcs per pax)` : name;
}

/** The reverse of withPcs, for ordering the same menu again. */
export function splitPcs(text: string): { name: string; pcs?: number } {
  const found = /^(.*\S)\s*\((\d{1,2}) pcs per pax\)$/i.exec(text.trim());
  const pcs = found ? Number(found[2]) : undefined;
  return found && isPcs(pcs) ? { name: found[1], pcs } : { name: text };
}

/** A dish as the menu offers it now: it keeps a valid number, or starts at the pieces its price covers. */
export function startPcs<T extends object>(dish: T, menuItem: { pricePcs?: unknown }): T & { pcsPerPax?: number } {
  const { pcsPerPax, ...rest } = dish as T & { pcsPerPax?: unknown };
  if (!isPcs(menuItem.pricePcs)) return rest as unknown as T;
  return { ...rest, pcsPerPax: isPcs(pcsPerPax) ? pcsPerPax : menuItem.pricePcs } as unknown as T & { pcsPerPax: number };
}
