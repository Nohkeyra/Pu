import { C } from "../theme";

const petals = (d: string, paint: React.SVGProps<SVGPathElement>, turn = 0) =>
  new Array(8).fill(0).map((_, i) => <path key={i} d={d} {...paint} transform={`rotate(${turn + i * 45})`} />);

/** The flower that carries the showcase, after the batik in the restaurant's sign. */
export const DotShape = () => (
  <svg viewBox="-55 -55 110 110" width="100%" height="100%" style={{ overflow: "visible", display: "block" }}>
    <defs>
      <radialGradient id="dot-gold" gradientUnits="userSpaceOnUse" cx={-12} cy={-18} r={70}><stop offset="0" stopColor="#FFE3A6" /><stop offset=".46" stopColor={C.gold} /><stop offset="1" stopColor="#E97F12" /></radialGradient>
    </defs>
    {petals("M0 0C-22-20-20-46 0-60C20-46 22-20 0 0Z", { fill: "url(#dot-gold)", stroke: "#8A3D08", strokeWidth: 2.5 })}
    {petals("M0 0C-10-12-9-26 0-35C9-26 10-12 0 0Z", { fill: C.orange }, 22.5)}
    <circle r={11} fill="#FFE9BC" />
  </svg>
);
