import { createContext, useContext } from "react";
import { getInputProps, interpolate, Sequence, spring, useCurrentFrame } from "remotion";
import { EASE } from "../theme";

export const FPS = 30;

const Start = createContext(0);

/** Set only by scripts/motion-blur.mjs: the moments of the film (in frames, with fractions) to draw, one after the other. */
export const MOMENTS = (getInputProps() as { moments?: number[] }).moments;

/** Frame counted from the start of the film, also inside a <Shot>. */
export const useFilm = () => {
  const frame = useCurrentFrame();
  const start = useContext(Start);
  return MOMENTS ? MOMENTS[frame] : frame + start;
};

const Moment = ({ from, to, children }: { from: number; to: number; children: React.ReactNode }) => {
  const f = useFilm();
  return f >= from && f < to ? <>{children}</> : null;
};

/** One scene: a Sequence whose children keep reading film frames. */
export const Shot = ({ name, from, to, children }: {
  name: string; from: number; to: number; children: React.ReactNode;
}) => MOMENTS ? <Moment from={from} to={to}>{children}</Moment> : (
  <Sequence name={name} from={from} durationInFrames={to - from}>
    <Start.Provider value={from}>{children}</Start.Provider>
  </Sequence>
);

/** Eased 0 to 1 over `length` frames from `at`. */
export const go = (f: number, at: number, length = 20, easing: (t: number) => number = EASE.out) =>
  interpolate(f, [at, at + length], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });

/** In at `at`, out again (faster) before `until`. */
export const stay = (f: number, at: number, until: number, length = 20) =>
  go(f, at, length) * (1 - go(f, until - 9, 9, EASE.in));

export const bounce = (f: number, at: number, damping = 14, stiffness = 170) =>
  spring({ frame: f - at, fps: FPS, config: { damping, stiffness, mass: 0.8 } });

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const wave = (f: number, seconds: number, phase = 0) => Math.sin((f / FPS / seconds + phase) * Math.PI * 2);

/** A swell of 1 on every beat, gone half a beat later. */
export const beatSwell = (f: number, beats: readonly number[]) => {
  let value = 0;
  for (const b of beats) value = Math.max(value, interpolate(f - b, [-2, 0, 9], [0, 1, 0], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  }));
  return value;
};

/** Moves between poses: each key starts its move on `at` and takes `over` frames. */
export const poses = <T extends Record<string, number>>(f: number, keys: readonly { at: number; over?: number; pose: T }[], easing: (t: number) => number = EASE.inOut): T => {
  const now = { ...keys[0].pose };
  for (const { at, over = 26, pose } of keys.slice(1)) {
    const t = go(f, at, over, easing);
    for (const key in now) now[key] = mix(now[key], pose[key], t) as T[typeof key];
  }
  return now;
};
