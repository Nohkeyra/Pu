import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NEON_BOARD, neonLogoSrc, ORIGINAL_LOGO_PATH } from './brandLogo';

describe('brand logo files', () => {
  it.each(['full', 'mark'] as const)('ships the %s neon logo for the dark theme', variant => {
    expect(neonLogoSrc(variant)).toContain(`/assets/brand/neon/wawasan_neon_${variant}_dark.svg`);
    const svg = readFileSync(path.join(process.cwd(), 'public/assets/brand/neon', `wawasan_neon_${variant}_dark.svg`), 'utf8');
    expect(svg).toMatch(/^<svg [^>]*viewBox="-40 -40 1168 995"/);
    expect(svg).not.toMatch(/<script|on\w+=/i);
  });
  it('keeps the original logo for the light theme', () => {
    expect(existsSync(path.join(process.cwd(), 'public', ORIGINAL_LOGO_PATH))).toBe(true);
  });
  it('uses the original flat logo as the lit backboard of the full logo', () => {
    expect(NEON_BOARD.src).toBe(ORIGINAL_LOGO_PATH);
    expect(NEON_BOARD.dim).toBeLessThan(NEON_BOARD.lit);
  });
});
