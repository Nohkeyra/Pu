import { BEAT_FRAMES } from "./beatMap";

/** Launch film: measured beat by beat, see scripts/analyze-beats.py. */
export const launchBeat = (n: number) => BEAT_FRAMES[n];

/** Steady songs: frame of beat n at 30 fps, measured with the same onset grid. */
const steady = (bpm: number, offset: number) => (n: number) => Math.round(offset + (n * 1800) / bpm);

/** Walkthrough: 90.00 BPM, 20 frames a beat, 80 a bar. Trimmed to its first full bar; it takes a breath before bars 6, 12 and 17. */
export const walkBeat = steady(90, 0.44);
export const WALK_TRIM = 33;

/** Showcase: 96.04 BPM. Trimmed so that two quiet bars lead into the drums on beat 8. */
export const showBeat = steady(96.04, 0.05);
export const SHOW_TRIM = 153;

export const beatList = (beat: (n: number) => number, count: number) => new Array(count).fill(0).map((_, i) => beat(i));
