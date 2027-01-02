import { AbsoluteFill, Img, staticFile } from "remotion";
import { launchBeat as b } from "../beats";
import { MUSIC_TRIM_BEFORE } from "../beatMap";
import { go, mix, Shot, useFilm } from "../kit/motion";
import { type Cue, Sounds } from "../kit/Sounds";
import { Music } from "../kit/stage";
import { Finish, World } from "../kit/World";
import { Year } from "../kit/Year";
import { EASE } from "../theme";
import { AT, clock } from "./LaunchFilm";

/** The last 2.4 s of the 7 s teaser, joined to the owner's clip, which stops on "2026" under the sign: the camera goes for the number and lands
 *  on the opening of the launch film. `SMALL` and `LOW` = the number's size and height in the clip. */
export const TEASER_LENGTH = 72;
const SMALL = 0.671;
const LOW = 1342;

const CUES: Cue[] = [["whoosh", 4, 0.8], ["scratch", AT.cross - 6, 0.8, 9], ["brush", AT.cross + 4, 0.7], ["swish", AT.year - 4, 0.9], ["boom", AT.year, 0.7], ["triangle", b(4), 0.6]];

export const TeaserFilm = () => {
  const f = useFilm();
  const t = go(f, 0, 15, EASE.glide);
  const size = mix(SMALL, 1, t);
  const y = mix(LOW, 960, t);
  return (
    <AbsoluteFill>
      <World lights={[{ at: 0, pose: { x: 540, y: 900, size: 900, power: 0.45 } }, { at: AT.year - 6, over: 24, pose: { x: 540, y: 960, size: 1250, power: 0.9 } }]} clock={clock(f) * 1.6} />
      {t >= 1 ? null : <Img src={staticFile("photo/teaser-plate.png")} style={{ position: "absolute", inset: 0, width: 1080, height: 1920, opacity: 1 - go(f, 2, 11, EASE.inOut), transformOrigin: `540px ${LOW}px`, transform: `translateY(${y - LOW}px) scale(${size / SMALL})` }} />}
      <div style={{ position: "absolute", inset: 0, transformOrigin: "540px 960px", transform: `translateY(${y - 960}px) scale(${size})` }}>
        <Shot name="Year" from={0} to={TEASER_LENGTH}><Year soon={false} cross={AT.cross} at={AT.year} under={AT.year + 9} leave={200} over={20} /></Shot>
      </div>
      <Finish />
      <Music file="bg-music.mp3" trim={MUSIC_TRIM_BEFORE} gain={0.78} fade={0.5} dip={{ from: 9000, to: 9100 }} />
      <Sounds cues={CUES} mix={0.78} />
    </AbsoluteFill>
  );
};
