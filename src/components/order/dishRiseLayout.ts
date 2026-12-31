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
  /** Half the width its name's line aims at, where the art is much wider than its middle: a thin stream over a splash. */
  labelHalf?: number;
}

/** Something that never leaves the plate but is still named: the rice, the gravy in its bowl. */
export interface StayingPart {
  at: readonly [number, number];
  half: number;
  label: PartName;
}

/** A shell half or the yolk: its art and size, and where its centre is in the closed and the cracked egg. */
export interface EggPart {
  rect: Rect;
  size: readonly [width: number, height: number];
  closed: readonly [number, number];
  open: readonly [number, number];
  /** How far a half leans while the shell is still closed, in radians. */
  turn: number;
}

/** A raw egg that appears over the fried one, cracks and opens. Nothing is taken out of the dish. */
export interface EggCrack {
  /** The whole shell, before and after the crack line shows. */
  whole: Rect;
  cracked: Rect;
  size: readonly [width: number, height: number];
  at: readonly [number, number];
  halves: readonly EggPart[];
  yolk: EggPart;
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
  /** How the dish opens goes by its shape: rice bursts in two columns, roti stacks, kuih lie out, gravy pours, an egg cracks. */
  style: 'layered' | 'burst' | 'stack' | 'flat' | 'pour' | 'crack';
  crack?: EggCrack;
  /** A stream of the gravy falling into the bowl: its art, the middle of its foot and its size. */
  pour?: { rect: Rect; foot: readonly [number, number]; size: readonly [number, number] };
  /** Loose bits that fly out as the dish bursts open. */
  crumbs: readonly { rect: Rect; size: readonly [number, number] }[];
}

/** The menu pictures are square, this many pixels a side; layout units are their pixels. */
export const PICTURE = 512;
export const CENTRE = PICTURE / 2;

type Row = [number, number, number, number, number, number, number, number, number, number, number, PartName, number?, number?];
interface Stack {
  sheet: [number, number];
  plate?: string;
  frame: [number, number, number, number];
  pieces: Row[];
  stays?: [x: number, y: number, half: number, label: PartName][];
  crumbs?: [left: number, top: number, width: number, height: number, drawWidth: number, drawHeight: number][];
  style?: DishRise['style'];
  pour?: [left: number, top: number, width: number, height: number, x: number, y: number, drawWidth: number, drawHeight: number];
  crack?: {
    whole: number[]; cracked: number[]; size: number[]; at: number[];
    /** Art (4), size (2), closed centre (2), open centre (2) and lean. */
    halves: number[][];
    yolk: number[];
  };
}

const eggPart = ([left, top, width, height, drawWidth, drawHeight, closedX, closedY, openX, openY, turn = 0]: number[]): EggPart => ({
  rect: [left, top, width, height], size: [drawWidth, drawHeight], closed: [closedX, closedY], open: [openX, openY], turn,
});

function eggCrack({ whole, cracked, size, at, halves, yolk }: NonNullable<Stack['crack']>): EggCrack {
  return {
    whole: whole as unknown as Rect, cracked: cracked as unknown as Rect,
    size: [size[0], size[1]], at: [at[0], at[1]],
    halves: halves.map(eggPart), yolk: eggPart(yolk),
  };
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
    pieces: dish.pieces.map(([left, top, width, height, restX, restY, x, y, start, drawWidth, drawHeight, label, restScale, labelHalf]) => ({
      rect: [left, top, width, height], size: [drawWidth, drawHeight], rest: [restX, restY], apart: [x, y], start, label,
      restScale: restScale ?? 0.72,
      ...(labelHalf !== undefined && { labelHalf }),
    })),
    stays: (dish.stays ?? []).map(([x, y, half, label]) => ({ at: [x, y], half, label })),
    style: dish.style ?? 'layered',
    ...(dish.crack && { crack: eggCrack(dish.crack) }),
    ...(dish.pour && { pour: { rect: [dish.pour[0], dish.pour[1], dish.pour[2], dish.pour[3]] as const, foot: [dish.pour[4], dish.pour[5]] as const, size: [dish.pour[6], dish.pour[7]] as const } }),
    crumbs: (dish.crumbs ?? []).map(([left, top, width, height, drawWidth, drawHeight]) => ({ rect: [left, top, width, height], size: [drawWidth, drawHeight] })),
  };
}
