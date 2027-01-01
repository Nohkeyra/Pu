import { Audio } from "@remotion/media";
import { AbsoluteFill, interpolate, Sequence, staticFile } from "remotion";
import { MUSIC_TRIM_BEFORE } from "./beatMap";
import { CloseScene } from "./film/CloseScene";
import { DishScene } from "./film/DishScene";
import { HookScene } from "./film/HookScene";
import { OrderScene } from "./film/OrderScene";
import { Stripes } from "./film/parts";
import { DURATION, FPS, SCENES } from "./film/timing";
import { TrackScene } from "./film/TrackScene";
import { C } from "./theme";

const PARTS = [
  { name: "1 Hook", scene: SCENES.hook, Scene: HookScene, color: C.orange },
  { name: "2 Dish", scene: SCENES.dish, Scene: DishScene, color: C.gold },
  { name: "3 Order", scene: SCENES.order, Scene: OrderScene, color: C.cream },
  { name: "4 Track and widgets", scene: SCENES.track, Scene: TrackScene, color: C.green },
  { name: "5 Close", scene: SCENES.close, Scene: CloseScene, color: C.orange },
];

const FADE_IN = 3;
const FADE_OUT = 2 * FPS;

/** Short fade in (it must not soften the first kick), two-second fade out. */
const volume = (frame: number) =>
  interpolate(frame, [0, FADE_IN, DURATION - FADE_OUT, DURATION - 1], [0.4, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

export const WawasanLaunchFilm = () => (
  <AbsoluteFill style={{ backgroundColor: C.ink }}>
    {PARTS.map(({ name, scene, Scene }) => (
      <Sequence key={name} name={name} from={scene.from} durationInFrames={scene.to - scene.from}>
        <Scene />
      </Sequence>
    ))}
    {PARTS.slice(1).map(({ name, scene, color }) => <Stripes key={name} at={scene.from} color={color} />)}
    <Audio src={staticFile("bg-music.mp3")} trimBefore={MUSIC_TRIM_BEFORE} volume={volume} />
  </AbsoluteFill>
);
