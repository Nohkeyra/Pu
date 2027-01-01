import { AbsoluteFill } from "remotion";
import { beatList, launchBeat as b } from "../beats";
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

/** 30 s. Scenes change on bar lines; the song drops on beats 0, 16, 32, 48 and 64. */
export const LAUNCH_LENGTH = 1008;
const AT = { order: b(10), dish: b(16), date: b(32), track: b(36), close: b(48), sign: b(56), off: b(62), code: b(64), end: LAUNCH_LENGTH };
const BEATS = beatList(b, 73);

const CUES: Cue[] = [
  ["scratch", b(1) - 6, 1, 9], ["brush", b(1) + 4], ["swish", b(2) - 5], ["swish", b(2) - 2], ["impact", b(2), 0.7], ["scratch", b(3) - 5, 0.8, 8],
  ["riser", b(6)], ["power", b(6), 0.9], ["gear", b(11) + 6, 0.8], ["whoosh", b(10) - 2], ["click", b(14)], ["whoosh", b(14) + 14],
  ["punch", b(16)], ...[17, 18, 19, 20, 21, 22].map((n): Cue => ["pop", b(n) - 4, 0.7]), ["riser", b(24)], ["pop", b(24) + 14], ["impact", b(24)], ["gear", b(28), 0.9], ["whoosh", b(32)], ["click", b(34)], ["whoosh", b(36)], ["ding", b(34) + 4, 0.7], ["ding", b(47) - 2],
  ["shutter", b(48)], ["camera", b(50)], ["shutter", b(52)], ["camera", b(54)], ["impact", AT.sign, 0.9], ["whoosh", AT.off + 6], ["pop", AT.off + 12, 0.6], ["whoosh", AT.code - 7], ["riser", AT.code, 0.9], ["impact", AT.code], ["ding", AT.code + 16],
];

const LIGHTS = [
  { at: 0, pose: { x: 540, y: 820, size: 800, power: 0.35 } },
  { at: b(2) - 3, over: 6, pose: { x: 540, y: 960, size: 1100, power: 0.85 } },
  { at: b(4) - 4, over: 10, pose: { x: 540, y: 820, size: 800, power: 0.4 } },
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
      <Flash at={b(2)} power={0.4} />
      <Sign draw={b(4) - 5} at={b(6)} y={800} size={1120} swell={f > b(6) ? beatSwell(f, BEATS) : 0} />
      <Year cross={b(1)} at={b(2)} under={b(3)} until={b(4)} swell={beatSwell(f, BEATS)} />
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
    { at: land - 4, over: 22, pose: { y: 860, w: 1010 } },
    { at: land + 18, over: 95, pose: { y: 850, w: 1075 } },
  ]);
  const enter = bounce(f, AT.dish - 5, 18, 120);
  const hit = f < land ? 0 : 1 - go(f, land, 14);
  const pax = Math.round(mix(1, 50, go(f, b(28), 28)));
  return (
    <Exit until={AT.date}>
      <div style={{ position: "absolute", inset: 0, transform: `scale(${mix(0.3, 1, enter) + hit * 0.05})`, transformOrigin: "540px 1200px", opacity: Math.min(1, enter * 4) }}>
        <ExplodedDish lifts={[17, 18, 19, 20, 21, 22].map((n) => b(n) - 9)} land={land} y={plate.y + wave(f, 4) * 5} width={plate.w} />
      </div>
      <Flash at={AT.dish} power={0.45} />
      <Flash at={land} power={0.55} />
      <Caption bm="Lapis demi lapis" en="Layer by layer" at={b(17)} until={land} y={1625} size={76} />
      <div style={{ position: "absolute", left: 190, right: 190, top: 300 }}>
        <Words text="Nasi Lemak Ayam Goreng" at={land} until={AT.date + 20} size={84} family={FONT.brand} weight={400} spacing={-0.01} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1235, textAlign: "center", fontFamily: FONT.ui, color: C.gold, opacity: go(f, land + 13, 8), transform: `scale(${mix(1.7, 1, go(f, land + 13, 16)) * (1 + 0.03 * beatSwell(f, BEATS))})` }}>
        <span style={{ fontSize: 210, fontWeight: 800, letterSpacing: -11 }}>RM 9</span><span style={{ fontSize: 62, fontWeight: 600, color: C.cream, marginLeft: 20 }}>/ pax</span>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1530 + 30 * (1 - go(f, b(28) - 2, 16)), textAlign: "center", fontFamily: FONT.ui, fontSize: 60, fontWeight: 700, color: C.cream, opacity: go(f, b(28) - 2, 12), fontVariantNumeric: "tabular-nums" }}>
        {pax} pax <span style={{ color: C.muted, fontWeight: 400 }}>=</span> RM {pax * 9}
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
        { at: AT.order - 6, over: 24, pose: pose({ ry: -11, rx: 5, rz: 1.5, s: 0.97, y: 1150 }) },
        { at: b(11) + 8, over: 28, pose: pose({ ry: 8, rx: 3, rz: -1, s: 1, y: 1150 }) },
        { at: b(14) + 6, over: 22, pose: pose({ s: 3.1, fx: SPOT.dish[0], fy: SPOT.dish[1] - 15, y: 1200 }) },
      ])}>
        <Slides screens={[
          { at: 0, node: <MenuScreen scroll={go(f, b(11) + 4, 34, EASE.inOut)} pick={go(f, b(14), 9)} press={0} /> },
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
  const ride = mix(0.16, 0.93, go(f, AT.track - 4, b(47) - AT.track + 4, EASE.inOut));
  return (
    <Phone at={poses(f, [
      { at: 0, pose: pose({ y: 2450, ry: 30, rx: 16, rz: -5, s: 0.94 }) },
      { at: AT.date - 6, over: 20, pose: pose({ ry: -8, rx: 4, rz: 1, s: 1.02, y: 1160 }) },
      { at: AT.track - 4, over: 30, pose: pose({ s: 1.3, fy: 380, y: 1010 }) },
      { at: b(44), over: 50, pose: pose({ s: 1.42, fy: 400, y: 960 }) },
    ])}>
      <Slides screens={[
        { at: 0, node: <CalendarScreen stars={bounce(f, b(33) - 3)} pick={go(f, b(34), 9)} /> },
        { at: AT.track - 3, node: <TrackScreen ride={ride} drawn={go(f, AT.track, 40, EASE.inOut)} swell={beatSwell(f, BEATS)} /> },
      ]} />
      <Touch at={b(34)} x={SPOT.day[0]} y={SPOT.day[1]} />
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
  const swell = beatSwell(f, BEATS);
  return (
    <>
      <Photo file="corner" tall at={b(48)} until={b(50)} />
      <Photo file="lontong" at={b(50)} until={b(52)} focus={52} />
      <Photo file="nasi-lemak" at={b(52)} until={b(54)} focus={46} />
      <Photo file="soto" at={b(54)} until={AT.sign} focus={54} />
      {f < AT.sign ? null : (
        <EndCard at={AT.sign} off={AT.off} code={AT.code} swell={swell} />
      )}
    </>
  );
};

export const LaunchFilm = () => (
  <AbsoluteFill>
    <World lights={LIGHTS} />
    <Shot name="1 Hook" from={0} to={AT.order}><Hook /></Shot>
    <Shot name="2 Pick the dish" from={AT.order} to={AT.dish}><Order /></Shot>
    <Shot name="3 The dish" from={AT.dish} to={AT.date}><Dish /></Shot>
    <Shot name="4 Date" from={AT.date} to={AT.track}><DateScene /></Shot>
    <Shot name="5 Track" from={AT.track} to={AT.close}><Track /></Shot>
    <Shot name="6 Close" from={AT.close} to={AT.end}><Close /></Shot>
    <Finish />
    <Music file="bg-music.mp3" trim={MUSIC_TRIM_BEFORE} gain={0.78} dip={{ from: AT.off - 4, to: AT.code }} />
    <Sounds cues={CUES} mix={0.78} />
  </AbsoluteFill>
);
