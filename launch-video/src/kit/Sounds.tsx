import { Audio } from "@remotion/media";
import { Sequence, staticFile } from "remotion";
import { FPS } from "./motion";

/** `hit` = second inside the file that has to land on the cue; `level` balances the files against each other. */
const SOUNDS = {
  riser: { hit: 1.14, level: 0.2 }, punch: { hit: 0.67, level: 0.24 }, impact: { hit: 0.02, level: 0.3 }, power: { hit: 0.035, level: 0.5 },
  click: { hit: 0.035, level: 0.38 }, ding: { hit: 0.025, level: 0.4 }, camera: { hit: 0.08, level: 0.36 }, shutter: { hit: 0.05, level: 0.36 },
  gear: { hit: 0.012, level: 0.26 }, typing: { hit: 0.02, level: 0.3 }, chalk: { hit: 0, level: 0.36 }, wipe: { hit: 0.1, level: 0.5 },
} as const;

/** [sound, film frame, loudness 0–1, longest length in frames] */
export type Cue = readonly [keyof typeof SOUNDS, number, number?, number?];

/** `mix` lowers every effect for a quiet song. */
export const Sounds = ({ cues, mix = 1 }: { cues: readonly Cue[]; mix?: number }) =>
  cues.map(([name, at, loud = 1, length = 75], i) => {
    const { hit, level } = SOUNDS[name];
    const start = Math.round(at - hit * FPS);
    return (
      <Sequence key={i} name={`♪ ${name}`} from={Math.max(0, start)} durationInFrames={length} layout="none">
        <Audio src={staticFile(`sfx/${name}.wav`)} trimBefore={Math.max(0, -start)} volume={(f) => level * loud * mix * Math.min(1, (length - f) / 3)} />
      </Sequence>
    );
  });
