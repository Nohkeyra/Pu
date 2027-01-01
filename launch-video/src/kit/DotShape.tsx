import { getInputProps } from "remotion";
import { C } from "../theme";

const LOOK = (getInputProps() as { look?: string }).look ?? "ball";
const around = (n: number, draw: (i: number) => React.ReactNode, turn = 0) =>
  new Array(n).fill(0).map((_, i) => <g key={i} transform={`rotate(${turn + (i * 360) / n})`}>{draw(i)}</g>);
const five = (r: number) => new Array(10).fill(0).map((_, i) => {
  const [a, d] = [(i * Math.PI) / 5, i % 2 ? r * 0.52 : r];
  return `${(Math.sin(a) * d).toFixed(1)},${(-Math.cos(a) * d).toFixed(1)}`;
}).join(" ");

/** What the dot looks like, inside a box of 100. */
export const DotShape = () => (
  <svg viewBox="-50 -50 100 100" width="100%" height="100%" style={{ overflow: "visible", display: "block" }}>
    <defs>
      <radialGradient id="dot-gold" gradientUnits="userSpaceOnUse" cx={-12} cy={-18} r={70}><stop offset="0" stopColor="#FFE3A6" /><stop offset=".46" stopColor={C.gold} /><stop offset="1" stopColor="#E97F12" /></radialGradient>
    </defs>
    {LOOK === "ball" ? <circle r={50} fill="url(#dot-gold)" /> : null}
    {LOOK === "lawang" ? <>
      {around(8, () => <>
        <path d="M0-6C-15-20-13-42 0-62C13-42 15-20 0-6Z" fill="url(#dot-gold)" stroke="#8A3D08" strokeWidth={2.5} strokeLinejoin="round" />
        <path d="M0-14C-6-24-6-38 0-50C6-38 6-24 0-14Z" fill="#A34A0C" /><ellipse cy={-30} rx={4} ry={7} fill="#FFE9BC" />
      </>)}
      <circle r={9} fill={C.gold} stroke="#8A3D08" strokeWidth={2.5} />
    </> : null}
    {LOOK === "batik" ? <>
      {around(8, () => <path d="M0 0C-22-20-20-46 0-60C20-46 22-20 0 0Z" fill="url(#dot-gold)" stroke="#8A3D08" strokeWidth={2.5} />)}
      {around(8, () => <path d="M0 0C-10-12-9-26 0-35C9-26 10-12 0 0Z" fill={C.orange} />, 22.5)}
      <circle r={11} fill="#FFE9BC" />
    </> : null}
    {LOOK === "drop" ? <><path d="M0-66C10-40 44-16 44 14A44 44 0 0 1-44 14C-44-16-10-40 0-66Z" fill="url(#dot-gold)" /><path d="M-27 16A27 27 0 0 0-8 41" fill="none" stroke="#FFF3D6" strokeWidth={8} strokeLinecap="round" /></> : null}
    {LOOK === "star" ? <polygon points={five(56)} fill="url(#dot-gold)" stroke="url(#dot-gold)" strokeWidth={14} strokeLinejoin="round" /> : null}
  </svg>
);
