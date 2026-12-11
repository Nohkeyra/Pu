import { useId } from 'react';
import { cn, getAssetUrl } from '@/lib/utils';
import { NEON_PLATE, NEON_VIEWBOX, neonLogoSrc, ORIGINAL_LOGO_PATH, type BrandLogoVariant } from '@/lib/brandLogo';

export interface BrandLogoProps {
  /** Dark theme only. `full`: every neon tube, for 96 px and up. `mark`: bolder tubes without the star lattice, for small badges. */
  variant?: BrandLogoVariant;
  alt?: string;
  className?: string;
  /** Logo shown in the light theme. Defaults to the original logo. */
  lightSrc?: string;
}

/** Neon tubes over the dimmed sign plate in the dark theme; the original logo in the light theme. */
export default function BrandLogo({ variant = 'mark', alt = '', className, lightSrc = ORIGINAL_LOGO_PATH }: BrandLogoProps) {
  const maskId = `brand-plate-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { x, y, width, height } = NEON_VIEWBOX;
  const plate = { x: NEON_PLATE.x, y: NEON_PLATE.y, width: NEON_PLATE.width, height: NEON_PLATE.height };
  return (
    <span className={cn('relative inline-flex items-center justify-center', className)}>
      <img
        src={getAssetUrl(lightSrc)}
        alt={alt}
        draggable={false}
        className="h-full w-full object-contain pointer-events-none select-none dark:hidden"
      />
      <svg
        viewBox={`${x} ${y} ${width} ${height}`}
        className="hidden h-full w-full pointer-events-none select-none dark:block"
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        focusable="false"
      >
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" {...plate}>
            <image href={getAssetUrl(NEON_PLATE.mask)} preserveAspectRatio="none" {...plate} />
          </mask>
        </defs>
        <image
          href={getAssetUrl(NEON_PLATE.src)}
          preserveAspectRatio="none"
          mask={`url(#${maskId})`}
          style={{ filter: `brightness(${NEON_PLATE.brightness}) saturate(1.1)` }}
          {...plate}
        />
        <image href={neonLogoSrc(variant)} x={x} y={y} width={width} height={height} />
      </svg>
    </span>
  );
}
