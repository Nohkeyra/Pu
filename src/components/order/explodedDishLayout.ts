/** Presentation-only: how a dish comes apart in the order preview; never used for order data. */
export interface DishPart {
  image: string;
  /** Label key in LanguageContext; repeated pieces carry none. */
  label?: 'dish_part_rice' | 'dish_part_sambal' | 'dish_part_egg' | 'dish_part_cucumber'
    | 'dish_part_peanuts' | 'dish_part_anchovies' | 'dish_part_leaf';
  /** Size and centre in the 1280 x 1280 source illustration. */
  size: readonly [width: number, height: number];
  plated: readonly [x: number, y: number];
  /** Place when apart, around the middle of the view (about 3.4 x 2.9 units), then scale and turn. */
  apart: readonly [x: number, y: number, scale: number, turn: number];
}

export const DISH_SOURCE_SIZE = 1280;
const part = (file: string) => `/assets/dishes/nasi-lemak-parts/${file}.webp`;

// Back to front. Every piece is cut from cutouts/nasi_lemak_biasa.webp.
const NASI_LEMAK_BIASA: readonly DishPart[] = [
  { image: part('leaf'), label: 'dish_part_leaf', size: [1052, 870], plated: [630, 693], apart: [0, -0.72, 0.62, -0.1] },
  { image: part('cucumber'), size: [239, 239], plated: [500, 390], apart: [1.5, 0.76, 0.78, 0.6] },
  { image: part('cucumber'), size: [239, 239], plated: [402, 440], apart: [0.76, 0.7, 0.72, -0.5] },
  { image: part('cucumber'), label: 'dish_part_cucumber', size: [239, 239], plated: [313, 497], apart: [1.12, 1.0, 1.12, 0.1] },
  { image: part('egg'), size: [263, 284], plated: [240, 700], apart: [-1.5, 0.66, 0.8, 0.45] },
  { image: part('rice'), label: 'dish_part_rice', size: [515, 454], plated: [585, 650], apart: [0, 0.72, 1.12, 0] },
  { image: part('egg'), label: 'dish_part_egg', size: [263, 284], plated: [335, 848], apart: [-1.1, 0.98, 1.08, -0.12] },
  { image: part('sambal'), label: 'dish_part_sambal', size: [365, 333], plated: [904, 466], apart: [1.16, 0.06, 1.12, 0.05] },
  { image: part('anchovies'), label: 'dish_part_anchovies', size: [373, 376], plated: [942, 813], apart: [1.14, -0.88, 0.92, -0.1] },
  { image: part('peanuts'), label: 'dish_part_peanuts', size: [498, 286], plated: [644, 967], apart: [-1.12, -0.74, 0.98, 0.06] },
  { image: part('peanut-1'), size: [99, 91], plated: [500, 1032], apart: [-1.42, -0.04, 1.05, 0.9] },
  { image: part('peanut-2'), size: [113, 73], plated: [727, 1061], apart: [-0.62, -0.16, 1.05, -0.7] },
  { image: part('peanut-3'), size: [109, 71], plated: [604, 1077], apart: [-1.02, 0.1, 1.05, 0.4] },
];

/** Dishes cut into pieces so far, by illustration. An uploaded photo never matches. */
const DISH_PARTS: Record<string, readonly DishPart[]> = { nasi_lemak_biasa: NASI_LEMAK_BIASA };

/** The pieces of a dish; a dish that is not cut yet lifts out of its container whole. */
export function explodedDishParts(image: string): readonly DishPart[] {
  const file = /\/dishes\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(image)?.[1];
  return (file && DISH_PARTS[file]) || [{
    image, size: [DISH_SOURCE_SIZE, DISH_SOURCE_SIZE], plated: [DISH_SOURCE_SIZE / 2, DISH_SOURCE_SIZE / 2], apart: [0, 0, 1, 0],
  }];
}
