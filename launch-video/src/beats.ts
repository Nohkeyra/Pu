import { BEAT_FRAMES } from "./beatMap";

/** Launch film: measured beat by beat, see scripts/analyze-beats.py. Takes fractions: beat 1.5 lies between 1 and 2. */
export const launchBeat = (n: number) => {
  const i = Math.floor(n);
  if (!(n >= 0 && Math.ceil(n) < BEAT_FRAMES.length)) throw new Error(`The launch song has no beat ${n}`);
  return n === i ? BEAT_FRAMES[i] : Math.round(BEAT_FRAMES[i] + (n - i) * (BEAT_FRAMES[i + 1] - BEAT_FRAMES[i]));
};

/** Its loudness (dB) for every two beats, measured: it breathes in before 16, 32 and 48, and the film dips it before 64. */
export const LAUNCH_LEVELS = [-12.6, -13.1, -14.8, -13.4, -12.3, -13.1, -15.8, -17.4, -12.3, -13, -14.7, -13.8, -12.1, -14, -15.8, -23, -13.7, -13.9, -14.7, -14.2, -13.9, -14, -15.8, -22.5, -13.7, -14, -14.9, -14.1, -13.8, -13, -17, -23, -12.1, -13, -14.8, -13.5];

/** Steady songs: frame of beat n at 30 fps, measured with the same onset grid. */
const steady = (bpm: number, offset: number) => (n: number) => Math.round(offset + (n * 1800) / bpm);

/** Walkthrough: 90.00 BPM, 20 frames a beat, 80 a bar. Trimmed to its first full bar; it takes a breath before bars 6, 12 and 17. */
export const walkBeat = steady(90, 0.44);
export const WALK_TRIM = 33;
/** Its loudness (dB) for every two beats, measured. */
export const WALK_LEVELS = [-18.4, -16.6, -17.6, -18.9, -17.6, -18.6, -18.6, -21.8, -18.1, -18.8, -18.5, -19.3, -18.1, -18.9, -18.5, -19.7, -17.8, -18.6, -18.1, -18.4, -17.7, -18.9, -18.9, -19.2, -17.3, -18.2, -18.2, -17.2, -17.3, -17.8, -17.3, -17.5, -19.1, -22.6, -18.3, -22, -18.2, -22.3, -24.5];

/** Showcase: 96.04 BPM. Starts on beat 2 of the song's quiet lead-in, so that the first bass (beat 4) comes after 1.3 s. */
export const showBeat = steady(96.04, -36.95);
export const SHOW_TRIM = 190;
/** Its bass, measured like the others. From beat 48 the film repeats beat 44 onwards. */
export const SHOW_BASS = [4, 5, 6, 6.5, 8, 10.5, 12, 14.5, 16, 18.5, 20, 21.5, 22.5, 24, 26.5, 28, 30.5, 32, 34.5, 36, 37, 38, 38.5, 40, 42.5, 44, 46.5, 48, 50.5, 52];

/** The drums that answer the bass, measured above 1.5 kHz: on every off beat. */
export const SHOW_DRUM = new Array(23).fill(0).map((_, i) => i * 2 + 7).filter((n) => n !== 37 && n !== 47);

/** The smaller bass notes that lead into a strong one. */
export const SHOW_SOFT = [11.75, 15.25, 19.75, 20.75, 31.25, 35.75];
