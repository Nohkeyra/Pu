import { AbsoluteFill } from "remotion";
import { WALK_LEVELS, WALK_TRIM, walkBeat as b } from "../beats";
import { EndCard } from "../kit/EndCard";
import { drift, Morph, Recede, ridden, RiderToSun, type Shape, songClock } from "../kit/flow";
import { Mascot } from "../kit/Mascot";
import { go, mix, poses, Shot, stay, useFilm } from "../kit/motion";
import { Phone, pose, Touch } from "../kit/Phone";
import { DetailsScreen, EventScreen, MenuScreen, ReviewScreen, SentScreen, SPOT, StatusScreen, TrackScreen } from "../kit/screens";
import { type Cue, Sounds } from "../kit/Sounds";
import { Music, TopShade } from "../kit/stage";
import { Caption } from "../kit/Type";
import { Finish, World } from "../kit/World";
import { C, EASE, FONT } from "../theme";

/** 52 s, 90 BPM. Fourteen strong beats carry the film: on each of them a screen opens, a finger taps or something arrives; the beats between are left alone.
 *  Every screen grows out of the shape that was pressed; at the end the rider becomes the sun of the sign, and its last dot the code. */
export const WALK_LENGTH = 1565;
const AT = { one: b(8), event: b(12), box: b(18), two: b(24), dish: b(32), three: b(36), deliver: b(42), four: b(48), sent: b(56), status: b(60), ride: b(64), close: b(68), off: b(70), code: b(72), say: b(74) };
const clock = songClock(WALK_LEVELS, b, WALK_LENGTH, -17.3, -22);

const TAPS = [AT.event, AT.box, AT.two, AT.dish, AT.three, AT.deliver, AT.four, AT.sent, AT.status];
const CUES: Cue[] = [
  ["whoosh", AT.one - 10, 0.8], ...TAPS.map((at): Cue => ["click", at]), ["ding", AT.sent + 14, 0.5], ["whoosh", AT.ride + 2, 0.7],
  ["power", AT.close, 0.6], ["riser", AT.code, 0.8], ["impact", AT.code], ["ding", AT.say, 0.6],
];

const LIGHTS = [
  { at: 0, pose: { x: 760, y: 900, size: 1000, power: 0.8 } },
  { at: AT.one - 20, over: 90, pose: { x: 250, y: 900, size: 1000, power: 0.75 } },
  { at: AT.two, over: 90, pose: { x: 860, y: 1200, size: 1100, power: 0.85 } },
  { at: AT.three, over: 90, pose: { x: 200, y: 1300, size: 1000, power: 0.75 } },
  { at: AT.four, over: 90, pose: { x: 860, y: 900, size: 1100, power: 0.85 } },
  { at: AT.sent, over: 60, pose: { x: 540, y: 950, size: 1200, power: 0.95 } },
  { at: AT.close - 30, over: 50, pose: { x: 540, y: 740, size: 1300, power: 1.05 } },
  { at: AT.off, over: 18, pose: { x: 540, y: 740, size: 700, power: 0.25 } },
  { at: AT.code, over: 24, pose: { x: 540, y: 960, size: 1500, power: 1.2 } },
];

/** One long pull brings the phone in. */
const PULL = { at: b(2.6), over: b(8) - b(2.6) };
const wide = pose({ s: 0.84, y: 1060 });
/** Camera on one part of the screen. */
const near = (fx: number, fy: number, s: number, ry = 0, y = 1060) => pose({ fx, fy, s, y, ry });
const PHONE = [
  { at: 0, pose: pose({ x: -440, y: 1060, s: 0.84, ry: 24, rz: -4 }) },
  { ...PULL, pose: { ...wide, ry: 4 } },
  { at: AT.one + 4, over: 56, pose: near(190, 400, 1.2, 3) },
  { at: b(13), over: 74, pose: near(190, 640, 1.22, -3) },
  { at: b(19.4), over: 74, pose: near(206, 690, 1.12, 0, 1200) },
  { at: AT.two + 4, over: 56, pose: { ...wide, ry: -5 } },
  { at: b(27.5), over: 74, pose: near(150, 540, 1.3, 4) },
  { at: b(32.6), over: 62, pose: near(206, 690, 1.06, 0, 1200) },
  { at: AT.three + 4, over: 56, pose: near(206, 360, 1.18, -3) },
  { at: b(39), over: 56, pose: near(206, 600, 1.18, 3, 1100) },
  { at: b(44.4), over: 66, pose: near(206, 690, 1.12, 0, 1180) },
  { at: AT.four + 4, over: 60, pose: { ...wide, ry: 5 } },
  { at: b(52), over: 72, pose: near(206, 690, 1.1, 0, 1200) },
  { at: AT.sent + 4, over: 56, pose: { ...wide, ry: -4 } },
  { at: AT.ride, over: 70, pose: near(206, 440, 1.12, 0) },
];
const phoneAt = (f: number) => drift(poses(f, PHONE, EASE.glide), clock(f), go(f, AT.one, 40) * (1 - go(f, AT.ride, 30)));
const ride = (f: number) => mix(0.25, 0.9, ridden(clock, f, AT.ride, AT.close - 6));

const Title = () => {
  const f = useFilm();
  const pull = go(f, PULL.at, PULL.over, EASE.glide);
  const taut = go(f, PULL.at - 6, 26, EASE.inOut);
  const still = f < PULL.at ? 1 + (f / PULL.at) * 15 : mix(16, 28, go(f, PULL.at, 64, (t) => t));
  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", overflow: "visible", filter: "drop-shadow(0 8px 10px rgba(0,0,0,.5))" }}>
        <path d={`M${mix(-60, 850, pull)} 1132 Q${mix(330, 1220, pull)} ${1132 + 46 * (1 - taut)} ${mix(722, 1595, pull)} 1122`} stroke={C.gold} strokeWidth={9} strokeLinecap="round" fill="none" opacity={go(f, PULL.at - 8, 10)} />
      </svg>
      <Mascot still={still} x={mix(260, 1120, pull)} y={690} width={1080} />
      <Caption bm="Cara tempah" en="" at={-16} until={AT.one - 4} y={225} size={130} />
    </>
  );
};

const STEPS = [
  { at: AT.one, until: AT.two, text: "Pilih majlis" },
  { at: AT.two, until: AT.three, text: "Pilih menu" },
  { at: AT.three, until: AT.four, text: "Isi butiran" },
  { at: AT.four, until: AT.sent, text: "Semak" },
];

/** One gold coin stays for all four steps; its number rolls on. */
const Coin = () => {
  const f = useFilm();
  const t = go(f, AT.one - 6, 24) * (1 - go(f, AT.sent - 4, 16, EASE.inOut));
  const now = STEPS.slice(1).reduce((sum, { at }) => sum + go(f, at, 26, EASE.glide), 0);
  return (
    <div style={{ position: "absolute", left: 540 - 52, top: 112, width: 104, height: 104, borderRadius: "50%", overflow: "hidden", backgroundColor: C.gold, color: C.ink, fontFamily: FONT.ui, fontWeight: 800, fontSize: 58, lineHeight: "104px", textAlign: "center", opacity: t, transform: `scale(${mix(0.7, 1, t)})`, boxShadow: "0 14px 50px rgba(255,160,40,.45)" }}>
      {STEPS.map((_, i) => <div key={i} style={{ position: "absolute", left: 0, right: 0, top: (i - now) * 104 }}>{i + 1}</div>)}
    </div>
  );
};

const AFTER = [
  { at: AT.sent, until: AT.status, text: "Siap!" },
  { at: AT.status, until: AT.ride, text: "Ikut status" },
  { at: AT.ride, until: AT.close - 18, text: "Jejak rider" },
];

/** The pressed buttons (app pixels), each of which grows into the next screen. */
const button = (x: number, y: number, w: number, h: number, r = 14): Shape => ({ x, y, w, h, r });
const NEXT = { menu: button(30, 802, 352, 50), details: button(144, 818, 244, 48), review: button(144, 818, 238, 48), sent: button(20, 806, 372, 54), status: button(24, 750, 364, 52), map: button(34, 637, 50, 50, 25) };

const App = () => {
  const f = useFilm();
  const on = (at: number) => go(f, at, 20);
  const press = (at: number) => stay(f, at - 6, at + 16, 7);
  const fill = (from: number, length: number) => ({ typed: go(f, from + 5, length, (t) => t), live: stay(f, from, from + length + 20, 10) });
  const pax = Math.round(mix(20, 50, ridden(clock, f, b(14), b(17.5))));
  return (
    <Phone at={phoneAt(f)}>
      <Morph screens={[
        { at: 0, node: <EventScreen office={on(AT.event)} breakfast={on(b(13.4))} pax={pax} box={on(AT.box)} press={press(AT.two)} /> },
        { at: AT.two, from: NEXT.menu, node: <MenuScreen scroll={ridden(clock, f, b(25.6), b(30.5))} pick={on(AT.dish)} press={press(AT.three)} /> },
        { at: AT.three, from: NEXT.details, node: <DetailsScreen name={fill(b(37.4), 20)} date={fill(b(38.8), 14)} time={fill(b(40), 12)} deliver={on(AT.deliver)} place={fill(b(43.2), 28)} press={press(AT.four)} /> },
        { at: AT.four, from: NEXT.review, node: <ReviewScreen seen={6 * ridden(clock, f, b(49.2), b(54))} glow={go(f, b(53.5), 24)} press={press(AT.sent)} /> },
        { at: AT.sent, from: NEXT.sent, node: <SentScreen open={go(f, AT.sent + 8, 36)} tick={go(f, AT.sent + 14, 26) * 0.9} pdf={go(f, AT.sent + 26, 40)} /> },
        { at: AT.status, from: NEXT.status, node: <StatusScreen reached={4 * ridden(clock, f, AT.status + 12, AT.ride - 4)} /> },
        { at: AT.ride, from: NEXT.map, node: <TrackScreen ride={ride(f)} drawn={1} bike={f < AT.close - 28 ? 1 : 0} /> },
      ]} />
      <Touch at={AT.event} x={SPOT.office[0]} y={SPOT.office[1]} />
      <Touch at={AT.box} x={SPOT.box[0]} y={SPOT.box[1]} />
      <Touch at={AT.two} x={SPOT.toMenu[0]} y={SPOT.toMenu[1]} />
      <Touch at={AT.dish} x={SPOT.dish[0]} y={SPOT.dish[1]} />
      <Touch at={AT.three} x={SPOT.toDetails[0]} y={SPOT.toDetails[1]} />
      <Touch at={AT.deliver} x={SPOT.deliver[0]} y={SPOT.deliver[1]} />
      <Touch at={AT.four} x={SPOT.toReview[0]} y={SPOT.toReview[1]} />
      <Touch at={AT.sent} x={SPOT.send[0]} y={SPOT.send[1]} />
      <Touch at={AT.status} x={206} y={776} />
    </Phone>
  );
};

const Shade = () => <TopShade height={480} strength={go(useFilm(), AT.one - 20, 30)} />;

const Close = () => {
  const f = useFilm();
  const waving = 34 + Math.abs((((f - AT.code) / 2 + 11) % 22) - 11);
  return (
    <EndCard calm at={AT.close} off={AT.off} code={AT.code} say={AT.say - 8} lights={[AT.close, AT.close + 6, AT.close + 12]}
      behind={<Mascot still={waving} x={260} y={mix(740, 385, go(f, AT.code + 8, 40, EASE.glide))} width={560} />} />
  );
};

export const WalkthroughFilm = () => {
  const f = useFilm();
  return (
    <AbsoluteFill>
      <World lights={LIGHTS} clock={clock(f)} />
      <Shot name="Phone" from={0} to={AT.close}><Recede from={AT.close - 30} over={24}><App /><Shade /></Recede></Shot>
      <Shot name="0 Title" from={0} to={AT.one + 4}><Title /></Shot>
      <Shot name="Steps" from={AT.one - 6} to={AT.sent + 14}><Coin /></Shot>
      {STEPS.map(({ at, until, text }, n) => <Shot key={text} name={`Step ${n + 1}`} from={at} to={until}><Caption bm={text} en="" at={at + 2} until={until} y={240} size={112} /></Shot>)}
      {AFTER.map(({ at, until, text }) => <Shot key={text} name={text} from={at} to={until}><Caption bm={text} en="" at={at + 4} until={until} y={205} size={120} /></Shot>)}
      <Shot name="Close" from={AT.close - 14} to={WALK_LENGTH}><Close /></Shot>
      <Shot name="Rider to sun" from={AT.close - 34} to={AT.close + 25}><RiderToSun at={AT.close} pose={phoneAt(f)} ride={ride(f)} /></Shot>
      <Finish />
      <Music file="walkthrough-music.mp3" trim={WALK_TRIM} gain={0.78} dip={{ from: AT.off + 1, to: AT.code }} />
      <Sounds cues={CUES} mix={0.68} />
    </AbsoluteFill>
  );
};
