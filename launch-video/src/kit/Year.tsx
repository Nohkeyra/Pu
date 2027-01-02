import { random } from "remotion";
import { C, EASE, FONT } from "../theme";
import { go, mix, useFilm } from "./motion";

const CELL = 246;
const TALL = 430;

/** Breaks a clean stroke up into chalk. */
const Chalk = () => (
  <filter id="chalk" filterUnits="userSpaceOnUse" x={-80} y={-40} width={1150} height={560}>
    <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={2} seed={4} result="bend" />
    <feDisplacementMap in="SourceGraphic" in2="bend" scale={11} result="rough" />
    <feTurbulence type="fractalNoise" baseFrequency="0.55 0.75" numOctaves={2} seed={9} />
    <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -7 4.9" result="grain" />
    <feComposite in="rough" in2="grain" operator="in" />
  </filter>
);

const Stroke = ({ d, t, color, width }: { d: string; t: number; color: string; width: number }) =>
  t <= 0 ? null : <path d={d} pathLength={1} strokeDasharray="1 2" strokeDashoffset={1 - t} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill="none" filter="url(#chalk)" />;

const SCRIBBLE = "M2 128 L238 66 L10 196 L246 138 L0 262 L244 216 L8 326 L240 286 L30 382 L226 350";
const BAR = "M22 92 C86 78 158 90 226 80";
const LEG = "M226 80 C182 168 138 262 112 372";
const LINE = "M46 452 C260 428 520 446 944 424";

/** How far the flight through the 0 has come: the 0 stands at `x` and is `z` times its size. */
const ZOOM = 24;
export const throughZero = (f: number, from: number, over: number) => {
  const t = go(f, from, over, EASE.drift);
  return { t, x: mix(540 - CELL / 2, 540, t), z: ZOOM ** t, inside: ZOOM ** (t - 1) };
};

/** Picks up where the teaser stopped ("Coming soon 2027"), in the teaser's own chalk: the 6 is scribbled out on `cross`,
 *  wiped off, and a 7 is written by hand whose last stroke lands on `at`. An underline follows on `under`. From `leave` the camera flies through the 0, which dims as it grows so that it never glares. */
export const Year = ({ cross, at, under, leave, over, soon = true }: { cross: number; at: number; under: number; leave: number; over: number; /** the words over 2026 */ soon?: boolean }) => {
  const f = useFilm();
  const steady = (t: number) => t;
  const wipe = go(f, cross + 3, 6, EASE.inOut);
  const lit = go(f, at - 2, 8);
  const { t: away, x, z } = throughZero(f, leave, over);
  const rest = 1 - go(f, leave + over * 0.18, over * 0.36, EASE.drift);
  if (away >= 1) return null;
  const digit = (d: number) => <div style={{ width: CELL, height: TALL, lineHeight: `${TALL}px`, textAlign: "center" }}>{d}</div>;
  const label = (text: string, show: number, color: string) => (
    <div style={{ position: "absolute", left: 0, right: 0, top: -74, textAlign: "center", fontSize: 54, fontWeight: 700, letterSpacing: 20, textIndent: 20, lineHeight: 1, color, opacity: show * rest, transform: `translateY(${(1 - show) * 26}px)` }}>{text}</div>
  );
  return (
    <div style={{
      position: "absolute", left: 540 - CELL * 2, top: 745, width: CELL * 4, display: "flex", fontFamily: FONT.ui, fontWeight: 800, fontSize: 420, fontVariantNumeric: "tabular-nums",
      color: C.cream, transformOrigin: `${CELL * 1.5}px ${TALL / 2}px`,
      transform: `translateX(${x - 540 + CELL / 2}px) scale(${mix(0.94, 1, go(f, 0, leave, EASE.inOut)) * z})`,
      textShadow: z > 4 ? undefined : `0 0 ${(70 * lit) / z}px rgba(255,150,40,${0.75 * lit * (1 - away)})`,
    }}>
      {soon ? label("COMING SOON", 1 - go(f, at - 8, 7, EASE.in), C.cream) : null}
      {label("OUT NOW", go(f, at + 1, 10), C.gold)}
      <div style={{ opacity: rest }}>{digit(2)}</div><div style={{ opacity: Math.min(1, (1.25 / z) ** 1.15) }}>{digit(0)}</div><div style={{ opacity: rest }}>{digit(2)}</div>
      {rest <= 0 ? null : <div style={{ position: "relative", width: CELL, height: TALL, opacity: rest }}>
        {/* what the duster leaves behind */}
        <div style={{ position: "absolute", opacity: 0.1 * wipe, filter: "blur(9px)", textShadow: "none" }}>{digit(6)}</div>
        <div style={{ position: "absolute", inset: "0 -40px", padding: "0 40px", boxSizing: "content-box", width: CELL, height: TALL, textShadow: "none", opacity: wipe >= 1 ? 0 : 1, maskImage: `linear-gradient(100deg, transparent ${wipe * 130 - 30}%, #000 ${wipe * 130}%)` }}>
          {digit(6)}
          <svg width={CELL} height={TALL} style={{ position: "absolute", left: 40, top: 0, overflow: "visible" }}>
            <defs><Chalk /></defs>
            <Stroke d={SCRIBBLE} t={go(f, cross - 6, 9, steady)} color={C.orange} width={27} />
          </svg>
        </div>
        <svg width={CELL} height={TALL} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          <defs><Chalk /></defs>
          <g style={{ filter: `drop-shadow(0 0 ${26 * lit}px rgba(255,150,40,${0.9 * lit}))` }}>
            <Stroke d={BAR} t={go(f, at - 6, 3, steady)} color={C.gold} width={56} />
            <Stroke d={LEG} t={go(f, at - 3, 4, steady)} color={C.gold} width={56} />
          </g>
        </svg>
        {new Array(34).fill(0).map((_, i) => {
          const born = cross + 3 + random(`b${i}`) * 6;
          const age = f - born;
          if (age < 0 || age > 26) return null;
          const size = 4 + random(`s${i}`) * 11;
          return <div key={i} style={{ position: "absolute", left: random(`x${i}`) * CELL + age * (1.5 + random(`v${i}`) * 5), top: 90 + random(`y${i}`) * 270 - age * 2 + age * age * 0.42, width: size, height: size * 0.8, borderRadius: "40%", backgroundColor: i % 3 ? C.cream : C.orange, opacity: 0.75 * (1 - age / 26) }} />;
        })}
      </div>}
      <svg width={CELL * 4} height={TALL} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", opacity: rest }}><Stroke d={LINE} t={go(f, under - 5, 8, EASE.out)} color={C.gold} width={17} /></svg>
    </div>
  );
};
