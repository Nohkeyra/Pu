import { Img, interpolate, staticFile } from "remotion";
import { EASE } from "../theme";
import { FPS, go, useFilm, wave } from "./motion";
import { NEON_TRANSFORM, NEON_TUBES } from "./neonTubes";

/** A neon tube striking: two stutters, then steady. */
const strike = (f: number, at: number) =>
  interpolate(f - at, [-4, -3, -2, 0, 2, 3, 6, 18], [0.1, 0.5, 0.16, 1.5, 0.6, 1.25, 1.1, 1], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });

const core = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[16, 8, 0].map((s) => Math.round(((n >> s) & 255) * 0.45 + 255 * 0.55)).join(",")})`;
};

/** Light running through every traced tube in the sign's own order, as on the app's welcome screen. */
const Tubes = ({ from, to }: { from: number; to: number }) => {
  const f = useFilm();
  // The app's run takes 2.1 s; here it is stretched to end exactly on the beat.
  const pace = (to - from) / FPS / 2.1;
  const run = (delay: number, length: number) => go(f, from + (delay / 1000) * pace * FPS, (length / 1000) * pace * FPS + 2, EASE.inOut);
  const layer = (width: number, color: (hex: string) => string, style?: React.CSSProperties) => (
    <g strokeWidth={width} style={style}>
      {NEON_TUBES.map((tube, i) => {
        const t = run(tube.delay, tube.duration);
        return t <= 0 ? null : <path key={i} d={tube.d} stroke={color(tube.color)} pathLength={1} strokeDasharray="1 2" strokeDashoffset={1 - t} />;
      })}
    </g>
  );
  return (
    <svg viewBox="0 0 960 960" style={{ position: "absolute", width: "100%", height: "100%", overflow: "visible", opacity: 1 - go(f, to, 14) }}>
      <g transform={NEON_TRANSFORM} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {layer(17, (c) => c, { filter: "blur(11px)", opacity: 0.95 })}
        {layer(6, (c) => c)}
        {layer(2.4, core)}
      </g>
    </svg>
  );
};

/** The restaurant's own neon sign, artwork untouched; only its light changes. `draw` = frame the tubes start to run. */
export const Sign = ({ at, draw, x = 540, y, size, swell = 0 }: { at: number; draw?: number; x?: number; y: number; size: number; swell?: number }) => {
  const f = useFilm();
  const on = strike(f, at);
  const hum = 1 + 0.02 * wave(f, 1.7) + 0.05 * swell;
  return (
    <div style={{ position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size, transform: `scale(${1 + 0.012 * swell + 0.05 * go(f, at, 160)})` }}>
      <div style={{
        position: "absolute", inset: -size * 0.45, opacity: 0.75 * on * hum,
        background: "radial-gradient(circle, rgba(255,130,30,.5), rgba(220,80,20,.18) 42%, transparent 68%)",
      }} />
      <Img src={staticFile("brand/neon-sign.webp")} style={{
        position: "absolute", width: "100%", height: "100%", opacity: draw === undefined ? go(f, at - 40, 30) : go(f, draw + 5, 24),
        filter: `brightness(${0.94 * on * hum}) saturate(${0.5 + 0.5 * Math.min(1, on)})`,
        maskImage: "radial-gradient(ellipse 50% 46% at 50% 48%, #000 80%, transparent 100%)",
      }} />
      {draw === undefined ? null : <Tubes from={draw} to={at} />}
    </div>
  );
};
