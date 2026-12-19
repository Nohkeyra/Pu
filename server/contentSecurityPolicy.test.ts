import { describe, expect, it } from 'vitest';
import { MAPS_EMBED_URL } from '../src/constants/maps';
import { FRAME_SOURCES, contentSecurityPolicyDirectives } from './contentSecurityPolicy';

describe('content security policy', () => {
  it('allows the Visit section map iframe', () => {
    const origin = new URL(MAPS_EMBED_URL).origin;
    expect(contentSecurityPolicyDirectives.frameSrc).toContain(origin);
  });

  it('keeps frame-src narrow', () => {
    expect(FRAME_SOURCES).toEqual(["'self'", 'https://www.google.com']);
  });

  it('only lets AI Studio frame the app in its preview', () => {
    const [ancestors] = contentSecurityPolicyDirectives.frameAncestors;
    expect(ancestors({ detectedPlatform: 'google_ai_studio_preview' } as never)).toContain('https://aistudio.google.com');
    expect(ancestors({} as never)).toBe("'self'");
  });
});
