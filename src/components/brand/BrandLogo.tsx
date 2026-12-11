import { useId } from 'react';
import { cn, getAssetUrl } from '@/lib/utils';
import { NEON_BOARD, NEON_VIEWBOX, neonLogoSrc, ORIGINAL_LOGO_PATH, type BrandLogoVariant } from '@/lib/brandLogo';

export interface BrandLogoProps {
  /** Dark theme only. `full`: tubes on their lit backboard, for 96 px and up. `mark`: bolder tubes alone, for small badges. */
  variant?: BrandLogoVariant;
  alt?: string;
  className?: string;
  /** Logo shown in the light theme. Defaults to the original logo. */
  lightSrc?: string;
}

/** Neon sign in the dark theme; the original logo in the light theme. The theme class on <html> picks one. */
export default function BrandLogo({ variant = 'mark', alt = '', className, lightSrc = ORIGINAL_LOGO_PATH }: BrandLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const box = NEON_VIEWBOX;
  const tubes = neonLogoSrc(variant);
  const board = { x: NEON_BOARD.x, y: NEON_BOARD.y, width: NEON_BOARD.width, height: NEON_BOARD.height, preserveAspectRatio: 'none' };
  return (
    <span className={cn('relative inline-flex items-center justify-center', className)}>
      <img
        src={getAssetUrl(lightSrc)}
        alt={alt}
        draggable={false}
        className="h-full w-full object-contain pointer-events-none select-none dark:hidden"
      />
      <svg
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        className="hidden h-full w-full pointer-events-none select-none dark:block"
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        focusable="false"
      >
        {variant === 'full' && (
          <>
            <defs>
              <filter id={`reach-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation={NEON_BOARD.reach} />
              </filter>
              {/* The tubes' own light decides how much of the board shows. */}
              <mask id={`light-${uid}`} maskUnits="userSpaceOnUse" {...box}>
                <image href={tubes} {...box} filter={`url(#reach-${uid})`} />
              </mask>
            </defs>
            <image href={getAssetUrl(NEON_BOARD.src)} {...board} style={{ filter: `brightness(${NEON_BOARD.dim}) saturate(0.9)` }} />
            <image href={getAssetUrl(NEON_BOARD.src)} {...board} mask={`url(#light-${uid})`} style={{ filter: `brightness(${NEON_BOARD.lit}) saturate(1.1)` }} />
          </>
        )}
        <image href={tubes} {...box} />
      </svg>
    </span>
  );
}
