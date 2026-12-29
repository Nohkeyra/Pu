import dishRise from './dishRise.json';

/** Presentation-only: a dish whose plate stays whole while its ingredients rise out of it. */
export type Rect = readonly [left: number, top: number, width: number, height: number];
export type RiseGroup = 'pickle' | 'veg' | 'spice';

export interface RisePiece {
  rect: Rect;
  /** Centre on the plate and at the top of the rise, in picture pixels. */
  rest: readonly [number, number];
  apart: readonly [number, number];
  start: number;
  seconds: number;
  turn: number;
  group: RiseGroup;
}

export interface DishRise {
  image: string;
  sheet: readonly [number, number];
  /** Middle of the plate in picture pixels, and the plate's width there. */
  centre: readonly [number, number];
  plateWidth: number;
  /** The plate seen from above, as it lies in the box: middle and width in its own picture. */
  top: { centre: readonly [number, number]; width: number };
  /** Middle of the pickle bowl's front, drawn over the pickles while they are inside. */
  front: readonly [number, number];
  /** Middle x, middle y, width and height of the room the risen dish needs. */
  frame: Rect;
  rects: Record<'plate' | 'top' | 'front' | 'shade' | 'spark', Rect>;
  pieces: readonly RisePiece[];
}

type Row = [number, number, number, number, number, number, number, number, number, number, number, RiseGroup];
type CutRise = Omit<DishRise, 'image' | 'pieces'> & { pieces: Row[] };
const DISHES = new Map(Object.entries(dishRise as unknown as Record<string, CutRise>));

export function dishRiseLayout(image: string): DishRise | undefined {
  const file = /\/dishes\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(image)?.[1];
  const dish = file ? DISHES.get(file) : undefined;
  if (!dish) return undefined;
  return {
    ...dish,
    image: `/assets/dishes/terurai/${file}_naik.webp`,
    pieces: dish.pieces.map(([left, top, width, height, restX, restY, x, y, start, seconds, turn, group]) => ({
      rect: [left, top, width, height], rest: [restX, restY], apart: [x, y], start, seconds, turn, group,
    })),
  };
}
