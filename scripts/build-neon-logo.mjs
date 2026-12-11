#!/usr/bin/env node
// Builds the app's neon logo variants from the traced tube centrelines in
// public/assets/brand/neon/neon_paths.svg (owner-approved neon brand logo, 2026-12-12).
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
if (!tubes.length || tubes.some(t => !/^M[\d.,\sCZ-]+$/.test(t.d))) throw new Error('Unexpected path data in neon_paths.svg');

const mix = (hex, amount, to) => {
  const n = parseInt(hex.slice(1), 16);
  return '#' + [16, 8, 0].map(s => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * amount).toString(16).padStart(2, '0')).join('');
};
// The mark drops the star lattice and "Est. 1986": both turn to noise below ~64 px.
const isFine = t => t.id.startsWith('pattern') || t.id.startsWith('est');

function build({ mark, light }) {
  const list = mark ? tubes.filter(t => !isFine(t)) : tubes;
  const layer = (width, colorOf, extra = '') => `<g stroke-width="${width}"${extra}>${list.map(t => `<path d="${t.d}" stroke="${colorOf(t.color)}"/>`).join('')}</g>`;
  const w = mark ? { glow: 34, tube: light ? 20 : 18, core: 8, blur: 14 } : { glow: 12, tube: light ? 10 : 6, core: 2.6, blur: 7 };
  const layers = light
    ? layer(w.tube, c => mix(c, mark ? 0.35 : 0.45, 0))
    : layer(w.glow, c => c, ` opacity="${mark ? 0.85 : 0.8}" filter="url(#g)"`) + layer(w.tube, c => c) + layer(w.core, c => mix(c, mark ? 0.5 : 0.55, 255));
  const defs = light ? '' : `<defs><filter id="g" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${w.blur}"/></filter></defs>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="Restoran Wawasan">${defs}<g fill="none" stroke-linecap="round" stroke-linejoin="round">${layers}</g></svg>\n`;
}

mkdirSync(outDir, { recursive: true });
// Dark theme only: the light theme keeps the original logo (owner decision 2026-12-12).
for (const mark of [false, true]) {
  const name = `wawasan_neon_${mark ? 'mark' : 'full'}_dark.svg`;
  writeFileSync(path.join(outDir, name), build({ mark, light: false }));
  console.log(name);
}
