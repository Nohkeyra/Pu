import { getMenuCutoutImage } from '@/constants/menuImages';

/**
 * Three of the restaurant's own dishes, plated and overlapped: a decorative hero image.
 * Paths come from the canonical menu cutout list, so a renamed cutout follows the menu.
 */
const DISHES = [
  { id: 'nasi_minyak', slot: 'back-left' },
  { id: 'ayam_goreng_berempah', slot: 'back-right' },
  { id: 'nasi_lemak_sambal_sotong', slot: 'front' },
] as const;

export function DishTrioArtwork({ className = '' }: { className?: string }) {
  return (
    <div className={`dish-trio ${className}`.trim()} aria-hidden="true">
      {DISHES.map(({ id, slot }) => {
        const src = getMenuCutoutImage({ id });
        return src ? (
          <img
            key={slot}
            className={`dish-trio-plate dish-trio-${slot}`}
            src={src}
            alt=""
            width={512}
            height={512}
            decoding="async"
            loading="eager"
            draggable={false}
          />
        ) : null;
      })}
    </div>
  );
}
