import { readUploadedPicture, uploadedExplodedPath } from '@/lib/uploadedPicture';
import { PART_NAMES, type PartName } from './dishRiseLayout';
import dishes from './verticalExplodedDishes.json';

/**
 * Everything that opens as one of the owner's Google AI Studio pictures, in `public/assets/dishes/exploded-dark/`:
 * the row of the picture where its plate, bowl or glass begins, and what is in it.
 */
const DISHES = new Map<string, { rim: number; contains: string[] }>(Object.entries(dishes));
const PICTURE_HEIGHT = 1376;

function slug(picture: string): string | undefined {
  const [, file] = /\/(?:dishes|drinks)\/cutouts\/([\w-]+)\.webp(?:\?|$)/.exec(picture) ?? [];
  return file && DISHES.has(file) ? file : undefined;
}

/** The upright see-through picture a dish or drink opens into, if it has one. */
export function getVerticalExplodedImage(picture: string): string | undefined {
  const file = slug(picture);
  return uploadedExplodedPath(picture) ?? (file && `/assets/dishes/exploded-dark/${file}.webp`);
}

/** What is in it, for a guest who cannot have something: the picture itself carries no names. */
export function dishIngredients(picture: string): readonly PartName[] {
  const file = slug(picture);
  return (file ? DISHES.get(file)!.contains : readUploadedPicture(picture)?.has.filter(name => name in PART_NAMES) ?? []) as PartName[];
}

/** The plate, bowl or glass everything comes out of; only a drink is poured. */
export function dishVessel(picture: string): { rim: number; pours: boolean } | undefined {
  const file = slug(picture);
  const own = readUploadedPicture(picture);
  if (own) return { rim: own.rim / own.height, pours: own.pours };
  return file ? { rim: DISHES.get(file)!.rim / PICTURE_HEIGHT, pours: picture.includes('/drinks/') } : undefined;
}

export function listVerticalExplodedSlugs(): string[] {
  return [...DISHES.keys()];
}
