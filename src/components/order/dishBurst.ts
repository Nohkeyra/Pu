import bursts from './dishBurst.json';
import type { PartName, Rect } from './dishRiseLayout';

/**
 * A drink that bursts open out of its glass into one full picture. The pieces are that picture's own,
 * so they land exactly where it has them and the picture itself takes over. Presentation only.
 */
export interface DishBurst {
  /** Everything in its place, on the plain ground the whole stage takes on. */
  picture: string;
  ground: string;
  size: readonly [width: number, height: number];
  /** The glass, what flies out of it and a few loose drops, cut out. */
  sheet: string;
  glass: { rect: Rect; left: number; top: number };
  /** The middle of the glass's rim, where everything comes from. */
  mouth: readonly [number, number];
  /** Highest first. Where each piece's middle belongs in the picture and how large it is there. */
  pieces: readonly { rect: Rect; x: number; y: number; width: number; height: number }[];
  drops: readonly Rect[];
  names: readonly { label: PartName; x: number; y: number }[];
}

interface Entry {
  size: [number, number];
  ground: string;
  glass: [left: number, top: number, width: number, height: number, x: number, y: number];
  mouth: [number, number];
  pieces: [left: number, top: number, width: number, height: number, x: number, y: number, drawWidth: number, drawHeight: number][];
  drops: [number, number, number, number][];
  names: [PartName, number, number][];
}

const BURSTS = new Map(Object.entries(bursts as unknown as Record<string, Entry>));

export function dishBurst(image: string): DishBurst | undefined {
  const [, kind, file] = /\/(dishes|drinks)\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(image) ?? [];
  const entry = file ? BURSTS.get(file) : undefined;
  if (!entry) return undefined;
  const base = `/assets/${kind}/burst/${file}`;
  const [left, top, width, height, x, y] = entry.glass;
  return {
    picture: `${base}.webp`,
    sheet: `${base}-letup.webp`,
    ground: entry.ground,
    size: entry.size,
    glass: { rect: [left, top, width, height], left: x, top: y },
    mouth: entry.mouth,
    pieces: entry.pieces.map(([pieceLeft, pieceTop, pieceWidth, pieceHeight, middleX, middleY, drawWidth, drawHeight]) => ({
      rect: [pieceLeft, pieceTop, pieceWidth, pieceHeight], x: middleX, y: middleY, width: drawWidth, height: drawHeight,
    })),
    drops: entry.drops,
    names: entry.names.map(([label, nameX, nameY]) => ({ label, x: nameX, y: nameY })),
  };
}
