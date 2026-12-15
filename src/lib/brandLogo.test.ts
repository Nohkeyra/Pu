import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { neonLogoSrc, ORIGINAL_LOGO_PATH } from './brandLogo';

describe('brand logo files', () => {
  it.each(['full', 'mark'] as const)('ships the %s neon sign for the dark theme', variant => {
    expect(neonLogoSrc(variant)).toContain(`/assets/brand/neon/wawasan_neon_sign_${variant}.webp`);
    expect(existsSync(path.join(process.cwd(), 'public/assets/brand/neon', `wawasan_neon_sign_${variant}.webp`))).toBe(true);
  });
  it('keeps the original logo for the light theme', () => {
    expect(existsSync(path.join(process.cwd(), 'public', ORIGINAL_LOGO_PATH))).toBe(true);
  });
});
