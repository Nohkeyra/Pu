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
  /** Centre where it starts on the plate, and where it hovers once the dish is open. */
  rest: readonly [number, number];
  apart: readonly [number, number];
  start: number;
  label: PartName;
  /** How large it lies on the plate, as a share of its hovering size. */
  restScale: number;
}

/** Something that never leaves the plate but is still named: the rice, the gravy in its bowl. */
export interface StayingPart {
  at: readonly [number, number];
  half: number;
  label: PartName;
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
  stays: readonly StayingPart[];
  /** How the dish opens goes by its shape: rice bursts in two columns, roti stacks, kuih lie out, gravy pours. */
  style: 'layered' | 'burst' | 'stack' | 'flat' | 'pour';
  /** A stream of the gravy falling into the bowl: its art, the middle of its foot and its size. */
  pour?: { rect: Rect; foot: readonly [number, number]; size: readonly [number, number] };
  /** Loose bits that fly out as the dish bursts open. */
  crumbs: readonly { rect: Rect; size: readonly [number, number] }[];
}

/** The menu pictures are square, this many pixels a side; layout units are their pixels. */
export const PICTURE = 512;
export const CENTRE = PICTURE / 2;

type Row = [number, number, number, number, number, number, number, number, number, number, number, PartName, number?];
interface Stack {
  sheet: [number, number];
  plate?: string;
  frame: [number, number, number, number];
  pieces: Row[];
  stays?: [x: number, y: number, half: number, label: PartName][];
  crumbs?: [left: number, top: number, width: number, height: number, drawWidth: number, drawHeight: number][];
  style?: DishRise['style'];
  pour?: [left: number, top: number, width: number, height: number, x: number, y: number, drawWidth: number, drawHeight: number];
}

const STACKS = new Map(Object.entries(stacks as unknown as Record<string, Stack>));

export function dishRiseLayout(picture: string): DishRise | undefined {
  const [, kind, file] = /\/(dishes|drinks)\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(picture) ?? [];
  const dish = file ? STACKS.get(file) : undefined;
  if (!dish) return undefined;
  const folder = '/assets/dishes/pieces';
  return {
    image: `${folder}/${file}.webp`,
    // Where nothing is painted off the menu picture, it is its own plate.
    plate: dish.plate ? `${folder}/${dish.plate}.webp` : `/assets/${kind}/cutouts/${file}.webp`,
    whole: `/assets/${kind}/cutouts/${file}.webp`,
    sheet: dish.sheet,
    frame: dish.frame,
    pieces: dish.pieces.map(([left, top, width, height, restX, restY, x, y, start, drawWidth, drawHeight, label, restScale]) => ({
      rect: [left, top, width, height], size: [drawWidth, drawHeight], rest: [restX, restY], apart: [x, y], start, label,
      restScale: restScale ?? 0.72,
    })),
    stays: (dish.stays ?? []).map(([x, y, half, label]) => ({ at: [x, y], half, label })),
    style: dish.style ?? 'layered',
    ...(dish.pour && { pour: { rect: [dish.pour[0], dish.pour[1], dish.pour[2], dish.pour[3]] as const, foot: [dish.pour[4], dish.pour[5]] as const, size: [dish.pour[6], dish.pour[7]] as const } }),
    crumbs: (dish.crumbs ?? []).map(([left, top, width, height, drawWidth, drawHeight]) => ({ rect: [left, top, width, height], size: [drawWidth, drawHeight] })),
  };
}
