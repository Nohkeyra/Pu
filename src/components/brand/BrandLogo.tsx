import { cn, getAssetUrl } from '@/lib/utils';
import { neonLogoSrc, ORIGINAL_LOGO_PATH, type BrandLogoVariant } from '@/lib/brandLogo';

export interface BrandLogoProps {
  /** Dark theme only: which generated size of the neon sign to load. `full` for 96 px and up, `mark` for small badges. */
  variant?: BrandLogoVariant;
  alt?: string;
  className?: string;
  /** Logo shown in the light theme. Defaults to the original logo. */
  lightSrc?: string;
}

/** Neon sign in the dark theme; the original logo in the light theme. The theme class on <html> picks one. */
export default function BrandLogo({ variant = 'mark', alt = '', className, lightSrc = ORIGINAL_LOGO_PATH }: BrandLogoProps) {
  const image = 'h-full w-full object-contain pointer-events-none select-none';
  return (
    <span className={cn('relative inline-flex items-center justify-center', className)}>
      <img src={getAssetUrl(lightSrc)} alt={alt} draggable={false} className={cn(image, 'dark:hidden')} />
      <img src={neonLogoSrc(variant)} alt={alt} draggable={false} decoding="async" className={cn(image, 'hidden dark:block')} />
    </span>
  );
}
