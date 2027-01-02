import { AbsoluteFill } from "remotion";
import { C, EASE } from "../theme";
import { FPS, go, mix, useFilm } from "./motion";
import { BASE, H, onScreen, type PhonePose, W } from "./Phone";
import { riderAt } from "./MapView";

/** A clock that runs with the song: full speed where the music is full, slow where it is calm.
 *  `levels` = measured loudness (dB) of every two beats; `full` and `calm` = its loudest and its quietest. Never jumps: the speed is smoothed over a second. */
export const songClock = (levels: readonly number[], beat: (n: number) => number, length: number, full: number, calm: number) => {
  const speed = new Array(length + 2).fill(0).map((_, f) => {
    let i = 0;
    while (i < levels.length - 1 && beat((i + 1) * 2) <= f) i++;
    return 0.35 + 0.95 * Math.min(1, Math.max(0, (levels[i] - calm) / (full - calm)));
  });
  let sum = 0;
  const clock = speed.map((_, f) => {
    const near = speed.slice(Math.max(0, f - FPS / 2), f + FPS / 2);
    return (sum += near.reduce((a, b) => a + b, 0) / near.length);
  });
  return (f: number) => {
    const i = Math.min(clock.length - 2, Math.max(0, Math.floor(f)));
    return mix(clock[i], clock[i + 1], f - i);
  };
};

/** 0 to 1 between two moments, at the speed of the song, soft at both ends. */
export const ridden = (clock: (f: number) => number, f: number, from: number, to: number) =>
  go(clock(f), clock(from), clock(to) - clock(from), EASE.glide);

/** The camera never stands quite still: a slow turn that follows the song. `much` = 0 holds it. */
export const drift = (p: PhonePose, time: number, much = 1): PhonePose => ({
  ...p, ry: p.ry + 2.6 * much * Math.sin(time / 46), rx: p.rx + 1.5 * much * Math.sin(time / 61 + 1), y: p.y + 7 * much * Math.sin(time / 53 + 2),
});

export type Shape = { x: number; y: number; w: number; h: number; r: number };
const OPEN = 30;
/** App screens in which the pressed shape (app pixels) itself grows into the next screen. */
export const Morph = ({ screens, over = OPEN, easing = EASE.glide }: { screens: readonly { at: number; from?: Shape; node: React.ReactNode }[]; over?: number; easing?: (t: number) => number }) => {
  const f = useFilm();
  return screens.map(({ at, from, node }, i) => {
    const t = from ? go(f, at, over, easing) : 1;
    const covered = i < screens.length - 1 && f >= screens[i + 1].at + over;
    if (t <= 0 || covered) return null;
    const s = from ?? { x: 0, y: 0, w: W, h: H, r: 0 };
    const k = 1 - t;
    return (
      <div key={at} style={{ position: "absolute", inset: 0, zIndex: i, isolation: "isolate", width: W, height: H, overflow: "hidden", clipPath: t >= 1 ? undefined : `inset(${s.y * k}px ${(W - s.x - s.w) * k}px ${(H - s.y - s.h) * k}px ${s.x * k}px round ${mix(44, s.r, k)}px)` }}>
        {node}
        {t >= 1 ? null : <div style={{ position: "absolute", inset: 0, zIndex: 9, backgroundColor: C.gold, opacity: 1 - go(f, at + over * 0.17, over * 0.57, EASE.inOut) }} />}
      </div>
    );
  });
};

/** Film position of the rider on a TrackScreen held in this pose. */
export const riderOn = (p: PhonePose, ride: number) => onScreen(p, ...riderAt(W, H, ride, 1.15, 0.47));
const BADGE = 64 * BASE;

/** The gold rider badge lifts off the map, rises and becomes the sun of the sign, which is alight on `at`. */
export const RiderToSun = ({ at, pose, ride }: { at: number; pose: PhonePose; ride: number }) => {
  const f = useFilm();
  const from = at - 34;
  if (f < from || f > at + 24) return null;
  const t = go(f, from, 36, EASE.glide);
  const [x, y] = riderOn(pose, ride);
  const size = mix(BADGE * pose.s, 430, t);
  return <div style={{ position: "absolute", left: mix(x, 534, t) - size / 2, top: mix(y, 560, t) - size / 2, width: size, height: size, borderRadius: "50%", backgroundColor: C.gold, opacity: go(f, from, 7) * (1 - go(f, at - 8, 28, EASE.inOut)), boxShadow: "0 0 130px rgba(255,140,40,.75)" }} />;
};

/** The phone steps back into the dark while something else takes over. */
export const Recede = ({ from, over, children }: { from: number; over: number; children: React.ReactNode }) => {
  const t = go(useFilm(), from, over, EASE.inOut);
  return t >= 1 ? null : <AbsoluteFill style={{ opacity: 1 - t, transform: `scale(${1 - 0.06 * t})` }}>{children}</AbsoluteFill>;
};
