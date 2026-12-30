import flows from './dishFlow.json';
import type { PartName } from './dishRiseLayout';

/**
 * A dish or drink shown being made, from one full picture: water, leaves, milk, then the glass fills.
 * A small map beside the picture says when each spot appears. Presentation only.
 */
export interface DishFlow {
  picture: string;
  /** When each spot appears, as a share of 250; what is there from the start is 0. */
  map: string;
  /** The glass with nothing in it, and where it stands: left, top, right, bottom. */
  emptied: string;
  empty: readonly [number, number, number, number];
  /** The menu picture, which stands there at rest: left, top and side of its square. */
  whole: string;
  served: readonly [left: number, top: number, side: number];
  /** Size of the picture; everything below is in its pixels. */
  size: readonly [width: number, height: number];
  /** The picture's plain backdrop, which the whole stage takes on. */
  ground: string;
  /** The finished glass in the picture: left, top, right, bottom. */
  glass: readonly [number, number, number, number];
  names: readonly { label: PartName; x: number; y: number; at: number }[];
}

interface Entry {
  size: [number, number];
  ground: string;
  glass: [number, number, number, number];
  empty: [number, number, number, number];
  served: [number, number, number];
  names: [PartName, number, number, number][];
}

const FLOWS = new Map(Object.entries(flows as unknown as Record<string, Entry>));

export function dishFlow(picture: string): DishFlow | undefined {
  const [, kind, file] = /\/(dishes|drinks)\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(picture) ?? [];
  const entry = file ? FLOWS.get(file) : undefined;
  if (!entry) return undefined;
  const base = `/assets/${kind}/flow/${file}`;
  return {
    ...entry,
    picture: `${base}.webp`,
    map: `${base}-masa.webp`,
    emptied: `${base}-kosong.webp`,
    whole: `/assets/${kind}/cutouts/${file}.webp`,
    names: entry.names.map(([label, x, y, at]) => ({ label, x, y, at })),
  };
}
