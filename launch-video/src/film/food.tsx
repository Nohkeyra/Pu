import type { ReactNode } from "react";
import { C, LINE } from "../theme";

/** Nasi lemak ayam goreng, redrawn as flat vector parts. Each part is centred on 0,0. */
const o = { stroke: C.ink, strokeWidth: LINE, strokeLinejoin: "round", strokeLinecap: "round" } as const;

const Plate = () => (
  <g {...o}>
    <ellipse cy={34} rx={350} ry={128} fill={C.sand} />
    <ellipse cy={10} rx={350} ry={128} fill={C.white} />
    <ellipse cy={6} rx={290} ry={98} fill={C.cream} />
    <path d="M-285 8 L-215 -72 L-60 -98 L130 -92 L262 -46 L282 22 L190 78 L10 100 L-180 82Z" fill={C.green} />
    <path d="M-285 8 Q0 -30 282 22 M-180 -12 L-215 -72 M-60 -20 L-60 -98 M70 -16 L130 -92 M170 -4 L262 -46
      M-180 -4 L-180 82 M-40 -12 L10 100 M110 -8 L190 78" fill="none" stroke={C.greenDeep} />
  </g>
);

const GRAINS = [[-70, -40], [-30, -78], [20, -50], [62, -70], [88, -20], [-100, 8], [-48, 2], [4, -8], [50, 10],
  [110, 28], [-82, 46], [-20, 42], [30, 48], [-8, -108], [76, 52], [-118, 44]];
const Rice = () => (
  <g {...o}>
    <path d="M0 -118 L-26 -196 Q6 -176 16 -120 M10 -118 L52 -184 Q58 -148 24 -112" fill={C.leaf} />
    <path d="M-150 70 C-158 -60 -84 -128 0 -128 C84 -128 158 -60 150 70 Q0 112 -150 70Z" fill={C.white} />
    <path d="M150 70 C158 -60 84 -128 20 -128 C104 -84 116 10 84 88 Q120 82 150 70Z" fill={C.sand} stroke="none" opacity={0.55} />
    {GRAINS.map(([x, y], i) => (
      <path key={i} d="M-8 0 L8 0" transform={`translate(${x} ${y}) rotate(${i * 47})`} stroke={C.border} strokeWidth={4} opacity={0.55} />
    ))}
    <path d="M-150 70 C-158 -60 -84 -128 0 -128 C84 -128 158 -60 150 70 Q0 112 -150 70Z" fill="none" />
  </g>
);

const Chicken = () => (
  <g {...o} transform="rotate(-24)">
    <path d="M74 -22 L138 -30 C142 -54 176 -52 172 -28 C194 -18 184 14 160 8 C150 30 126 22 130 4 L78 22Z" fill={C.cream} />
    <path d="M96 -36 C70 -88 -20 -98 -72 -62 C-128 -24 -120 54 -62 78 C0 100 66 72 100 32 C112 10 110 -14 96 -36Z" fill={C.crust} />
    <path d="M-62 78 C0 100 66 72 100 32 C110 14 110 -8 100 -28 C84 30 0 62 -94 48 Q-82 70 -62 78Z" fill={C.brown} stroke="none" opacity={0.55} />
    <path d="M-60 -24 q14 -18 30 -6 M-20 20 q16 -16 32 0 M20 -46 q14 -14 28 0 M-76 22 q12 -12 24 0 M48 0 q12 -12 24 0" fill="none" stroke={C.brown} />
    <path d="M96 -36 C70 -88 -20 -98 -72 -62 C-128 -24 -120 54 -62 78 C0 100 66 72 100 32 C112 10 110 -14 96 -36Z" fill="none" />
  </g>
);

const Sambal = () => (
  <g {...o}>
    <path d="M-120 20 C-128 -18 -84 -30 -66 -44 C-34 -68 -4 -50 22 -54 C64 -60 74 -28 100 -18 C134 -2 118 38 82 42 C40 62 -20 52 -56 54 C-92 56 -116 44 -120 20Z" fill={C.orange} />
    <path d="M-66 8 q22 -24 48 -8 M10 -24 q24 -12 40 8 M-8 28 q28 -18 56 -4" fill="none" stroke={C.orangeDeep} strokeWidth={9} />
    <circle cx={-34} cy={-26} r={6} fill={C.gold} stroke="none" /><circle cx={66} cy={6} r={6} fill={C.gold} stroke="none" />
  </g>
);

const Bilis = () => (
  <g {...o}>
    {[[-74, 8, -28], [-36, -18, 18], [0, 14, -12], [38, -16, 32], [78, 10, -20], [6, -40, 6]].map(([x, y, r], i) => (
      <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
        <path d="M-46 0 Q-10 -20 34 -4 L52 -14 L48 10 L34 4 Q-10 18 -46 0Z" fill={i % 2 ? C.goldDeep : C.sand} />
        <circle cx={-30} cy={-3} r={3} fill={C.ink} stroke="none" />
      </g>
    ))}
  </g>
);

const Kacang = () => (
  <g {...o}>
    {[[-66, 10, 20], [-30, -18, -30], [-8, 20, 10], [28, -12, 40], [58, 16, -18], [86, -14, 24]].map(([x, y, r], i) => (
      <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
        <ellipse rx={27} ry={19} fill={C.brown} /><path d="M-12 -6 Q0 -13 12 -8" fill="none" stroke={C.sand} />
      </g>
    ))}
  </g>
);

const Timun = () => (
  <g {...o}>
    {[[-82, 10], [0, -10], [82, 10]].map(([x, y]) => (
      <g key={x} transform={`translate(${x} ${y})`}>
        <circle r={56} fill={C.leaf} /><circle r={43} fill="#D8EBB5" stroke="none" />
        {[0, 60, 120, 180, 240, 300].map((r) => <ellipse key={r} cy={-20} rx={4} ry={9} fill={C.leaf} stroke="none" transform={`rotate(${r})`} />)}
      </g>
    ))}
  </g>
);

const Telur = () => (
  <g {...o} transform="rotate(-10)">
    <path d="M-78 6 C-78 -46 -26 -66 14 -58 C62 -50 84 -16 78 16 C70 54 24 66 -14 60 C-54 54 -78 36 -78 6Z" fill={C.white} />
    <circle cx={6} cy={2} r={33} fill={C.gold} /><path d="M-12 -8 Q-4 -20 10 -18" fill="none" stroke={C.cream} strokeWidth={6} />
  </g>
);

export interface Layer {
  id: string; art: ReactNode; bm: string; en: string;
  /** Beat after the scene's first beat on which it lands. */
  land: number;
  /** Moves the label clear of its neighbours. */
  labelY?: number;
  /** Place in the exploded stack (screen px) and on the plate (px from the plate's centre). */
  x: number; y: number; onPlate: [number, number, number];
}

export const PLATE = { art: <Plate />, explodedY: 1500, servedY: 960, servedScale: 1.32 };

/** In painting order: what stands at the back of the plate comes first. */
export const LAYERS: Layer[] = [
  { id: "timun", art: <Timun />, bm: "Timun", en: "Cucumber", land: 5, x: 600, y: 680, onPlate: [-205, -52, 0.8] },
  { id: "nasi", art: <Rice />, bm: "Nasi santan", en: "Coconut rice", land: 0, labelY: -52, x: 470, y: 1390, onPlate: [-10, -66, 0.95] },
  { id: "ayam", art: <Chicken />, bm: "Ayam goreng", en: "Fried chicken", land: 1, x: 620, y: 1180, onPlate: [185, -44, 0.92] },
  { id: "telur", art: <Telur />, bm: "Telur", en: "Egg", land: 6, x: 460, y: 570, onPlate: [-165, 2, 0.72] },
  { id: "bilis", art: <Bilis />, bm: "Ikan bilis", en: "Anchovies", land: 3, x: 610, y: 905, onPlate: [-120, 52, 0.78] },
  { id: "kacang", art: <Kacang />, bm: "Kacang", en: "Peanuts", land: 4, x: 460, y: 800, onPlate: [-6, 66, 0.72] },
  { id: "sambal", art: <Sambal />, bm: "Sambal tumis", en: "Chilli sambal", land: 2, labelY: -28, x: 460, y: 1030, onPlate: [118, 52, 0.78] },
];
