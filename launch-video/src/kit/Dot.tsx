import { DrumLight } from "./stage";
import { AbsoluteFill } from "remotion";
import { C, EASE } from "../theme";
import { DotShape } from "./DotShape";
import { beatSwell, go, mix, useFilm } from "./motion";
import { type Light, World } from "./World";

export type Spot = [number, number];
/** The dot touches `to` on frame `at`, after a flight of `over` frames that rises `arc` above the straight line; then it stays on `to`, also when that moves. */
export type Hop = { at: number; over: number; arc: number; size: number; to: (f: number) => Spot; /** No ring or squash: it slides in. */ soft?: boolean };

const place = (hops: readonly Hop[], f: number) => {
  let i = hops.length - 1;
  while (i > 0 && f < hops[i].at - hops[i].over) i--;
  const { at, over, arc, size, to } = hops[i];
  const u = Math.min(1, Math.max(0, (f - at + over) / over));
  const end = to(f);
  if (u >= 1 || i === 0) return { x: end[0], y: end[1], size, flying: false, landed: at, spin: 0 };
  const from = hops[i - 1].to(f);
  return { x: mix(from[0], end[0], u), y: mix(from[1], end[1], u) - 4 * arc * u * (1 - u), size: mix(hops[i - 1].size, size, u * u), flying: true, landed: hops[i - 1].at, spin: (end[0] < from[0] ? -360 : 360) * u };
};

/** The gold flower that carries the whole film from scene to scene. `gone` = spans in which the scene itself draws it. */
export const Dot = ({ hops, gone = [], drums = [] }: { hops: readonly Hop[]; /** On these it swells and clicks round by one petal. */ drums?: readonly number[]; gone?: readonly (readonly [number, number])[] }) => {
  const f = useFilm();
  const rings = hops.filter(({ at, soft }) => !soft && f >= at && f < at + 18);
  const now = place(hops, f);
  const [before, after] = [place(hops, f - 0.5), place(hops, f + 0.5)];
  const [vx, vy] = [after.x - before.x, after.y - before.y];
  const pull = now.flying ? Math.min(0.24, Math.hypot(vx, vy) / 260) : 0;
  const hop = hops.find(({ at }) => at === now.landed);
  const flat = hop?.soft || now.flying ? 0 : 0.24 * (1 - go(f, now.landed, 7));
  const swell = 1 + 0.2 * beatSwell(f, drums);
  const last = drums.filter((at) => at <= f).pop();
  const petal = last === undefined ? 0 : 45 * go(f, last, 9);
  const angle = (Math.atan2(vy, vx) * 180) / Math.PI;
  return (
    <>
      {rings.map(({ at, to, size }) => {
        const [x, y] = to(at);
        const t = go(f, at, 18);
        return <div key={at} style={{ position: "absolute", left: x - size * 1.7, top: y - size * 1.7, width: size * 3.4, height: size * 3.4, borderRadius: "50%", border: `7px solid ${C.gold}`, opacity: 0.9 * (1 - t), transform: `scale(${0.3 + 0.7 * t})` }} />;
      })}
      {gone.some(([a, b]) => f >= a && f < b) ? null : (
        <div style={{
          position: "absolute", left: now.x - now.size / 2, top: now.y - now.size / 2, width: now.size, height: now.size,
          filter: `drop-shadow(0 0 ${now.size * 0.3}px rgba(255,160,40,.8)) drop-shadow(0 8px 12px rgba(0,0,0,.35))`,
          transform: now.flying ? `rotate(${angle}deg) scale(${1 + pull}, ${1 / (1 + pull)}) rotate(${now.spin - angle + petal}deg) scale(${swell})` : `scale(${(1 + flat) * swell}, ${(1 - flat) * swell}) rotate(${petal}deg)`,
        }}><DotShape /></div>
      )}
    </>
  );
};

/** Frames the next scene needs to cover the one before it. */
export const COVER = 14;
const QUICK = (t: number) => EASE.inOut(Math.sqrt(t));

/** The next scene opens out of the spot the dot has just struck. */
export const Iris = ({ at, from, lights, drums, children }: { at: number; from: Spot; lights: readonly Light[]; drums: readonly number[]; children: React.ReactNode }) => {
  const f = useFilm();
  const t = go(f, at - 2, COVER + 1, QUICK);
  if (f < at - 2) return null;
  const open = f >= at + COVER;
  const r = 20 + t * 2250;
  return (
    <>
      <AbsoluteFill style={{ clipPath: open ? undefined : `circle(${r}px at ${from[0]}px ${from[1]}px)` }}>
        {open ? null : <><World lights={lights} /><DrumLight hits={drums} vines /></>}
        {children}
      </AbsoluteFill>
      {open ? null : <div style={{ position: "absolute", left: from[0] - r, top: from[1] - r, width: 2 * r, height: 2 * r, borderRadius: "50%", border: `${6 + 26 * (1 - t)}px solid ${C.gold}`, boxShadow: "0 0 60px rgba(255,150,40,.8), inset 0 0 60px rgba(255,150,40,.5)" }} />}
    </>
  );
};

/** The scene before it is drawn into that same spot. */
export const Into = ({ at, from, children }: { at: number; from: Spot; children: React.ReactNode }) => {
  const t = go(useFilm(), at - 2, COVER, EASE.in);
  return <AbsoluteFill style={{ transformOrigin: `${from[0]}px ${from[1]}px`, transform: `scale(${1 + 0.3 * t})` }}>{children}</AbsoluteFill>;
};
