import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAP_COLOR_NAMES, mapStyle, toMapColor, type MapColors } from './colors';

const style = readFileSync(resolve(import.meta.dirname, './style.json'), 'utf8');
const tokens = readFileSync(resolve(import.meta.dirname, '../../../tokens/colors.css'), 'utf8');

describe('map colours', () => {
  it('has a light and a dark token for every colour of the style', () => {
    const named = new Set([...style.matchAll(/"@(\w+)"/g)].map(match => match[1]));
    expect([...named].sort()).toEqual([...MAP_COLOR_NAMES].sort());
    for (const name of MAP_COLOR_NAMES) expect(tokens.match(new RegExp(`--ui-map-${name}:`, 'g'))).toHaveLength(2);
  });

  it('sets the dark colours after the daylight ones, or daylight wins in the dark theme', () => {
    expect(tokens.indexOf('--ui-map-land: var(--ui-espresso)')).toBeGreaterThan(tokens.indexOf('--ui-map-land: #F6EFE3'));
  });

  it('turns browser colour forms into one the map library reads', () => {
    expect(toMapColor('rgb(33, 26, 25)')).toBe('rgb(33, 26, 25)');
    expect(toMapColor('color(srgb 1 0.5 0)')).toBe('rgb(255, 128, 0)');
    expect(toMapColor('not a colour')).toBeNull();
  });

  it('fills every placeholder', () => {
    const colors = Object.fromEntries(MAP_COLOR_NAMES.map(name => [name, 'rgb(1, 2, 3)'])) as MapColors;
    expect(JSON.stringify(mapStyle(colors))).not.toContain('"@');
  });

  it('draws buildings by their real shapes and heights', () => {
    const colors = Object.fromEntries(MAP_COLOR_NAMES.map(name => [name, 'rgb(1, 2, 3)'])) as MapColors;
    const buildings = mapStyle(colors).layers.find(layer => layer.id === 'buildings');
    expect(JSON.stringify(buildings)).toContain('hide_3d');
    expect(JSON.stringify(buildings)).not.toContain('"max"');
  });
});
