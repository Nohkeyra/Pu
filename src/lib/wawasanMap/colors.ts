import type { StyleSpecification } from 'maplibre-gl';
import template from './style.json';

/** The colours named `@…` in style.json; each is the token `--ui-map-…` of tokens/colors.css. */
export const MAP_COLOR_NAMES = [
  'land', 'green', 'water', 'path', 'small', 'mid', 'big', 'low', 'high', 'text', 'halo', 'hall',
] as const;

export type MapColors = Record<(typeof MAP_COLOR_NAMES)[number], string>;

/**
 * Reads a computed CSS colour: `rgb()`/`rgba()` (0–255) or `color(srgb …)` (0–1), the forms
 * browsers return for resolved colours and color-mix(). The map library does not know the
 * second form, so both become `rgb()`. Null for anything else.
 */
export function toMapColor(value: string): string | null {
  const text = value.trim();
  const srgb = text.match(/^color\(\s*srgb\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)/);
  const rgb = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  const match = srgb ?? rgb;
  if (!match) return null;
  const scale = srgb ? 255 : 1;
  const channels = match.slice(1, 4).map(channel => Math.round(Math.min(255, Math.max(0, Number(channel) * scale))));
  return channels.every(Number.isFinite) ? `rgb(${channels.join(', ')})` : null;
}

export function mapStyle(colors: MapColors): StyleSpecification {
  return JSON.parse(JSON.stringify(template).replace(/"@(\w+)"/g, (_, name: keyof MapColors) => JSON.stringify(colors[name]))) as StyleSpecification;
}
