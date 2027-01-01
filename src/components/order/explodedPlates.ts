import plates from './explodedPlates.json';

/** A topping cut from the whole dish. Places are in dots, from the top left corner of the dish. */
interface Pile {
  name: string;
  /** Where it is in the file: left, top, width, height. */
  at: number[];
  left: number;
  top: number;
  /** Which of what floats it becomes, by the middle of that: from row, to row, and from column, to column. */
  to: number[];
}

/** The sheet below the upright picture, in the same file: the whole dish, the same dish without its toppings below it, then every topping. */
export interface ExplodedPlate {
  /** The row where the upright picture ends and the sheet, with the whole dish on top, begins. */
  from: number;
  /** The left edge of the dish in the upright picture; its top is the rim. */
  left: number;
  /** Dots of the upright picture for one dot of the sheet. */
  scale: number;
  width: number;
  height: number;
  emptyTop: number;
  /** Rows of the sheet that stand out above the rim, such as a spoon or a slice of orange. */
  above?: number;
  piles: Pile[];
  /** Where ingredients touch in the air, which is which: runs of dots and their part, on a map 128 wide. */
  parts?: number[];
}

interface Floating { x: number; y: number }

const PLATES = plates as Record<string, ExplodedPlate>;
const nameOf = (picture: string) => picture.split('?')[0].split('/').pop()!.replace(/\.webp$/, '');

export const explodedPlate = (picture: string): ExplodedPlate | undefined => PLATES[nameOf(picture)];

/** The runs of `parts` laid out again, one number for every dot of the map. */
export function partsMap({ parts }: ExplodedPlate): number[] | undefined {
  return parts && parts.flatMap((run, index) => index % 2 ? [] : Array<number>(run).fill(parts[index + 1]));
}

/** For everything that floats, the topping it comes from, or -1 when it rises out of the middle of the dish. */
export function pileOf(plate: ExplodedPlate, floating: Floating[]): number[] {
  return floating.map(({ x, y }) =>
    plate.piles.findIndex(({ to: [top, bottom, left = 0, right = Infinity] }) => y >= top && y <= bottom && x >= left && x <= right));
}

/** From 0 to 1 with a soft start and a soft end. */
export function soft(share: number) {
  const t = Math.max(0, Math.min(1, share));
  return t * t * t * (t * (t * 6 - 15) + 10);
}
