/**
 * Neon "flow" for the APK welcome screen: light travels along each traced tube
 * of public/assets/brand/neon/neon_paths.svg, in the sign's lighting order,
 * before the sign plate powers on. Pure data; NeonFlow.tsx draws it.
 */

export interface NeonFlowPath {
  d: string;
  color: string;
  /** Start time in ms from the moment the flow begins. */
  delay: number;
  /** Time in ms for the light to run the whole tube. */
  duration: number;
}

/** Maps neon_paths.svg (1088×915) onto the 960×960 welcome sign plate (fitted: 93% of tube pixels within 2 px). */
export const NEON_FLOW_TRANSFORM = 'matrix(0.815 0 0 0.8109 41.13 84.82)';

/** Group order and timing (ms): [start, end of the last tube, time per tube]. */
const SCHEDULE: Record<string, [number, number, number]> = {
  leaves: [0, 520, 260],
  badge: [260, 820, 220],
  coconut: [560, 860, 240],
  restoran: [760, 1220, 260],
  wawasan: [1000, 1520, 300],
  est: [1360, 1560, 160],
  ribbon: [1420, 1740, 320],
  border: [1500, 2100, 600],
};

/** When the sign plate powers on: as the border finishes its run. */
export const NEON_FLOW_POWER_ON_MS = 1700;
/** When the flow overlay starts fading out, after the plate is lit. */
export const NEON_FLOW_FADE_MS = 2150;

const PATH_DATA = /^M[\d.,\sMCZ-]+$/;
const HEX = /^#[0-9a-f]{6}$/i;

/** Reads the traced tubes, grouped by their <g id>, and gives each its start time and duration. */
export function parseNeonFlow(svg: string): NeonFlowPath[] {
  const out: NeonFlowPath[] = [];
  for (const group of svg.matchAll(/<g id="([a-z]+)"[^>]*>([\s\S]*?)<\/g>/g)) {
    const timing = SCHEDULE[group[1]];
    if (!timing) continue;
    const tubes = [...group[2].matchAll(/<path ([^>]*?)\/>/g)]
      .map(([, attrs]) => ({
        d: attrs.match(/(?:^|\s)d="([^"]*)"/)?.[1] ?? '',
        color: attrs.match(/(?:^|\s)data-color="([^"]*)"/)?.[1] ?? '',
      }))
      .filter(t => PATH_DATA.test(t.d) && HEX.test(t.color));
    const [start, end, duration] = timing;
    const span = Math.max(0, end - start - duration);
    tubes.forEach((tube, i) => {
      out.push({ ...tube, duration, delay: Math.round(start + (tubes.length > 1 ? (span * i) / (tubes.length - 1) : 0)) });
    });
  }
  return out;
}

/** Mixes a #rrggbb colour toward white for the bright core of a tube. */
export function neonCore(hex: string, amount = 0.55): string {
  const n = parseInt(hex.slice(1), 16);
  return '#' + [16, 8, 0].map(s => Math.round(((n >> s) & 255) + (255 - ((n >> s) & 255)) * amount).toString(16).padStart(2, '0')).join('');
}
