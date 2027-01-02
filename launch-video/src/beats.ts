import { BEAT_FRAMES } from "./beatMap";

/** Launch film: measured beat by beat, see scripts/analyze-beats.py. Takes fractions: beat 1.5 lies between 1 and 2. */
export const launchBeat = (n: number) => {
  const i = Math.floor(n);
  if (!(n >= 0 && Math.ceil(n) < BEAT_FRAMES.length)) throw new Error(`The launch song has no beat ${n}`);
  return n === i ? BEAT_FRAMES[i] : Math.round(BEAT_FRAMES[i] + (n - i) * (BEAT_FRAMES[i + 1] - BEAT_FRAMES[i]));
};

/** The beats its bass really strikes, measured below 150 Hz: 0, 1.5, 3 and 6 of every 8. It rests before the drops on 32 and 48, and from 62 to 64 the music is dipped. */
export const LAUNCH_BASS = new Array(10).fill(0).flatMap((_, i) => [0, 1.5, 3, 6].map((n) => i * 8 + n)).filter((n) => n !== 30 && n !== 46 && n <= 73);

/** Steady songs: frame of beat n at 30 fps, measured with the same onset grid. */
const steady = (bpm: number, offset: number) => (n: number) => Math.round(offset + (n * 1800) / bpm);

/** Walkthrough: 90.00 BPM, 20 frames a beat, 80 a bar. Trimmed to its first full bar; it takes a breath before bars 6, 12 and 17. */
export const walkBeat = steady(90, 0.44);
export const WALK_TRIM = 33;
/** Its bass: beats 0, 2, 2.5 and 3.5 of a bar; it rests in the bars before 16, 32, 48, 68 and 76. */
export const WALK_BASS = [2, 2.5, 3.5, 4, 6, 6.5, 7.5, 8, 10, 10.5, 12, 16, 18, 18.5, 19.5, 20, 22, 22.5, 23.5, 24, 26, 26.5, 28, 30, 30.5, 32, 34, 34.5, 35.5, 36, 38, 38.5, 39.5, 40, 42, 42.5, 44, 46, 46.5, 48, 50, 50.5, 51.5, 52, 54, 54.5, 55.5, 56, 58, 58.5, 60, 62, 62.5, 63.5, 64, 68, 70, 70.5, 72];

/** Showcase: 96.04 BPM. Starts on beat 2 of the song's quiet lead-in, so that the first bass (beat 4) comes after 1.3 s. */
export const showBeat = steady(96.04, -36.95);
export const SHOW_TRIM = 190;
/** Its bass, measured like the others. From beat 48 the film repeats beat 44 onwards. */
export const SHOW_BASS = [4, 5, 6, 6.5, 8, 10.5, 12, 14.5, 16, 18.5, 20, 21.5, 22.5, 24, 26.5, 28, 30.5, 32, 34.5, 36, 37, 38, 38.5, 40, 42.5, 44, 46.5, 48, 50.5, 52];

/** The drums that answer the bass, measured above 1.5 kHz: launch on 1, 2.5 and 5 of every 8 beats, walkthrough and showcase on every off beat. */
export const LAUNCH_DRUM = new Array(9).fill(0).flatMap((_, i) => [1, 2.5, 5].map((n) => i * 8 + n)).filter((n) => n <= 69);
export const WALK_DRUM = new Array(38).fill(0).map((_, i) => i * 2 + 1).filter((n) => n !== 13 && n !== 67 && n !== 71);
export const SHOW_DRUM = new Array(23).fill(0).map((_, i) => i * 2 + 7).filter((n) => n !== 37 && n !== 47);

/** The smaller bass notes that lead into a strong one. */
export const WALK_SOFT = [1.75, 5.75, 9.75, 17.75, 21.75, 25.75, 29.75, 33.75, 37.75, 41.75, 45.75, 49.75, 53.75, 57.75, 61.75, 69.75];
export const SHOW_SOFT = [11.75, 15.25, 19.75, 20.75, 31.25, 35.75];
