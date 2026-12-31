import type { PartName, Rect } from './dishRiseLayout';

/**
 * A dish or drink that bursts open into one full picture, its ingredients in tidy layers above it. The pieces are that picture's own,
 * so they land exactly where it has them. Presentation only.
 */
export interface DishBurst {
  /** Everything in its place, cut out: only where steam and pours join the pieces. Without it the pieces themselves stay. */
  picture?: string;
  /** The dark tone it was photographed on, which the stage takes on in the light theme. */
  ground: string;
  size: readonly [width: number, height: number];
  /** The glass, what flies out of it and a few loose drops, cut out. */
  sheet: string;
  glass: { rect: Rect; left: number; top: number };
  /** The middle of the glass's rim, where everything comes from. */
  mouth: readonly [number, number];
  /** Highest first. Where each piece's middle belongs in the picture, how large it is there and which layer it is part of. */
  pieces: readonly { rect: Rect; x: number; y: number; width: number; height: number; layer: number }[];
  drops: readonly Rect[];
  names: readonly { label: PartName; x: number; y: number }[];
  /** What is in the dish but not in its picture, for a guest who cannot have it. */
  also: readonly PartName[];
}

interface Entry {
  picture?: boolean;
  also?: PartName[];
  size: [number, number];
  ground: string;
  glass: [left: number, top: number, width: number, height: number, x: number, y: number];
  mouth: [number, number];
  pieces: [left: number, top: number, width: number, height: number, x: number, y: number, drawWidth: number, drawHeight: number, layer?: number][];
  drops: [number, number, number, number][];
  names: [PartName, number, number][];
}

/** One file for each dish or drink, named as its cut-out is. */
const BURSTS = new Map(Object.entries(import.meta.glob<Entry>('./bursts/*.json', { eager: true, import: 'default' }))
  .map(([path, entry]) => [path.slice('./bursts/'.length, -'.json'.length), entry]));

export function dishBurst(image: string): DishBurst | undefined {
  const [, kind, file] = /\/(dishes|drinks)\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(image) ?? [];
  const entry = file ? BURSTS.get(file) : undefined;
  if (!entry) return undefined;
  const base = `/assets/${kind}/burst/${file}`;
  const [left, top, width, height, x, y] = entry.glass;
  return {
    ...(entry.picture && { picture: `${base}.webp` }),
    sheet: `${base}-letup.webp`,
    ground: entry.ground,
    size: entry.size,
    glass: { rect: [left, top, width, height], left: x, top: y },
    mouth: entry.mouth,
    pieces: entry.pieces.map(([pieceLeft, pieceTop, pieceWidth, pieceHeight, middleX, middleY, drawWidth, drawHeight, layer], index) => ({
      rect: [pieceLeft, pieceTop, pieceWidth, pieceHeight], x: middleX, y: middleY, width: drawWidth, height: drawHeight,
      // A piece with no layer of its own is one.
      layer: layer ?? index,
    })),
    drops: entry.drops,
    also: entry.also ?? [],
    names: entry.names.map(([label, nameX, nameY]) => ({ label, x: nameX, y: nameY })),
  };
}
