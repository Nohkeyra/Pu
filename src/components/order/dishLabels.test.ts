import { describe, expect, it } from 'vitest';
import { placeLabels } from './dishLabels';

const size = { width: 60, height: 14 };

describe('placeLabels', () => {
  it('keeps each side in one column, inside the stage, without names touching', () => {
    const anchors = [{ x: 90, y: 40, half: 20 }, { x: 250, y: 42, half: 20 }, { x: 90, y: 44, half: 20 }, { x: 171, y: 300, half: 60 }, { x: 171, y: 322, half: 60 }];
    const places = placeLabels(anchors, anchors.map(() => size), 342, 327);
    expect(places.filter(place => place.side < 0).every(place => place.left === 6)).toBe(true);
    expect(places.filter(place => place.side > 0).every(place => place.left + size.width === 336)).toBe(true);
    for (const side of [-1, 1]) {
      const tops = places.filter(place => place.side === side).map(place => place.top).sort((a, b) => a - b);
      for (let i = 1; i < tops.length; i += 1) expect(tops[i] - tops[i - 1]).toBeGreaterThanOrEqual(size.height + 3);
      expect(tops[0]).toBeGreaterThanOrEqual(6);
      expect(tops[tops.length - 1] + size.height).toBeLessThanOrEqual(321);
    }
  });

  it('runs a line from the name to the near edge of its part', () => {
    const [place] = placeLabels([{ x: 120, y: 100, half: 20 }], [size], 342, 327);
    expect(place.line[0]).toEqual([70, 100]);
    expect(place.line[place.line.length - 1]).toEqual([108, 100]);
  });
});
