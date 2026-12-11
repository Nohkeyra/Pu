import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { brandLogoSrc } from './brandLogo';

describe('brandLogoSrc', () => {
  it.each([['full', 'dark'], ['full', 'light'], ['mark', 'dark'], ['mark', 'light']] as const)(
    'points %s/%s at a shipped neon SVG', (variant, theme) => {
      const src = brandLogoSrc(variant, theme);
      expect(src).toContain(`/assets/brand/neon/wawasan_neon_${variant}_${theme}.svg`);
      const file = path.join(process.cwd(), 'public/assets/brand/neon', `wawasan_neon_${variant}_${theme}.svg`);
      expect(existsSync(file)).toBe(true);
      const svg = readFileSync(file, 'utf8');
      expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 1088 915"/);
      expect(svg).not.toMatch(/<script|on\w+=/i);
    });
});
