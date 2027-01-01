import { Composition } from "remotion";
import { LAUNCH_LENGTH, LaunchFilm } from "./films/LaunchFilm";
import { SHOW_LENGTH, ShowcaseFilm } from "./films/ShowcaseFilm";
import { WALK_LENGTH, WalkthroughFilm } from "./films/WalkthroughFilm";
import { FPS } from "./kit/motion";

const frame = { fps: FPS, width: 1080, height: 1920 } as const;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="WawasanLaunchFilmVertical" component={LaunchFilm} durationInFrames={LAUNCH_LENGTH} {...frame} />
    <Composition id="WawasanWalkthroughVertical" component={WalkthroughFilm} durationInFrames={WALK_LENGTH} {...frame} />
    <Composition id="WawasanShowcaseVertical" component={ShowcaseFilm} durationInFrames={SHOW_LENGTH} {...frame} />
  </>
);
