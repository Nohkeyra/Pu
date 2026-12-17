/**
 * Dark-orange rider map (owner request 2026-12-17).
 *
 * The map keeps the standard OpenStreetMap tiles. In the dark theme an SVG
 * filter tone-maps each tile by brightness into the map tokens of
 * tokens/colors.css (--ui-map-*): the pale map background becomes espresso,
 * white streets a warm brown, buildings and water a lifted surface, dark label
 * text cream; coloured major roads (warm, saturated tile colours) are painted
 * in the major-road orange on top. A colour change belongs in the tokens.
 */
export type Rgb = readonly [number, number, number];

export interface MapToneColors {
  ground: Rgb;
  block: Rgb;
  street: Rgb;
  major: Rgb;
  label: Rgb;
}

/** CSS custom properties read for each tone, in the same order as the keys. */
export const MAP_TONE_TOKENS: Record<keyof MapToneColors, string> = {
  ground: '--ui-map-ground',
  block: '--ui-map-block',
  street: '--ui-map-street',
  major: '--ui-map-major',
  label: '--ui-map-label',
};

/** Table samples across tile brightness 0..1; fine enough to split the tile
 * background (about 0.94) from white streets (1.0). */
export const MAP_TONE_SAMPLES = 41;

/**
 * Reads a computed CSS colour: `rgb()`/`rgba()` (0–255) or `color(srgb …)`
 * (0–1), the forms browsers return for resolved colours and color-mix().
 * Returns null for anything else.
 */
export function parseComputedColor(value: string): Rgb | null {
  const text = value.trim();
  const srgb = text.match(/^color\(\s*srgb\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)/);
  if (srgb) {
    const channels = srgb.slice(1, 4).map(Number);
    return channels.every(Number.isFinite) ? channels.map(channel => Math.round(Math.min(1, Math.max(0, channel)) * 255)) as unknown as Rgb : null;
  }
  const rgb = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (rgb) {
    const channels = rgb.slice(1, 4).map(Number);
    return channels.every(Number.isFinite) ? channels.map(channel => Math.round(Math.min(255, Math.max(0, channel)))) as unknown as Rgb : null;
  }
  return null;
}

const mix = (from: Rgb, to: Rgb, amount: number): Rgb =>
  [0, 1, 2].map(index => from[index] + (to[index] - from[index]) * amount) as unknown as Rgb;

/** Brightness stops, 0 = black tile ink, 1 = white streets. */
function toneStops(colors: MapToneColors): [number, Rgb][] {
  return [
    [0, colors.label],
    [0.35, colors.label],
    [0.6, colors.street],
    [0.8, colors.block],
    [0.9, colors.block],
    [0.925, colors.ground], // OSM land #F2EFE9 is about 0.94
    [0.96, colors.ground],
    [1, colors.street],
  ];
}

/** The colour a tile pixel of the given brightness (0..1) becomes. */
export function toneAt(colors: MapToneColors, brightness: number): Rgb {
  const stops = toneStops(colors);
  const value = Math.min(1, Math.max(0, brightness));
  for (let index = 1; index < stops.length; index++) {
    const [end, endColor] = stops[index];
    if (value <= end) {
      const [start, startColor] = stops[index - 1];
      return mix(startColor, endColor, end > start ? (value - start) / (end - start) : 1);
    }
  }
  return stops[stops.length - 1][1];
}

/** feFuncR/G/B tableValues and the major-road overlay matrix for the filter. */
export function mapToneFilter(colors: MapToneColors) {
  const samples = Array.from({ length: MAP_TONE_SAMPLES }, (_, index) => toneAt(colors, index / (MAP_TONE_SAMPLES - 1)));
  const table = (channel: 0 | 1 | 2) => samples.map(color => (color[channel] / 255).toFixed(3)).join(' ');
  const [r, g, b] = colors.major.map(channel => (channel / 255).toFixed(3));
  return {
    red: table(0),
    green: table(1),
    blue: table(2),
    // Alpha = 3R − 1.5G − 1.5B − 0.2: high for OSM's pink, salmon and amber
    // road casings; zero for the background, buildings, parks, water and labels.
    majorOverlay: `0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${b}  3 -1.5 -1.5 0 -0.2`,
  };
}
