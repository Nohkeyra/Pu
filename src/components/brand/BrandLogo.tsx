import { cn } from '@/lib/utils';
import { brandLogoSrc, type BrandLogoVariant } from '@/lib/brandLogo';

export interface BrandLogoProps {
  /** `full`: every neon tube, for 96 px and up. `mark`: bolder tubes without the star lattice, for small badges. */
  variant?: BrandLogoVariant;
  alt?: string;
  className?: string;
  /** `auto` follows the app theme. `dark` keeps the glowing logo, for surfaces that stay dark in both themes. */
  tone?: 'auto' | 'dark';
}

/** Neon brand logo. Renders the dark- and light-theme files; the theme class on <html> shows the right one. */
export default function BrandLogo({ variant = 'mark', alt = '', className, tone = 'auto' }: BrandLogoProps) {
  const img = 'h-full w-full object-contain pointer-events-none select-none';
  if (tone === 'dark') {
    return (
      <span className={cn('relative inline-flex items-center justify-center', className)}>
        <img src={brandLogoSrc(variant, 'dark')} alt={alt} draggable={false} className={img} />
      </span>
    );
  }
  return (
    <span className={cn('relative inline-flex items-center justify-center', className)}>
      <img src={brandLogoSrc(variant, 'light')} alt={alt} draggable={false} className={cn(img, 'dark:hidden')} />
      <img src={brandLogoSrc(variant, 'dark')} alt={alt} draggable={false} className={cn(img, 'hidden dark:block')} />
    </span>
  );
}
