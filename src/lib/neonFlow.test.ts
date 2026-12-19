import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NEON_FLOW_FADE_MS, NEON_FLOW_POWER_ON_MS, neonCore, parseNeonFlow } from './neonFlow';

const svg = readFileSync(path.join(process.cwd(), 'public/assets/brand/neon/neon_paths.svg'), 'utf8');
const css = readFileSync(path.join(process.cwd(), 'src/components/brand/NativeWelcomeScreen.css'), 'utf8');

describe('parseNeonFlow', () => {
  const flow = parseNeonFlow(svg);
  it('reads every traced tube', () => expect(flow).toHaveLength(135));
  it('lights the leaves first and the outer border last', () => {
    expect(flow[0].delay).toBe(0);
    const last = flow[flow.length - 1];
    expect(Math.max(...flow.map(p => p.delay + p.duration))).toBe(last.delay + last.duration);
    expect(last.delay + last.duration).toBeLessThanOrEqual(NEON_FLOW_FADE_MS);
  });
  it('never starts a tube before the previous group has begun', () => {
    for (let i = 1; i < flow.length; i++) expect(flow[i].delay).toBeGreaterThanOrEqual(flow[i - 1].delay - 600);
  });
  it('ignores malformed tubes', () => {
    expect(parseNeonFlow('<g id="leaves"><path d="javascript:x" data-color="#fff000"/><path d="M1,2C3,4 5,6 7,8" data-color="red"/></g>')).toEqual([]);
  });
  it('keeps the CSS timings in step with the schedule', () => {
    expect(css).toContain(`animation-delay: ${NEON_FLOW_POWER_ON_MS}ms`);
    expect(css).toContain(`ease-out ${NEON_FLOW_FADE_MS}ms both`);
  });
});

describe('dark welcome board shadow', () => {
  const splash = readFileSync(path.join(process.cwd(), 'src/components/brand/SplashScreen.tsx'), 'utf8');
  const darkBoard = (source: string, selector: RegExp) => source.match(selector)?.[1] ?? '';
  it('has no direction, because the lit sign is the only light in the room', () => {
    for (const filter of [
      darkBoard(css, /\[data-theme='dark'\] \.native-welcome__board \{[^}]*filter: ([^;]+);/),
      darkBoard(splash, /\.splash-welcome--dark \.splash-welcome__board\{filter:([^}]+)\}/),
    ]) {
      const shadows = [...filter.matchAll(/drop-shadow\(([^ ]+) ([^ ]+) /g)];
      expect(shadows.length).toBeGreaterThan(0);
      for (const [, x, y] of shadows) expect([x, y]).toEqual(['0', '0']);
    }
  });
});

describe('neonCore', () => {
  it('mixes toward white', () => expect(neonCore('#000000', 0.5)).toBe('#808080'));
});
