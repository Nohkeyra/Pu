import { AbsoluteFill } from "remotion";
import { LAUNCH_BASS, launchBeat as b } from "../beats";
import { MUSIC_TRIM_BEFORE } from "../beatMap";
import { EndCard } from "../kit/EndCard";
import { ExplodedDish } from "../kit/ExplodedDish";
import { beatSwell, bounce, go, mix, poses, Shot, useFilm, wave } from "../kit/motion";
import { Phone, pose, Touch } from "../kit/Phone";
import { CalendarScreen, MenuScreen, SPOT, TrackScreen } from "../kit/screens";
import { Sign } from "../kit/Sign";
import { type Cue, Sounds } from "../kit/Sounds";
import { BottomShade, Exit, Flash, Music, Photo, Slides } from "../kit/stage";
import { Caption, Words } from "../kit/Type";
import { Finish, World } from "../kit/World";
import { Year } from "../kit/Year";
import { C, EASE, FONT } from "../theme";

/** 34 s. Everything that strikes, lands or cuts does so on a bass hit of the song (see LAUNCH_BASS); where the bass rests, the picture glides. */
export const LAUNCH_LENGTH = 1008;
const AT = { order: b(9.5), dish: b(16), date: b(32), track: b(38), close: b(48), sign: b(56), off: b(62), code: b(64), end: LAUNCH_LENGTH };
const BASS = LAUNCH_BASS.map(b);
/** Two ingredients leave the plate on each hit, the second right behind the first. */
const LIFTS = [17.5, 19, 22].flatMap((n) => [b(n) - 3, b(n) + 2]);

const CUES: Cue[] = [
  ["scratch", b(1.5) - 6, 1, 9], ["brush", b(1.5) + 4], ["swish", b(3) - 5], ["swish", b(3) - 2], ["impact", b(3), 0.7], ["scratch", b(3) + 9, 0.8, 8],
  ["riser", b(6)], ["power", b(6), 0.9], ["whoosh", AT.order - 2], ["gear", b(11), 0.8], ["click", b(14)], ["whoosh", AT.dish - 12],
  ["punch", AT.dish], ...LIFTS.map((at, i): Cue => ["pop", at + 3, i % 2 ? 0.45 : 0.7]), ["riser", b(24)], ["pop", b(24) + 9], ["impact", b(24)], ["whoosh", b(25.5) - 4], ["pop", b(25.5)], ["pop", b(27), 0.6],
  ["whoosh", AT.date], ["ding", b(33.5), 0.6], ["click", b(35)], ["ding", b(35) + 4, 0.6], ["whoosh", AT.track], ["ding", b(47) - 2],
  ["shutter", AT.close], ["camera", b(49.5)], ["shutter", b(51)], ["camera", b(54)], ["impact", AT.sign, 0.9], ["whoosh", AT.off + 6], ["pop", AT.off + 12, 0.6], ["whoosh", AT.code - 7], ["riser", AT.code, 0.9], ["impact", AT.code], ["ding", b(65.5)],
];

const LIGHTS = [
  { at: 0, pose: { x: 540, y: 820, size: 800, power: 0.35 } },
  { at: b(3) - 3, over: 6, pose: { x: 540, y: 960, size: 1100, power: 0.85 } },
  { at: b(4.5) - 2, over: 10, pose: { x: 540, y: 820, size: 800, power: 0.4 } },
  { at: b(6) - 3, over: 8, pose: { x: 540, y: 820, size: 1250, power: 1 } },
  { at: AT.order, pose: { x: 900, y: 700, size: 1000, power: 0.75 } },
  { at: AT.dish, pose: { x: 540, y: 1250, size: 950, power: 0.8 } },
  { at: b(24) - 8, over: 16, pose: { x: 540, y: 900, size: 1250, power: 1.15 } },
  { at: AT.date, pose: { x: 900, y: 700, size: 1000, power: 0.75 } },
  { at: AT.track, pose: { x: 200, y: 1100, size: 1050, power: 0.7 } },
  { at: AT.sign - 6, over: 12, pose: { x: 540, y: 740, size: 1300, power: 1.1 } },
  { at: AT.off, over: 14, pose: { x: 540, y: 740, size: 700, power: 0.25 } },
  { at: AT.code - 1, over: 5, pose: { x: 540, y: 960, size: 1500, power: 1.3 } },
];

const Hook = () => {
  const f = useFilm();
  return (
    <Exit until={AT.order}>
      <Flash at={b(3)} power={0.4} />
      <Sign draw={b(4.5) - 3} at={b(6)} y={800} size={1120} swell={f > b(6) ? beatSwell(f, BASS) : 0} />
      <Year cross={b(1.5)} at={b(3)} under={b(3) + 13} until={b(4.5) + 2} swell={beatSwell(f, BASS)} />
      <Flash at={b(6)} power={0.4} />
      <Caption bm="Warisan rasa sejak 1986" en="A legacy of flavour since 1986" at={b(6) - 6} until={AT.order + 20} y={1400} size={78} />
    </Exit>
  );
};

const Dish = () => {
  const f = useFilm();
  const land = b(24);
  const plate = poses(f, [
    { at: 0, pose: { y: 1290, w: 860 } },
    { at: land - 9, over: 18, pose: { y: 860, w: 1010 } },
    { at: land + 18, over: 95, pose: { y: 850, w: 1075 } },
  ]);
  const enter = bounce(f, AT.dish - 5, 18, 120);
  const hit = f < land ? 0 : 1 - go(f, land, 14);
  return (
    <Exit until={AT.date}>
      <div style={{ position: "absolute", inset: 0, transform: `scale(${mix(0.3, 1, enter) + hit * 0.05})`, transformOrigin: "540px 1200px", opacity: Math.min(1, enter * 4) }}>
        <ExplodedDish lifts={LIFTS} land={land} y={plate.y + wave(f, 4) * 5} width={plate.w} />
      </div>
      <Flash at={AT.dish} power={0.45} />
      <Flash at={land} power={0.55} />
      <Caption bm="Lapis demi lapis" en="Layer by layer" at={b(17.5)} until={land} y={1625} size={76} />
      <div style={{ position: "absolute", left: 190, right: 190, top: 300 }}>
        <Words text="Nasi Lemak Ayam Goreng" at={land} until={AT.date + 20} size={84} family={FONT.brand} weight={400} spacing={-0.01} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1290, textAlign: "center", fontFamily: FONT.ui, color: C.gold, opacity: go(f, b(25.5) - 4, 5), transform: `scale(${mix(1.7, 1, go(f, b(25.5) - 4, 9)) * (1 + 0.05 * beatSwell(f, BASS))})` }}>
        <span style={{ fontSize: 210, fontWeight: 800, letterSpacing: -11 }}>RM 9</span><span style={{ fontSize: 62, fontWeight: 600, color: C.cream, marginLeft: 20, display: "inline-block", opacity: go(f, b(27) - 2, 3), transform: `translateY(${(1 - go(f, b(27) - 2, 8)) * 50}px)` }}>/ pax</span>
      </div>
    </Exit>
  );
};

/** The choice comes first; the camera then dives into the chosen dish, which leaves the phone in the next scene. */
const Order = () => {
  const f = useFilm();
  return (
    <>
      <Phone at={poses(f, [
        { at: 0, pose: pose({ y: 2500, ry: -34, rx: 16, rz: 5, s: 0.94 }) },
        { at: AT.order - 8, over: 14, pose: pose({ ry: -11, rx: 5, rz: 1.5, s: 0.97, y: 1150 }) },
        { at: b(11) - 10, over: 22, pose: pose({ ry: 8, rx: 3, rz: -1, s: 1, y: 1150 }) },
        { at: AT.dish - 16, over: 24, pose: pose({ s: 3.1, fx: SPOT.dish[0], fy: SPOT.dish[1] - 15, y: 1200 }) },
      ])}>
        <Slides screens={[
          { at: 0, node: <MenuScreen scroll={go(f, b(11) - 11, 24, EASE.inOut)} pick={go(f, b(14), 9)} press={0} /> },
        ]} />
        <Touch at={b(14)} x={SPOT.dish[0]} y={SPOT.dish[1]} />
      </Phone>
      <Caption bm="Pilih hidangan anda" en="Pick your dish" at={AT.order} until={b(15) - 4} y={135} size={80} />
    </>
  );
};

/** One phone for the date and the map, so the cut between them happens on its screen. */
const App = () => {
  const f = useFilm();
  const ride = 0.16 + 0.15 * go(f, b(40) - 2, 14) + 0.15 * go(f, b(41.5) - 2, 14) + 0.16 * go(f, b(43) - 2, 14) + 0.31 * go(f, b(44), b(47) - b(44), EASE.inOut);
  return (
    <Phone at={poses(f, [
      { at: 0, pose: pose({ y: 2450, ry: 30, rx: 16, rz: -5, s: 0.94 }) },
      { at: AT.date - 8, over: 16, pose: pose({ ry: -8, rx: 4, rz: 1, s: 1.02, y: 1160 }) },
      { at: AT.track - 9, over: 20, pose: pose({ s: 1.3, fy: 380, y: 1010 }) },
      { at: b(41.5) - 8, over: 16, pose: pose({ s: 1.42, fy: 400, y: 985 }) },
      { at: b(43) - 8, over: 16, pose: pose({ s: 1.56, fy: 415, y: 960 }) },
    ])}>
      <Slides screens={[
        { at: 0, node: <CalendarScreen stars={bounce(f, b(33.5) - 3)} pick={go(f, b(35), 9)} /> },
        { at: AT.track - 3, node: <TrackScreen ride={ride} drawn={go(f, AT.track - 2, 26, EASE.inOut)} swell={beatSwell(f, BASS)} /> },
      ]} />
      <Touch at={b(35)} x={SPOT.day[0]} y={SPOT.day[1]} />
    </Phone>
  );
};

const DateScene = () => (
  <>
    <App />
    <Caption bm="Pilih tarikh" en="Pick the date" at={AT.date} until={AT.track + 4} y={135} size={88} />
  </>
);

const Track = () => (
  <Exit until={AT.close}>
    <App />
    <BottomShade height={760} />
    <Caption bm="Ikut rider anda di peta" en="Follow your rider on the map" at={AT.track + 6} until={AT.close + 20} y={1520} size={78} />
  </Exit>
);

const Close = () => {
  const f = useFilm();
  const swell = beatSwell(f, BASS);
  return (
    <>
      <Photo file="corner" tall at={b(48)} until={b(49.5)} />
      <Photo file="lontong" at={b(49.5)} until={b(51)} focus={52} />
      <Photo file="nasi-lemak" at={b(51)} until={b(54)} focus={46} />
      <Photo file="soto" at={b(54)} until={AT.sign} focus={54} />
      {f < AT.sign ? null : (
        <EndCard at={AT.sign} off={AT.off} code={AT.code} say={b(65.5) - 4} swell={swell} />
      )}
    </>
  );
};

/** The whole picture takes a small push and a warm breath on every bass hit, so that the eye hears it too.
 *  The key redraws it from scratch each frame: inside a scaled layer Chromium kept the sign's old brightness in every other frame. */
const Kick = ({ children }: { children: React.ReactNode }) => {
  const f = useFilm();
  const k = beatSwell(f, BASS);
  return (
    <AbsoluteFill key={Math.round(f * 64)} style={{ transform: `scale(${1 + 0.034 * k})` }}>
      {children}
      <AbsoluteFill style={{ opacity: 0.16 * k, background: "radial-gradient(circle at 50% 45%, #FFD08A, rgba(255,140,40,.5) 55%, transparent 100%)", mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};

export const LaunchFilm = () => (
  <AbsoluteFill>
    <Kick>
    <World lights={LIGHTS} />
    <Shot name="1 Hook" from={0} to={AT.order}><Hook /></Shot>
    <Shot name="2 Pick the dish" from={AT.order} to={AT.dish}><Order /></Shot>
    <Shot name="3 The dish" from={AT.dish} to={AT.date}><Dish /></Shot>
    <Shot name="4 Date" from={AT.date} to={AT.track}><DateScene /></Shot>
    <Shot name="5 Track" from={AT.track} to={AT.close}><Track /></Shot>
    <Shot name="6 Close" from={AT.close} to={AT.end}><Close /></Shot>
    </Kick>
    <Finish />
    <Music file="bg-music.mp3" trim={MUSIC_TRIM_BEFORE} gain={0.78} dip={{ from: AT.off - 4, to: AT.code }} />
    <Sounds cues={CUES} mix={0.78} />
  </AbsoluteFill>
);
