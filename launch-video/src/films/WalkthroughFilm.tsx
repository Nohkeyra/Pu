import { AbsoluteFill } from "remotion";
import { WALK_BASS, WALK_DRUM, WALK_SOFT, WALK_TRIM, walkBeat as b } from "../beats";
import { EndCard } from "../kit/EndCard";
import { Mascot } from "../kit/Mascot";
import { beatSwell, bounce, go, mix, poses, Shot, stay, useFilm } from "../kit/motion";
import { Phone, pose, Touch } from "../kit/Phone";
import { DetailsScreen, EventScreen, MenuScreen, ReviewScreen, SentScreen, SPOT, StatusScreen, TrackScreen } from "../kit/screens";
import { type Cue, Sounds } from "../kit/Sounds";
import { DrumLight, Exit, Kick, Music, Slides, TopShade } from "../kit/stage";
import { Caption } from "../kit/Type";
import { Finish, World } from "../kit/World";
import { C, EASE, FONT } from "../theme";

/** 50.7 s, 19 bars. New chapters start on bars 2, 6, 9, 12, 14 and 17; the song breathes in before 6, 12 and 17. */
export const WALK_LENGTH = 1565;
const bar = (n: number) => b(n * 4);
const AT = { one: bar(2), two: bar(6), three: bar(9), four: bar(12), sent: bar(14), status: b(60), ride: b(64), close: bar(17), off: b(70.5), code: bar(18) };
const BASS = WALK_BASS.map(b);
const DRUMS = WALK_DRUM.map(b);
const SOFT = WALK_SOFT.map(b);
/** The six lines of the review are ticked off in the rhythm of the bass. */
const CHECKS = [50, 50.5, 51.5, 52, 53.7, 54].map(b);

const CUES: Cue[] = [
  ["pop", 20], ["whoosh", b(4) + 4], ["whoosh", b(6) + 2], ["click", b(10)], ["click", b(12)], ["click", b(14)], ["gear", b(14) + 4], ["click", b(16)], ["gear", b(16) + 4, 0.8], ["click", b(20)], ["click", b(23.5)],
  ["gear", b(26) - 2, 0.7], ["gear", b(28) - 2, 0.5], ["click", b(32)], ["ding", b(32) + 4, 0.7], ["click", b(35.5)],
  ["typing", b(36) + 7, 1, 19], ["typing", b(38) + 5, 1, 12], ["typing", b(40) + 5, 1, 10], ["click", b(42)], ["typing", b(44) + 2, 1, 24], ["click", AT.four - 5],
  ...CHECKS.map((at): Cue => ["ding", at, 0.45]), ["click", b(55.5)], ["power", b(58)], ["camera", b(58.5), 0.8],
  ["ding", b(62), 0.7], ["ding", b(62.5), 0.7], ["ding", b(63.5), 0.7], ...[AT.two, AT.three, AT.four, AT.sent, AT.status, AT.ride].map((at): Cue => ["whoosh", at + 2, 0.8]), ["ding", AT.close - 8, 0.8], ["impact", AT.close, 0.8], ["whoosh", AT.off + 6], ["pop", AT.off + 12, 0.6], ["whoosh", AT.code - 7], ["riser", AT.code, 0.9], ["impact", AT.code], ["pop", AT.code + 10], ["ding", AT.code + 20],
];

const LIGHTS = [
  { at: 0, pose: { x: 760, y: 900, size: 1000, power: 0.8 } },
  { at: AT.one, over: 50, pose: { x: 250, y: 900, size: 1000, power: 0.75 } },
  { at: AT.two, over: 50, pose: { x: 860, y: 1200, size: 1100, power: 0.85 } },
  { at: AT.three, over: 50, pose: { x: 200, y: 1300, size: 1000, power: 0.75 } },
  { at: AT.four, over: 50, pose: { x: 860, y: 900, size: 1100, power: 0.85 } },
  { at: AT.sent, over: 30, pose: { x: 540, y: 950, size: 1250, power: 1 } },
  { at: AT.close, over: 14, pose: { x: 540, y: 740, size: 1300, power: 1.1 } },
  { at: AT.off, over: 14, pose: { x: 540, y: 740, size: 700, power: 0.25 } },
  { at: AT.code - 1, over: 5, pose: { x: 540, y: 960, size: 1500, power: 1.3 } },
];

const wide = pose({ s: 0.92, y: 1215 });
/** Camera on one part of the screen. */
const near = (fx: number, fy: number, s: number, ry = 0, y = 1180) => pose({ fx, fy, s, y, ry });
const PHONE = [
  { at: 0, pose: pose({ x: -440, y: 1215, s: 0.92, ry: 24, rz: -4 }) },
  { at: b(4), over: 20, pose: pose({ x: 150, y: 1215, s: 0.92, ry: 15, rz: -2 }) },
  { at: b(6) - 4, over: 24, pose: pose({ ...wide, ry: 6 }) },
  { at: AT.one + 8, over: 32, pose: near(190, 400, 1.24, 3) },
  { at: b(13) - 4, over: 32, pose: near(190, 620, 1.24, -3) },
  { at: b(21), over: 34, pose: near(206, 690, 1.12, 0, 1215) },
  { at: AT.two - 4, over: 30, pose: { ...wide, ry: -6 } },
  { at: b(30), over: 26, pose: near(150, 540, 1.34, 4) },
  { at: b(33.5), over: 32, pose: near(206, 690, 1.06, 0, 1200) },
  { at: AT.three, over: 34, pose: near(206, 360, 1.22, -3) },
  { at: b(41), over: 34, pose: near(206, 620, 1.18, 3, 1290) },
  { at: b(46), over: 24, pose: near(206, 690, 1.12, 0, 1180) },
  { at: AT.four - 2, over: 30, pose: { ...wide, ry: 5 } },
  { at: b(54) - 6, over: 26, pose: near(206, 690, 1.12, 0, 1200) },
  { at: AT.sent - 2, over: 28, pose: { ...wide, ry: -4 } },
  { at: AT.ride - 2, over: 30, pose: near(206, 470, 1.12, 0) },
];

const Title = () => {
  const f = useFilm();
  const pull = 0.5 * go(f, b(4), 20, EASE.inOut) + 0.5 * go(f, b(6) - 4, 24, EASE.inOut); // two tugs, two bass hits
  const still = f < b(4) ? 1 + (f / b(4)) * 20 : mix(16, 28, go(f, b(4), 60));
  return (
    <>
      {f < b(4) - 1 ? null : (
        <svg width={1080} height={1920} style={{ position: "absolute", overflow: "visible", filter: "drop-shadow(0 8px 10px rgba(0,0,0,.5))" }}>
          <path d={`M${mix(-60, 850, pull)} 1262 Q${mix(330, 1220, pull)} ${1262 + 46 * (1 - go(f, b(4), 8))} ${mix(722, 1595, pull)} 1252`} stroke={C.gold} strokeWidth={9} strokeLinecap="round" fill="none" opacity={go(f, b(4) - 1, 4)} />
        </svg>
      )}
      <Mascot still={Math.min(f < b(4) ? 15 : 28, still)} x={mix(260, 1120, pull)} y={820} width={1080} />
      <Caption bm="Cara tempah" en="" at={-16} until={AT.one} y={225} size={120} />
    </>
  );
};

const STEPS = [
  { at: AT.one, until: AT.two, text: "Pilih majlis" },
  { at: AT.two, until: AT.three, text: "Pilih hidangan" },
  { at: AT.three, until: AT.four, text: "Isi butiran" },
  { at: AT.four, until: AT.sent, text: "Semak & tempah" },
];

const Step = ({ n }: { n: number }) => {
  const f = useFilm();
  const { at, until, text } = STEPS[n];
  const t = bounce(f, at - 2);
  const out = go(f, until - 9, 9, EASE.in);
  return (
    <>
      <div style={{ position: "absolute", left: 540 - 52, top: 112, width: 104, height: 104, borderRadius: "50%", backgroundColor: C.gold, color: C.ink, display: "grid", placeItems: "center", fontFamily: FONT.ui, fontWeight: 800, fontSize: 58, lineHeight: 1, transform: `scale(${t * (1 - out)}) rotate(${(1 - t) * -120}deg)`, boxShadow: "0 14px 50px rgba(255,160,40,.45)" }}>{n + 1}</div>
      <Caption bm={text} en="" at={at + 2} until={until} y={240} size={104} />
    </>
  );
};

const App = () => {
  const f = useFilm();
  const tap = (beat: number) => go(f, b(beat), 10);
  const press = (at: number) => stay(f, at - 2, at + 12, 3);
  const fill = (from: number, length: number) => ({ typed: go(f, from + 5, length, (t) => t), live: stay(f, from, from + length + 18, 7) });
  const pax = Math.round(mix(20, 50, go(f, b(14), b(18) - b(14), EASE.inOut)));
  const ride = mix(0.25, 0.96, go(f, AT.ride, AT.close - AT.ride - 4, EASE.inOut));
  const seen = CHECKS.reduce((sum, at) => sum + go(f, at - 2, 10), 0);
  return (
    <Phone at={poses(f, PHONE)}>
      <Slides screens={[
        { at: 0, node: <EventScreen office={tap(10)} breakfast={tap(12)} pax={pax} box={tap(20)} press={press(b(23.5))} /> },
        { at: AT.two, node: <MenuScreen scroll={0.5 * go(f, b(26) - 9, 20, EASE.inOut) + 0.5 * go(f, b(28) - 9, 20, EASE.inOut)} pick={tap(32)} press={press(b(35.5))} /> },
        { at: AT.three, node: <DetailsScreen name={fill(b(36) + 4, 18)} date={fill(b(38), 12)} time={fill(b(40), 9)} deliver={tap(42)} place={fill(b(44) - 3, 24)} press={press(AT.four - 5)} /> },
        { at: AT.four, node: <ReviewScreen seen={seen} glow={tap(54)} press={press(b(55.5))} /> },
        { at: AT.sent - 2, node: <SentScreen open={bounce(f, AT.sent + 2, 12)} tick={go(f, b(58) - 4, 12)} pdf={go(f, b(58.5), 26)} /> },
        { at: AT.status, node: <StatusScreen reached={go(f, b(62) - 4, 8) + go(f, b(62.5) - 3, 8) + go(f, b(63.5) - 4, 10)} /> },
        { at: AT.ride, node: <TrackScreen ride={ride} drawn={1} swell={beatSwell(f, BASS)} /> },
      ]} />
      <Touch at={b(10)} x={SPOT.office[0]} y={SPOT.office[1]} />
      <Touch at={b(12)} x={SPOT.breakfast[0]} y={SPOT.breakfast[1]} />
      <Touch at={b(14)} x={SPOT.plus[0]} y={SPOT.plus[1]} />
      <Touch at={b(16)} x={SPOT.plus[0]} y={SPOT.plus[1]} />
      <Touch at={b(20)} x={SPOT.box[0]} y={SPOT.box[1]} />
      <Touch at={b(23.5)} x={SPOT.toMenu[0]} y={SPOT.toMenu[1]} />
      <Touch at={b(32)} x={SPOT.dish[0]} y={SPOT.dish[1]} />
      <Touch at={b(35.5)} x={SPOT.toDetails[0]} y={SPOT.toDetails[1]} />
      <Touch at={b(42)} x={SPOT.deliver[0]} y={SPOT.deliver[1]} />
      <Touch at={AT.four - 5} x={SPOT.toReview[0]} y={SPOT.toReview[1]} />
      <Touch at={b(55.5)} x={SPOT.send[0]} y={SPOT.send[1]} />
    </Phone>
  );
};

const After = () => (
  <>
    <Caption bm="Kami hubungi anda" en="" at={AT.sent + 2} until={AT.status} y={190} size={100} />
    <Caption bm="Ikut status" en="" at={AT.status + 2} until={AT.ride} y={190} size={110} />
    <Caption bm="Jejak rider" en="" at={AT.ride + 2} until={AT.close + 20} y={190} size={110} />
  </>
);

const Close = () => {
  const f = useFilm();
  const swell = beatSwell(f, BASS);
  const t = (f - AT.close) / 2;
  const waving = 34 + Math.abs(((t + 11) % 22) - 11);
  return (
    <EndCard at={AT.close} off={AT.off} code={AT.code} swell={swell}
      behind={<Mascot still={waving} x={260} y={mix(740, 385, bounce(f, AT.code + 6))} width={560} />} />
  );
};

export const WalkthroughFilm = () => (
  <AbsoluteFill>
    <Kick hits={BASS} soft={SOFT} power={0.6}>
    <World lights={LIGHTS} />
    <DrumLight hits={DRUMS} vines />
    <Shot name="Phone" from={0} to={AT.close}><Exit until={AT.close}><App /></Exit></Shot>
    <Shot name="Shade" from={AT.one} to={AT.close}><Shade /></Shot>
    <Shot name="0 Title" from={0} to={AT.one}><Title /></Shot>
    {STEPS.map(({ at, until }, n) => <Shot key={n} name={`Step ${n + 1}`} from={at} to={until}><Step n={n} /></Shot>)}
    <Shot name="5 After" from={AT.sent} to={AT.close}><After /></Shot>
    <Shot name="6 Close" from={AT.close} to={WALK_LENGTH}><Close /></Shot>
    <DrumLight hits={DRUMS} />
    </Kick>
    <Finish />
    <Music file="walkthrough-music.mp3" trim={WALK_TRIM} gain={0.78} dip={{ from: AT.off + 1, to: AT.code }} />
    <Sounds cues={CUES} mix={0.68} />
  </AbsoluteFill>
);

const Shade = () => {
  const f = useFilm();
  return <TopShade height={600} strength={go(f, AT.one, 20) * (1 - go(f, AT.close - 9, 9))} />;
};
