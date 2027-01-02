import { Composition } from "remotion";
import { LAUNCH_LENGTH, LaunchFilm } from "./films/LaunchFilm";
import { PAGES, Pages } from "./films/Pages";
import { SHOW_LENGTH, ShowcaseFilm } from "./films/ShowcaseFilm";
import { TEASER_LENGTH, TeaserFilm } from "./films/TeaserFilm";
import { WALK_LENGTH, WalkthroughFilm } from "./films/WalkthroughFilm";
import { FPS, MOMENTS } from "./kit/motion";

const frame = { fps: FPS, width: 1080, height: 1920 } as const;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="WawasanLaunchFilmVertical" component={LaunchFilm} durationInFrames={MOMENTS?.length ?? LAUNCH_LENGTH} {...frame} />
    <Composition id="WawasanWalkthroughVertical" component={WalkthroughFilm} durationInFrames={MOMENTS?.length ?? WALK_LENGTH} {...frame} />
    <Composition id="WawasanShowcaseVertical" component={ShowcaseFilm} durationInFrames={MOMENTS?.length ?? SHOW_LENGTH} {...frame} />
    <Composition id="WawasanTeaserVertical" component={TeaserFilm} durationInFrames={MOMENTS?.length ?? TEASER_LENGTH} {...frame} />
    <Composition id="WawasanPages" component={Pages} durationInFrames={PAGES.length} fps={FPS} width={618} height={1338} />
  </>
);
