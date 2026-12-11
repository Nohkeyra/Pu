#!/usr/bin/env node
// Builds the app's neon logo variants from the traced tube centrelines in
// public/assets/brand/neon/neon_paths.svg (owner-approved neon brand logo, 2026-12-12). Doubled-back strands
// and the duplicate letter counters were removed from that source on 2026-12-12.
// Run: node scripts/build-neon-logo.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = readFileSync(path.join(root, 'public/assets/brand/neon/neon_paths.svg'), 'utf8');
const outDir = path.join(root, 'public/assets/brand/neon');
const viewBox = src.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 1088 915';

const attr = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
const tubes = [...src.matchAll(/<path ([^>]*?)\/>/g)].map(([, a]) => ({
  id: attr(a, 'id') ?? '', d: attr(a, 'd') ?? '', color: attr(a, 'data-color') ?? '#ffffff',
}));
if (!tubes.length || tubes.some(t => !/^M[\d.,\sMCZ-]+$/.test(t.d))) throw new Error('Unexpected path data in neon_paths.svg');

const mix = (hex, amount, to) => {
  const n = parseInt(hex.slice(1), 16);
  return '#' + [16, 8, 0].map(s => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * amount).toString(16).padStart(2, '0')).join('');
};
// Colours were sampled from the photo's glow, so they run dull. Real neon gas and
// coated tubes glow saturated: lift saturation and keep lightness in the neon band.
function neonColour(hex) {
  const n = parseInt(hex.slice(1), 16);
  let [r, g, b] = [16, 8, 0].map(s => ((n >> s) & 255) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const l0 = (max + min) / 2, s0 = d ? d / (1 - Math.abs(2 * l0 - 1)) : 0;
  // Pale tubes (cream lettering, border) stay warm white; colours get full neon saturation.
  const white = l0 > 0.68;
  const s = white ? 0.75 : Math.min(1, Math.max(s0 * 1.35, 0.85));
  const l = white ? 0.86 : Math.min(0.62, Math.max(l0, 0.52));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}
// The mark drops the star lattice and "Est. 1986": both turn to noise below ~64 px.
const isFine = t => t.id.startsWith('pattern') || t.id.startsWith('est');
// Room for the glow around the outer border.
const PAD = 40;
const [vx, vy, vw, vh] = viewBox.split(/\s+/).map(Number);
const paddedViewBox = `${vx - PAD} ${vy - PAD} ${vw + PAD * 2} ${vh + PAD * 2}`;

/**
 * A lit neon sign, built outward from each tube's centreline: a wide soft bloom on
 * the wall, a tighter halo, the coloured glass, the bright gas inside it and a
 * near-white hot core. No mounts or clips. Widths are in viewBox units; the mark
 * is drawn at about 40 px, so its tubes are thicker.
 */
function build({ mark }) {
  const list = (mark ? tubes.filter(t => !isFine(t)) : tubes).map(t => ({ ...t, neon: neonColour(t.color) }));
  const k = mark ? 2.3 : 1;
  const paths = colourOf => list.map(t => `<path d="${t.d}" stroke="${colourOf(t)}"/>`).join('');
  const layer = (width, colourOf, extra = '') => `<g stroke-width="${+(width * k).toFixed(1)}"${extra}>${paths(colourOf)}</g>`;
  const defs = `<defs>`
    + `<filter id="bloom" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${18 * k}"/></filter>`
    + `<filter id="halo" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${5 * k}"/></filter>`
    + `<filter id="soft"><feGaussianBlur stdDeviation="${0.6 * k}"/></filter>`
    + `</defs>`;
  const layers =
    layer(26, t => t.neon, ` opacity="${mark ? 0.22 : 0.42}" filter="url(#bloom)"`)
    + layer(14, t => t.neon, ` opacity="${mark ? 0.6 : 0.85}" filter="url(#halo)"`)
    + layer(8, t => mix(t.neon, 0.12, 0))
    + layer(5, t => mix(t.neon, 0.45, 255), ` filter="url(#soft)"`)
    + layer(1.9, () => '#fffaf0', ` opacity="0.95"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${paddedViewBox}" role="img" aria-label="Restoran Wawasan">${defs}<g fill="none" stroke-linecap="round" stroke-linejoin="round">${layers}</g></svg>\n`;
}

mkdirSync(outDir, { recursive: true });
// Dark theme only: the light theme keeps the original logo (owner decision 2026-12-12).
for (const mark of [false, true]) {
  const name = `wawasan_neon_${mark ? 'mark' : 'full'}_dark.svg`;
  writeFileSync(path.join(outDir, name), build({ mark }));
  console.log(name);
}
