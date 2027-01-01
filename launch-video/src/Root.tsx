import { Composition } from "remotion";
import { DURATION, FPS } from "./film/timing";
import { WawasanLaunchFilm } from "./WawasanLaunchFilm";

export const RemotionRoot: React.FC = () => (
  <Composition
    id="WawasanLaunchFilmVertical"
    component={WawasanLaunchFilm}
    durationInFrames={DURATION}
    fps={FPS}
    width={1080}
    height={1920}
  />
);
