import briyani from './dishRise.json';
import lifted from './dishLift.json';

/** Presentation-only: how the parts of a dish rise out of it. Never used for order data. */
export type Rect = readonly [left: number, top: number, width: number, height: number];
/**
 * `base` is the bed of the dish and stays on the plate; `top` rises from where it lay.
 * `pickle` comes out of the side bowl, `veg` out of the rice, `spice` lifts off it.
 */
export type RiseGroup = 'base' | 'top' | 'pickle' | 'veg' | 'spice';
export type PartLabel = 'dish_part_rice' | 'dish_part_sambal' | 'dish_part_egg' | 'dish_part_cucumber' | 'dish_part_peanuts'
  | 'dish_part_anchovies' | 'dish_part_leaf' | 'dish_part_chicken' | 'dish_part_squid';

export interface RisePiece {
  /** Its art in the sheet, and how large it is drawn on the plate, in layout units. */
  rect: Rect;
  size: readonly [width: number, height: number];
  /** Centre on the plate and at the top of the rise. */
  rest: readonly [number, number];
  apart: readonly [number, number];
  start: number;
  seconds: number;
  turn: number;
  group: RiseGroup;
  /** Size once risen, against its size on the plate. */
  scale: number;
  /** Named only where the dish itself says what the piece is. */
  label?: PartLabel;
}

/** A layer of the dish: a window on one of its pictures. */
export interface Art {
  src: string;
  rect: Rect;
}

export interface DishRise {
  /** The pieces' sheet. */
  image: string;
  sheet: readonly [number, number];
  /** Middle of the tipped plate and its width, in layout units. */
  centre: readonly [number, number];
  plateWidth: number;
  /** The plate as it is first seen: middle and width in its own picture. */
  top: { centre: readonly [number, number]; width: number };
  /** Middle x, middle y, width and height of the room the risen dish needs. */
  frame: Rect;
  /** How far under the middle the plate's shadow lies once tipped. */
  foot: number;
  /**
   * Set for a dish cut from its own menu picture, which is already seen at an angle: nothing swaps,
   * the parts leave the picture as it lies, and the plate only flattens to this share of its height.
   */
  tilt?: number;
  plate: Art;
  whole: Art;
  /** The near side of a bowl, or of the pickle bowl, drawn over what lies in it. */
  front?: Art & { at: readonly [number, number] };
  shade?: Art;
  spark?: Art;
  pieces: readonly RisePiece[];
}

/** Art in the sheet, rest, apart, start, seconds, turn, group; then drawn size, risen scale and name. */
type Row = [number, number, number, number, number, number, number, number, number, number, number, RiseGroup,
  number?, number?, number?, PartLabel?];

interface Cut {
  sheet: [number, number];
  centre: [number, number];
  plateWidth: number;
  top: DishRise['top'];
  frame: [number, number, number, number];
  foot: number;
  pieces: Row[];
}
/** Nasi Briyani is cut from the owner's sample clip: one sheet holds its plate and every piece. */
type Clip = Cut & { front: [number, number]; rects: Record<'plate' | 'top' | 'front' | 'shade' | 'spark', Rect> };
/** The others are cut from their own menu pictures: the parts, and what stays on the plate. */
type Lifted = Omit<Cut, 'top'> & { tilt: number };

const CLIPS = new Map(Object.entries(briyani as unknown as Record<string, Clip>));
const LIFTED = new Map(Object.entries(lifted as unknown as Record<string, Lifted>));
/** The menu pictures are square, this many pixels a side. */
const PICTURE = 512;

function pieces(rows: Row[]): RisePiece[] {
  return rows.map(([left, top, width, height, restX, restY, x, y, start, seconds, turn, group, drawWidth, drawHeight, scale, label]) => ({
    rect: [left, top, width, height], size: [drawWidth ?? width, drawHeight ?? height],
    rest: [restX, restY], apart: [x, y], start, seconds, turn, group, scale: scale ?? 1, label,
  }));
}

export function dishRiseLayout(picture: string): DishRise | undefined {
  const file = /\/dishes\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(picture)?.[1];
  if (!file) return undefined;
  const clip = CLIPS.get(file);
  if (clip) {
    const image = `/assets/dishes/terurai/${file}_naik.webp`;
    const art = (rect: Rect): Art => ({ src: image, rect });
    return {
      image, sheet: clip.sheet, centre: clip.centre, plateWidth: clip.plateWidth, top: clip.top, frame: clip.frame, foot: clip.foot,
      plate: art(clip.rects.plate), whole: art(clip.rects.top), front: { ...art(clip.rects.front), at: clip.front },
      shade: art(clip.rects.shade), spark: art(clip.rects.spark), pieces: pieces(clip.pieces),
    };
  }
  const dish = LIFTED.get(file);
  if (!dish) return undefined;
  const folder = '/assets/dishes/pieces';
  const art = (src: string): Art => ({ src, rect: [0, 0, PICTURE, PICTURE] });
  return {
    image: `${folder}/${file}.webp`, sheet: dish.sheet, centre: dish.centre, plateWidth: dish.plateWidth,
    top: { centre: dish.centre, width: dish.plateWidth }, frame: dish.frame, foot: dish.foot, tilt: dish.tilt,
    plate: art(`${folder}/${file}_base.webp`), whole: art(`/assets/dishes/cutouts/${file}.webp`),
    shade: { src: `${folder}/shade.webp`, rect: [0, 0, 128, 64] },
    pieces: pieces(dish.pieces),
  };
}
