import stacks from './dishStack.json';
import partNames from './dishPartNames.json';

/** Presentation-only: how a dish opens into its ingredients. Never used for order data. */
export type Rect = readonly [left: number, top: number, width: number, height: number];
export type PartName = keyof typeof partNames;
export const PART_NAMES: Record<PartName, { en: string; bm: string }> = partNames;

export interface RisePiece {
  /** Its art in the sheet, and how large it is drawn, in layout units. */
  rect: Rect;
  size: readonly [width: number, height: number];
  /** Centre where it starts on the plate, and where it stands in the opened stack. */
  rest: readonly [number, number];
  apart: readonly [number, number];
  start: number;
  label: PartName;
  /** Which side of the piece its name stands on. */
  side: -1 | 1;
}

export interface DishRise {
  /** The ingredients' sheet, the empty plate or bowl they stand over and the menu picture. */
  image: string;
  plate: string;
  whole: string;
  sheet: readonly [number, number];
  /** Middle x, middle y, width and height of the room the opened dish needs. */
  frame: Rect;
  /** Back to front. */
  pieces: readonly RisePiece[];
}

/** The menu pictures are square, this many pixels a side; layout units are their pixels. */
export const PICTURE = 512;
export const CENTRE = PICTURE / 2;
/** Every height is flattened to this share once the plate has tipped. */
export const TILT = 0.66;

type Row = [number, number, number, number, number, number, number, number, number, number, number, PartName, -1 | 1];
interface Stack {
  sheet: [number, number];
  plate: string;
  frame: [number, number, number, number];
  pieces: Row[];
}

const STACKS = new Map(Object.entries(stacks as unknown as Record<string, Stack>));

export function dishRiseLayout(picture: string): DishRise | undefined {
  const file = /\/dishes\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(picture)?.[1];
  const dish = file ? STACKS.get(file) : undefined;
  if (!dish) return undefined;
  const folder = '/assets/dishes/pieces';
  return {
    image: `${folder}/${file}.webp`,
    plate: `${folder}/${dish.plate}.webp`,
    whole: `/assets/dishes/cutouts/${file}.webp`,
    sheet: dish.sheet,
    frame: dish.frame,
    pieces: dish.pieces.map(([left, top, width, height, restX, restY, x, y, start, drawWidth, drawHeight, label, side]) => ({
      rect: [left, top, width, height], size: [drawWidth, drawHeight], rest: [restX, restY], apart: [x, y], start, label, side,
    })),
  };
}
