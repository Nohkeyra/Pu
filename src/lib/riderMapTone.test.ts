import { describe, expect, it } from 'vitest';
import { MAP_TONE_SAMPLES, mapToneFilter, parseComputedColor, toneAt, type MapToneColors } from './riderMapTone';

const colors: MapToneColors = {
  ground: [33, 26, 25],
  block: [65, 41, 37],
  street: [102, 46, 36],
  major: [232, 61, 32],
  label: [255, 248, 236],
};
const brightness = ([r, g, b]: [number, number, number]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const overlayAlpha = ([r, g, b]: [number, number, number]) => (3 * r - 1.5 * g - 1.5 * b) / 255 - 0.2;
const near = (actual: readonly number[], expected: readonly number[]) =>
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 0));

describe('parseComputedColor', () => {
  it('reads rgb(), rgba() and color(srgb) forms', () => {
    expect(parseComputedColor('rgb(33, 26, 25)')).toEqual([33, 26, 25]);
    expect(parseComputedColor('rgba(255, 248, 236, 0.5)')).toEqual([255, 248, 236]);
    expect(parseComputedColor('color(srgb 0.129 0.102 0.098)')).toEqual([33, 26, 25]);
  });

  it('refuses values it cannot read', () => {
    expect(parseComputedColor('')).toBeNull();
    expect(parseComputedColor('var(--ui-canvas)')).toBeNull();
    expect(parseComputedColor('color(display-p3 1 0 0)')).toBeNull();
  });
});

describe('dark rider map tones', () => {
  it('turns the pale map background into the espresso ground and streets into warm brown', () => {
    near(toneAt(colors, brightness([242, 239, 233])), colors.ground); // OSM land #F2EFE9
    near(toneAt(colors, 1), colors.street); // white streets
  });

  it('keeps streets visibly lighter than the ground they cross', () => {
    expect(brightness(toneAt(colors, 1) as [number, number, number])).toBeGreaterThan(brightness(toneAt(colors, 0.94) as [number, number, number]) + 0.04);
  });

  it('turns dark label text cream so place names stay readable', () => {
    near(toneAt(colors, brightness([51, 51, 51])), colors.label); // OSM label ink #333
  });

  it('lifts buildings above the ground', () => {
    near(toneAt(colors, brightness([217, 208, 201])), colors.block); // OSM building #D9D0C9
  });

  it('paints coloured major roads orange and leaves land, buildings, parks, water and labels alone', () => {
    for (const road of [[232, 146, 162], [249, 178, 156], [252, 214, 164]] as [number, number, number][]) {
      expect(overlayAlpha(road)).toBeGreaterThan(0.5); // motorway, trunk, primary
    }
    for (const area of [[242, 239, 233], [217, 208, 201], [205, 235, 176], [170, 211, 223], [255, 255, 255], [51, 51, 51]] as [number, number, number][]) {
      expect(overlayAlpha(area)).toBeLessThanOrEqual(0);
    }
  });

  it('builds filter tables from the token colours', () => {
    const filter = mapToneFilter(colors);
    for (const table of [filter.red, filter.green, filter.blue]) expect(table.split(' ')).toHaveLength(MAP_TONE_SAMPLES);
    expect(filter.red.split(' ')[0]).toBe('1.000');
    expect(filter.majorOverlay).toBe('0 0 0 0 0.910  0 0 0 0 0.239  0 0 0 0 0.125  3 -1.5 -1.5 0 -0.2');
  });
});
