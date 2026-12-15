import { getAssetUrl } from '@/lib/utils';

export type BrandLogoVariant = 'full' | 'mark';

/** Original logo, used in the light theme (owner decision 2026-12-12). */
export const ORIGINAL_LOGO_PATH = '/assets/brand/wawasan_logo.svg';

/**
 * Dark-theme logo: the owner-supplied neon sign (owner request 2026-12-15), served at
 * two sizes generated from assets/brand/neon-sign-logo.webp by scripts/build-neon-sign-logo.cjs.
 * `mark` suits badges up to 56 px; `full` suits 96 px and up.
 */
export function neonLogoSrc(variant: BrandLogoVariant): string {
  return getAssetUrl(`/assets/brand/neon/wawasan_neon_sign_${variant}.webp`);
}
