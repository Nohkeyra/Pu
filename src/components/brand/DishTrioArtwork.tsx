/**
 * Three of the restaurant's own dishes, plated and overlapped: a decorative hero image.
 * Uses the menu cutouts already shipped in public/assets/dishes/cutouts.
 */
const DISHES = [
  { src: '/assets/dishes/cutouts/nasi_minyak.webp', slot: 'back-left' },
  { src: '/assets/dishes/cutouts/ayam_goreng_berempah.webp', slot: 'back-right' },
  { src: '/assets/dishes/cutouts/nasi_lemak_sambal_sotong.webp', slot: 'front' },
] as const;

export function DishTrioArtwork({ className = '' }: { className?: string }) {
  return (
    <div className={`dish-trio ${className}`.trim()} aria-hidden="true">
      {DISHES.map(({ src, slot }) => (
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
      ))}
    </div>
  );
}
