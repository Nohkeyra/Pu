import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NEON_FLOW_POWER_ON_MS } from './neonFlow';
import { welcomeIntroDelay, welcomeIntroReady } from './welcomeIntro';

const css = readFileSync(path.resolve(__dirname, '../components/brand/NativeWelcomeScreen.css'), 'utf8');
const gate = { signReady: true, isLoading: false, theme: 'dark', reducedMotion: false, flowPathsLoaded: true, fallback: false };

describe('welcome words never cut into the neon tube flow', () => {
  it('starts the words only after the flow has run its whole length', () => {
    expect(welcomeIntroDelay('dark', true)).toBeGreaterThan(NEON_FLOW_POWER_ON_MS);
    expect(welcomeIntroDelay('dark', false)).toBe(380);
    expect(welcomeIntroDelay('light', false)).toBe(0);
  });

  it('in dark mode waits for the traced tubes before fixing the words timing', () => {
    expect(welcomeIntroReady({ ...gate, flowPathsLoaded: false })).toBe(false);
    expect(welcomeIntroReady(gate)).toBe(true);
    expect(welcomeIntroReady({ ...gate, flowPathsLoaded: false, reducedMotion: true })).toBe(true);
    expect(welcomeIntroReady({ ...gate, flowPathsLoaded: false, theme: 'light' })).toBe(true);
    expect(welcomeIntroReady({ ...gate, signReady: false })).toBe(false);
    expect(welcomeIntroReady({ ...gate, isLoading: true })).toBe(false);
    expect(welcomeIntroReady({ ...gate, signReady: false, flowPathsLoaded: false, fallback: true })).toBe(true);
  });

  it('keeps the neon flow styles and never touches the sign from the words intro', () => {
    expect(css).toContain('animation: native-wawasan-flow-draw var(--flow-duration, 300ms) cubic-bezier(.45, 0, .25, 1) var(--flow-delay, 0ms) forwards;');
    expect(css).toContain('animation: native-wawasan-flow-out 600ms ease-out 2150ms both;');
    const introSelectors = [...css.matchAll(/([^{}]*data-intro[^{}]*)\{/g)].map(match => match[1]);
    expect(introSelectors.length).toBeGreaterThan(0);
    for (const selector of introSelectors) expect(selector).not.toMatch(/__(flow|neon|sign|board|wall|mask)/);
  });

  it('still mounts the flow over the sign', () => {
    const screen = readFileSync(path.resolve(__dirname, '../components/brand/NativeWelcomeScreen.tsx'), 'utf8');
    expect(screen).toContain('{flowOn && <NeonFlow paths={flowPaths} />}');
    expect(screen).toContain("const flowOn = theme === 'dark' && !isLoading && signReady && !reducedMotion && flowPaths !== null;");
  });
});
