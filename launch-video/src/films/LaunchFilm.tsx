import { AbsoluteFill } from "remotion";
import { LAUNCH_LEVELS, launchBeat as b } from "../beats";
import { MUSIC_TRIM_BEFORE } from "../beatMap";
import { EndCard } from "../kit/EndCard";
import { ExplodedDish } from "../kit/ExplodedDish";
import { drift, Recede, ridden, riderOn, RiderToSun, songClock } from "../kit/flow";
import { go, mix, poses, Shot, useFilm } from "../kit/motion";
import { AppWall, H, Phone, pose, Touch, W } from "../kit/Phone";
import { MenuScreen, SPOT, TrackScreen } from "../kit/screens";
import { Sign } from "../kit/Sign";
import { type Cue, Sounds } from "../kit/Sounds";
import { Music, TopShade } from "../kit/stage";
import { Caption, Words } from "../kit/Type";
import { Finish, World } from "../kit/World";
import { throughZero, Year } from "../kit/Year";
import { C, EASE, FONT } from "../theme";

/** 34 s. Thirteen strong beats carry the film; on each of them one thing happens, and nothing answers the beats between.
 *  One shape turns into the next: the 0 of 2027 → the sign → the phone's opening screen → the dish on its card → the plate → the rider → the sun of the sign → the dot → the code. */
export const LAUNCH_LENGTH = 1008;
const AT = { cross: b(1.5), year: b(3), sign: b(8), phone: b(12), menu: b(16), pick: b(24), dish: b(32), price: b(40), track: b(48), close: b(56), off: b(61.5), code: b(64), say: b(66), end: LAUNCH_LENGTH };
const clock = songClock(LAUNCH_LEVELS, b, LAUNCH_LENGTH, -12.5, -20);

/** Flight through the 0, pull-back out of the sign, dive into the dish. */
const FLY = { from: b(4.5), over: b(8) - b(4.5) + 4 };
const BACK = AT.phone - 30;
const DIVE = { from: b(25.5), over: b(32) - b(25.5) - 4 };
const LIFTS = [0, 1, 2, 3, 4, 5].map((i) => AT.dish + 12 + i * 5);

const CUES: Cue[] = [
  ["scratch", AT.cross - 6, 0.8, 9], ["brush", AT.cross + 4, 0.7], ["swish", AT.year - 4, 0.9], ["triangle", AT.sign, 0.7], ["whoosh", AT.phone - 4, 0.6], ["whoosh", AT.menu, 0.8], ["tap", AT.pick],
  ["whoosh", AT.dish, 0.8], ["pop", AT.price, 0.7], ["whoosh", AT.track, 0.7], ["triangle", AT.close, 0.7], ["build", AT.code, 0.9], ["boom", AT.code], ["thud", AT.code, 0.8], ["bell", AT.say, 0.7],
];

const LIGHTS = [
  { at: 0, pose: { x: 540, y: 900, size: 900, power: 0.45 } },
  { at: AT.sign - 40, over: 60, pose: { x: 540, y: 960, size: 1250, power: 0.95 } },
  { at: BACK, over: 90, pose: { x: 860, y: 760, size: 1050, power: 0.75 } },
  { at: AT.dish - 30, over: 60, pose: { x: 540, y: 1200, size: 1100, power: 0.9 } },
  { at: AT.track - 30, over: 60, pose: { x: 220, y: 1100, size: 1050, power: 0.7 } },
  { at: AT.close - 30, over: 50, pose: { x: 540, y: 740, size: 1300, power: 1.05 } },
  { at: AT.off, over: 18, pose: { x: 540, y: 740, size: 700, power: 0.25 } },
  { at: AT.code, over: 24, pose: { x: 540, y: 960, size: 1500, power: 1.2 } },
];

const Hook = () => {
  const f = useFilm();
  const { t, x, inside } = throughZero(f, FLY.from, FLY.over);
  const near = inside * (1 + 0.05 * go(f, AT.sign, BACK - AT.sign, (k) => k));
  return (
    <>
      <div style={{ position: "absolute", inset: 0, transformOrigin: "540px 960px", transform: `translateX(${x - 540}px) scale(${near})`, opacity: go(t, 0.12, 0.3) }}>
        <Sign soft lights={[AT.sign - 6, AT.sign, AT.sign + 6]} show={FLY.from} y={960} size={960} />
      </div>
      <Year cross={AT.cross} at={AT.year} under={AT.year + 13} leave={FLY.from} over={FLY.over} />
    </>
  );
};

/** The sign's size in app pixels when the phone fills the picture, so that it does not move when the phone takes it over. */
const SPLASH = 1.6;
const Splash = () => {
  const f = useFilm();
  const t = go(f, AT.menu - 10, 32, EASE.glide);
  const size = mix((960 * 1.05) / (1.72 * SPLASH), 46, t);
  return (
    <>
      <div style={{ position: "absolute", inset: 0, opacity: 1 - t }}><AppWall /></div>
      <div style={{ position: "absolute", inset: 0, zIndex: 6, opacity: 1 - go(f, AT.menu + 14, 9) }}>
        <Sign soft lights={[0, 0, 0]} show={0} x={mix(W / 2, 81, t)} y={mix(H / 2, 62, t)} size={size} />
      </div>
    </>
  );
};

const Order = () => {
  const f = useFilm();
  const at = poses(f, [
    { at: 0, pose: pose({ s: SPLASH, y: 960 }) },
    { at: BACK, over: 62, pose: pose({ s: 0.98, y: 980, ry: -8, rx: 4, rz: 1 }) },
    { at: b(19), over: 62, pose: pose({ s: 1.2, fx: 160, fy: 500, y: 1000, ry: 5, rx: 2 }) },
    { at: DIVE.from, over: DIVE.over, pose: pose({ s: 3.1, fx: SPOT.dish[0], fy: 523, y: 1060 }) },
  ], EASE.glide);
  const loose = go(f, BACK, 60) * (1 - go(f, DIVE.from, 50, EASE.inOut));
  return (
    <AbsoluteFill style={{ opacity: go(f, BACK - 14, 14, EASE.inOut) * (1 - go(f, AT.dish - 5, 14, EASE.inOut)) }}>
      <Phone at={drift(at, clock(f), loose)}>
        {f < AT.menu - 10 ? null : <MenuScreen scroll={ridden(clock, f, b(18), b(22.5))} pick={go(f, AT.pick, 16)} press={0} />}
        {f < AT.menu + 24 ? <Splash /> : null}
        <Touch at={AT.pick} x={SPOT.dish[0]} y={SPOT.dish[1]} />
      </Phone>
    </AbsoluteFill>
  );
};

const mapPose = (f: number) => poses(f, [
  { at: 0, pose: pose({ s: 1.04, y: 1060, fy: 450 }) },
  { at: AT.track + 10, over: AT.close - AT.track - 20, pose: pose({ s: 1.26, y: 1060, fy: 430 }) },
], EASE.glide);
const ride = (f: number) => mix(0.2, 0.9, ridden(clock, f, AT.track - 6, AT.close - 8));

/** The plate has the size and place of the picture on the card when it takes over from it; at the end it is as small as the rider. */
const Dish = () => {
  const f = useFilm();
  const [x, y] = riderOn(mapPose(AT.track), ride(AT.track));
  const plate = poses(f, [
    { at: 0, pose: { x: 540, y: 1060, w: 641 } },
    { at: AT.dish - 2, over: 44, pose: { x: 540, y: 1370, w: 900 } },
    { at: AT.price - 42, over: 48, pose: { x: 540, y: 880, w: 1000 } },
    { at: AT.track - 36, over: 40, pose: { x, y, w: 130 } },
  ], EASE.glide);
  return (
    <AbsoluteFill style={{ opacity: go(f, AT.dish - 7, 8) * (1 - go(f, AT.track - 8, 12)) }}>
      <ExplodedDish lifts={LIFTS} land={AT.price} spread={0.8} x={plate.x} y={plate.y} width={plate.w} />
      <div style={{ position: "absolute", left: 90, right: 90, top: 250 }}>
        <Words text="Nasi Lemak" at={AT.dish + 8} until={AT.track - 26} size={140} family={FONT.brand} weight={400} spacing={-0.01} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1270, color: C.gold }}>
        <Words text="RM 9 / pax" at={AT.price - 4} until={AT.track - 26} size={150} color={C.gold} />
      </div>
    </AbsoluteFill>
  );
};

/** Opens as a circle round the shrunken plate. */
const Track = () => {
  const f = useFilm();
  const at = mapPose(f);
  const [x, y] = riderOn(mapPose(AT.track), ride(AT.track));
  const t = go(f, AT.track - 16, 44, EASE.glide);
  return (
    <>
      <AbsoluteFill style={{ clipPath: t >= 1 ? undefined : `circle(${20 + t * 1900}px at ${x}px ${y}px)` }}>
        <Recede from={AT.close - 30} over={24}>
          <Phone at={at}><TrackScreen ride={ride(f)} drawn={1} bike={f < AT.close - 28 ? 1 : 0} /></Phone>
          <TopShade height={480} strength={go(f, AT.track + 6, 24)} />
        </Recede>
      </AbsoluteFill>
      <Caption bm="Jejak rider" en="" at={AT.track + 8} until={AT.close - 18} y={205} size={120} />
    </>
  );
};

export const LaunchFilm = () => {
  const f = useFilm();
  return (
    <AbsoluteFill>
      <World lights={LIGHTS} clock={clock(f)} />
      <Shot name="1 Year and sign" from={0} to={BACK}><Hook /></Shot>
      <Shot name="1b Sign under the phone" from={BACK - 14} to={BACK}><Order /></Shot>
      <Shot name="2 Pick the dish" from={BACK} to={AT.dish + 10}><Order /></Shot>
      <Shot name="3 The dish" from={AT.dish - 7} to={AT.track + 8}><Dish /></Shot>
      <Shot name="4 Track" from={AT.track - 16} to={AT.close}><Track /></Shot>
      <Shot name="5 Close" from={AT.close - 14} to={AT.end}><EndCard calm at={AT.close} off={AT.off} code={AT.code} say={AT.say - 8} lights={[AT.close, AT.close + 6, AT.close + 12]} /></Shot>
      <Shot name="Rider to sun" from={AT.close - 34} to={AT.close + 25}><RiderToSun at={AT.close} pose={mapPose(f)} ride={ride(f)} /></Shot>
      <Finish />
      <Music file="bg-music.mp3" trim={MUSIC_TRIM_BEFORE} gain={0.78} dip={{ from: AT.off + 1, to: AT.code }} />
      <Sounds cues={CUES} mix={0.78} />
    </AbsoluteFill>
  );
};
