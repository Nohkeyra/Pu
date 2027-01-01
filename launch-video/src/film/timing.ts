import { Easing, interpolate, spring } from "remotion";
import { BEAT_FRAMES } from "../beatMap";

export const FPS = 30;
export const DURATION = 900;

/** Film frame of a beat (0 = the first drop). */
export const beat = (n: number) => BEAT_FRAMES[n];

/** Scene changes, in beats: all on a 4-beat bar line. The song drops on beats 0, 16, 32, 48 and 64. */
export const SCENE_BEATS = { hook: 0, dish: 8, order: 24, track: 36, close: 52 } as const;

export const SCENES = {
  hook: { from: beat(SCENE_BEATS.hook), to: beat(SCENE_BEATS.dish) },
  dish: { from: beat(SCENE_BEATS.dish), to: beat(SCENE_BEATS.order) },
  order: { from: beat(SCENE_BEATS.order), to: beat(SCENE_BEATS.track) },
  track: { from: beat(SCENE_BEATS.track), to: beat(SCENE_BEATS.close) },
  close: { from: beat(SCENE_BEATS.close), to: DURATION },
} as const;

/** A new scene is already arriving when the stripes open, so the beat never lands on an empty screen. */
export const LEAD = 5;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Scale that swells on the nearest beat: a quick rise into it, a softer fall after it. */
export const pulse = (frame: number, amount = 0.05) => {
  const nearest = BEAT_FRAMES.reduce((a, b) => (Math.abs(b - frame) < Math.abs(a - frame) ? b : a));
  return interpolate(frame - nearest, [-2, 0, 7], [1, 1 + amount, 1], {
    ...clamp,
    easing: Easing.out(Easing.quad),
  });
};

/** 0 to 1 with a small overshoot, starting on frame `at`. */
export const pop = (frame: number, at: number, damping = 13) =>
  spring({ frame: frame - at, fps: FPS, config: { damping, stiffness: 190, mass: 0.7 } });

/** Plain eased 0 to 1 between two frames. */
export const ramp = (frame: number, from: number, to: number, easing = Easing.inOut(Easing.cubic)) =>
  interpolate(frame, [from, to], [0, 1], { ...clamp, easing });

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Short, fading camera shake after a hard hit. */
export const shake = (frame: number, at: number, size = 14) => {
  const t = frame - at;
  if (t < 0 || t > 10) return { x: 0, y: 0 };
  const left = size * (1 - t / 10);
  return { x: Math.sin(t * 2.4) * left, y: Math.cos(t * 3.1) * left };
};
