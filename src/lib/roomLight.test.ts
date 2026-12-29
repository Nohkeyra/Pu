import { describe, expect, it } from 'vitest';
import { ROOM_LIGHT_LAYERS, roomLightGradient } from './roomLight';

describe('the night room light', () => {
  it.each(ROOM_LIGHT_LAYERS)('$name is brightest at the sign, only fades, and ends at nothing', layer => {
    const gradient = roomLightGradient(layer, 206, 340, 247);
    expect(gradient).toContain('circle at 206px 340px');
    const stops = [...gradient.matchAll(/, ([\d.]+)\) (\d+)px/g)].map(match => ({ alpha: Number(match[1]), at: Number(match[2]) }));
    expect(stops[0]).toEqual({ alpha: layer.peak, at: 0 });
    expect(stops.at(-1)).toEqual({ alpha: 0, at: Math.round(layer.reach * 247) });
    for (let i = 1; i < stops.length; i++) expect(stops[i].alpha).toBeLessThan(stops[i - 1].alpha);
  });
});
