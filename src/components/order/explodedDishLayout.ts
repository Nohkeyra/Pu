import dishPieces from './dishPieces.json';

/** Presentation-only: how a dish comes apart in the order preview; never used for order data. */
type PartLabel = 'dish_part_rice' | 'dish_part_sambal' | 'dish_part_egg' | 'dish_part_cucumber' | 'dish_part_peanuts'
  | 'dish_part_anchovies' | 'dish_part_leaf' | 'dish_part_chicken' | 'dish_part_squid';

export interface DishPart {
  /** Named only where the dish itself says what the piece is. */
  label?: PartLabel;
  /** Place in the picture: left, top, right, bottom as 0-1. */
  uv: readonly [number, number, number, number];
  /** Size and centre in the 512 x 512 source illustration. */
  size: readonly [width: number, height: number];
  plated: readonly [x: number, y: number];
  /** Place when apart, around the middle of the view (about 3.4 x 2.9 units), then scale and turn. */
  apart: readonly [x: number, y: number, scale: number, turn: number];
}

export interface ExplodedDishLayout {
  image: string;
  /** Back to front. */
  parts: readonly DishPart[];
  /** Not cut into pieces, for example an uploaded photo: it comes out whole. */
  whole: boolean;
}

export const DISH_SOURCE_SIZE = 512;

/** Row: left, top, width, height in the picture; centre in the source; x, y, scale, turn; label. */
type Row = [number, number, number, number, number, number, number, number, number, number, string?];
interface CutDish { size: [number, number]; zoom?: number; pieces: Row[] }
const DISHES = new Map(Object.entries(dishPieces as unknown as Record<string, CutDish>));

export function explodedDishLayout(image: string): ExplodedDishLayout {
  const file = /\/dishes\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(image)?.[1];
  const dish = file ? DISHES.get(file) : undefined;
  if (!dish) {
    return {
      image, whole: true,
      parts: [{ uv: [0, 0, 1, 1], size: [512, 512], plated: [256, 256], apart: [0, 0, 1, 0] }],
    };
  }
  const { size: [width, height], zoom = 1, pieces } = dish;
  return {
    image: `/assets/dishes/terurai/${file}.webp`,
    whole: false,
    parts: pieces.map(([left, top, w, h, cx, cy, x, y, scale, turn, label]) => ({
      label: label ? `dish_part_${label}` as PartLabel : undefined,
      uv: [left / width, top / height, (left + w) / width, (top + h) / height],
      size: [w * zoom, h * zoom],
      plated: [cx, cy],
      apart: [x, y, scale, turn],
    })),
  };
}
