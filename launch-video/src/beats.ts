import { BEAT_FRAMES } from "./beatMap";

/** Launch film: measured beat by beat, see scripts/analyze-beats.py. Takes fractions: beat 1.5 lies between 1 and 2. */
export const launchBeat = (n: number) => {
  const i = Math.floor(n);
  return n === i ? BEAT_FRAMES[i] : Math.round(BEAT_FRAMES[i] + (n - i) * (BEAT_FRAMES[i + 1] - BEAT_FRAMES[i]));
};

/** The beats its bass really strikes, measured below 150 Hz: 0, 1.5, 3 and 6 of every 8. It rests before the drops on 32 and 48, and from 62 to 64 the music is dipped. */
export const LAUNCH_BASS = new Array(10).fill(0).flatMap((_, i) => [0, 1.5, 3, 6].map((n) => i * 8 + n)).filter((n) => n !== 30 && n !== 46 && n <= 73.5);

/** Steady songs: frame of beat n at 30 fps, measured with the same onset grid. */
const steady = (bpm: number, offset: number) => (n: number) => Math.round(offset + (n * 1800) / bpm);

/** Walkthrough: 90.00 BPM, 20 frames a beat, 80 a bar. Trimmed to its first full bar; it takes a breath before bars 6, 12 and 17. */
export const walkBeat = steady(90, 0.44);
export const WALK_TRIM = 33;

/** Showcase: 96.04 BPM. Trimmed so that two quiet bars lead into the drums on beat 8. */
export const showBeat = steady(96.04, 0.05);
export const SHOW_TRIM = 153;

export const beatList = (beat: (n: number) => number, count: number) => new Array(count).fill(0).map((_, i) => beat(i));
