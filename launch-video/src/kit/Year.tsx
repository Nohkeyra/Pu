import { C, EASE, FONT } from "../theme";
import { bounce, go, mix, useFilm } from "./motion";

const CELL = 246;
const TALL = 430;

/** Picks up where the teaser stopped ("Coming soon 2027"). The old year turns into the new one: the last digit rolls over and lands on `at`; the year flies past the viewer before `until`. */
export const Year = ({ at, until, swell }: { at: number; until: number; swell: number }) => {
  const f = useFilm();
  const roll = f < at - 9 ? 0 : bounce(f, at - 9, 13, 190);
  const lit = go(f, at - 3, 8);
  const leave = go(f, until - 8, 10, EASE.in);
  const digit = (d: number, style?: React.CSSProperties) => <div key={d} style={{ width: CELL, height: TALL, lineHeight: `${TALL}px`, textAlign: "center", ...style }}>{d}</div>;
  const label = (text: string, show: number, color: string) => (
    <div style={{ position: "absolute", left: 0, right: 0, top: -74, textAlign: "center", fontSize: 54, fontWeight: 700, letterSpacing: 20, textIndent: 20, lineHeight: 1, color, opacity: show, transform: `translateY(${(1 - show) * 26}px)` }}>{text}</div>
  );
  const kick = f < at ? 0 : 1 - go(f, at, 14);
  return (
    <div style={{
      position: "absolute", left: 540 - CELL * 2, top: 745, display: "flex", fontFamily: FONT.ui, fontWeight: 800, fontSize: 420, fontVariantNumeric: "tabular-nums",
      color: C.cream, opacity: 1 - leave, filter: leave ? `blur(${leave * 16}px)` : undefined,
      transform: `scale(${mix(0.94, 1, go(f, -4, at)) + 0.05 * kick + 0.02 * swell + 0.9 * leave})`,
      textShadow: `0 0 ${70 * lit}px rgba(255,150,40,${0.75 * lit})`,
    }}>
      {label("COMING SOON", 1 - go(f, at - 10, 7, EASE.in), C.cream)}
      {label("KINI TIBA", go(f, at - 1, 12), C.gold)}
      {digit(2)}{digit(0)}<div>{digit(2)}</div>
      <div style={{ width: CELL, height: TALL, overflow: "hidden", color: C.gold, margin: "0 -150px", padding: "0 150px", boxSizing: "content-box", maskImage: "linear-gradient(transparent, #000 7%, #000 93%, transparent)" }}>
        <div style={{ transform: `translateY(${-roll * TALL}px)` }}>{digit(6, { color: C.cream })}{digit(7)}</div>
      </div>
    </div>
  );
};

/** The teaser's booking switch: pushed over on `at`, and the sign takes its power from it. */
export const Switch = ({ from, at, y }: { from: number; at: number; y: number }) => {
  const f = useFilm();
  const t = bounce(f, from, 16);
  const on = go(f, at - 7, 8, EASE.inOut);
  return (
    <div style={{ position: "absolute", left: 540 - 112, top: y, width: 224, height: 104, borderRadius: 52, backgroundColor: C.surface, border: `2px solid ${C.border}`, overflow: "hidden", transform: `scale(${t})`, opacity: Math.min(1, t * 2), boxShadow: `0 0 ${70 * on}px rgba(24,107,69,${0.8 * on})` }}>
      <div style={{ position: "absolute", inset: 0, backgroundColor: C.green, opacity: on }} />
      <div style={{ position: "absolute", left: mix(14, 134, on), top: 12, width: 76, height: 76, borderRadius: "50%", backgroundColor: C.gold, boxShadow: "0 0 34px rgba(255,176,46,.75)", transform: `scaleX(${1 + 0.3 * Math.sin(on * Math.PI)})` }} />
    </div>
  );
};
