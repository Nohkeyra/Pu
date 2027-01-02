import { Audio } from "@remotion/media";
import { Sequence, staticFile } from "remotion";
import { FPS, MOMENTS } from "./motion";

/** `hit` = second inside the file that has to land on the cue; `level` balances the files against each other. */
const SOUNDS = {
  riser: { hit: 1.14, level: 0.2 }, punch: { hit: 0.67, level: 0.24 }, impact: { hit: 0.02, level: 0.3 }, power: { hit: 0.035, level: 0.5 },
  click: { hit: 0.035, level: 0.38 }, ding: { hit: 0.025, level: 0.4 }, camera: { hit: 0.08, level: 0.36 }, shutter: { hit: 0.05, level: 0.36 },
  gear: { hit: 0.012, level: 0.26 }, typing: { hit: 0.02, level: 0.3 },
  whoosh: { hit: 0.09, level: 0.34, takes: ["cc0/whoosh-1", "cc0/whoosh-2", "cc0/whoosh-3"] },
  pop: { hit: 0.005, level: 0.3, takes: ["cc0/pop-1", "cc0/pop-2", "cc0/pop-3"] },
  scratch: { hit: 0, level: 0.55, takes: ["cc0/scratch"] }, swish: { hit: 0.05, level: 0.5, takes: ["cc0/swish"] }, brush: { hit: 0.03, level: 0.4, takes: ["cc0/brush"] },
  // the calm films' own set, every one of them CC0
  tap: { hit: 0.003, level: 0.5, takes: ["cc0/click"] }, build: { hit: 1.95, level: 0.34, takes: ["cc0/riser"] }, thud: { hit: 0.02, level: 0.4, takes: ["cc0/impact"] }, boom: { hit: 0.04, level: 0.5, takes: ["cc0/boom"] },
  triangle: { hit: 0.005, level: 0.34, takes: ["cc0/triangle"] }, bell: { hit: 0.01, level: 0.9, takes: ["cc0/bell"] },
} as const;

/** [sound, film frame, loudness 0–1, longest length in frames] */
export type Cue = readonly [keyof typeof SOUNDS, number, number?, number?];

/** `mix` lowers every effect for a quiet song. */
export const Sounds = ({ cues, mix = 1 }: { cues: readonly Cue[]; mix?: number }) =>
  MOMENTS ? null : cues.map(([name, at, loud = 1, length = 75], i) => {
    const sound = SOUNDS[name];
    const { hit, level } = sound;
    // repeated sounds take turns, so that they do not sound like a machine
    const nth = cues.slice(0, i).filter((cue) => cue[0] === name).length;
    const file = "takes" in sound ? sound.takes[nth % sound.takes.length] : name;
    const start = Math.round(at - hit * FPS);
    return (
      <Sequence key={i} name={`♪ ${name}`} from={Math.max(0, start)} durationInFrames={length} layout="none">
        <Audio src={staticFile(`sfx/${file}.wav`)} trimBefore={Math.max(0, -start)} volume={(f) => level * loud * mix * Math.min(1, (length - f) / 3)} />
      </Sequence>
    );
  });
