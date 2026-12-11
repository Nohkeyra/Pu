import { cn, getAssetUrl } from '@/lib/utils';
import { neonLogoSrc, ORIGINAL_LOGO_PATH, type BrandLogoVariant } from '@/lib/brandLogo';

export interface BrandLogoProps {
  /** Dark theme only. `full`: every neon tube, for 96 px and up. `mark`: bolder tubes without the star lattice, for small badges. */
  variant?: BrandLogoVariant;
  alt?: string;
  className?: string;
  /** Logo shown in the light theme. Defaults to the original logo. */
  lightSrc?: string;
}

/** Neon logo in the dark theme, original logo in the light theme; the theme class on <html> picks one. */
export default function BrandLogo({ variant = 'mark', alt = '', className, lightSrc = ORIGINAL_LOGO_PATH }: BrandLogoProps) {
  const img = 'h-full w-full object-contain pointer-events-none select-none';
  return (
    <span className={cn('relative inline-flex items-center justify-center', className)}>
      <img src={getAssetUrl(lightSrc)} alt={alt} draggable={false} className={cn(img, 'dark:hidden')} />
      <img src={neonLogoSrc(variant)} alt={alt} draggable={false} className={cn(img, 'hidden dark:block')} />
    </span>
  );
}
