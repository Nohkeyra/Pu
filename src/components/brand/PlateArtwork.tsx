import { getAssetUrl } from '@/lib/utils';

/** The one plate that stands for the food wherever no chosen dish is shown yet (login, the order
 * scene and its docked bar). Owner, 2026-12-30: food drawn in a box does not look appetising. */
export function PlateArtwork() {
  return <img data-plate src={getAssetUrl('/assets/dishes/cutouts/nasi_lemak_ayam_goreng.webp')} alt="" width={512} height={512} decoding="async" draggable={false} />;
}
