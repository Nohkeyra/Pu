import { C, EASE, FONT } from "../theme";
import { bounce, go, mix, useFilm } from "./motion";

const CELL = 246;
const TALL = 430;

/** The old year turns into the new one: the last digit rolls over and lands on `at`; the year flies past the viewer before `until`. */
export const Year = ({ at, until, swell }: { at: number; until: number; swell: number }) => {
  const f = useFilm();
  const roll = f < at - 9 ? 0 : bounce(f, at - 9, 13, 190);
  const lit = go(f, at - 3, 8);
  const leave = go(f, until - 8, 10, EASE.in);
  const digit = (d: number, style?: React.CSSProperties) => <div key={d} style={{ width: CELL, height: TALL, lineHeight: `${TALL}px`, textAlign: "center", ...style }}>{d}</div>;
  const kick = f < at ? 0 : 1 - go(f, at, 14);
  return (
    <div style={{
      position: "absolute", left: 540 - CELL * 2, top: 745, display: "flex", fontFamily: FONT.ui, fontWeight: 800, fontSize: 420, fontVariantNumeric: "tabular-nums",
      color: C.cream, opacity: 1 - leave, filter: leave ? `blur(${leave * 16}px)` : undefined,
      transform: `scale(${mix(0.94, 1, go(f, -4, at)) + 0.05 * kick + 0.02 * swell + 0.9 * leave})`,
      textShadow: `0 0 ${70 * lit}px rgba(255,150,40,${0.75 * lit})`,
    }}>
      {digit(2)}{digit(0)}<div>{digit(2)}</div>
      <div style={{ width: CELL, height: TALL, overflow: "hidden", color: C.gold, margin: "0 -150px", padding: "0 150px", boxSizing: "content-box", maskImage: "linear-gradient(transparent, #000 7%, #000 93%, transparent)" }}>
        <div style={{ transform: `translateY(${-roll * TALL}px)` }}>{digit(6, { color: C.cream })}{digit(7)}</div>
      </div>
    </div>
  );
};
