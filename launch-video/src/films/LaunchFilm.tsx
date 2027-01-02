import { AbsoluteFill, Img, staticFile } from "remotion";
import { LAUNCH_LEVELS, launchBeat as b } from "../beats";
import { MUSIC_TRIM_BEFORE } from "../beatMap";
import { EndCard } from "../kit/EndCard";
import { ExplodedDish } from "../kit/ExplodedDish";
import { drift, Morph, ridden, riderOn, type Shape, songClock } from "../kit/flow";
import { go, mix, poses, Shot, stay, useFilm } from "../kit/motion";
import { AppWall, H, onScreen, Phone, pose, Touch, W } from "../kit/Phone";
import { CalendarScreen, DetailsScreen, EventScreen, MenuScreen, ReviewScreen, SentScreen, SPOT, StatusScreen, TrackScreen } from "../kit/screens";
import { Sign } from "../kit/Sign";
import { type Cue, Sounds } from "../kit/Sounds";
import { Music, TopShade } from "../kit/stage";
import { Caption, Words } from "../kit/Type";
import { Finish, World } from "../kit/World";
import { throughZero, Year } from "../kit/Year";
import { C, EASE, FONT } from "../theme";

/** 34 s: a new app → what it is for → choose → order → it arrives → download.
 *  Every cut stands on a beat the bass or the drum really strikes (bass: 0, 1.5, 3 and 6 of every 8; drum: 1, 2.5, 5). A cut is a fast move that
 *  begins 8 frames early, is fastest on the beat and lands softly; nothing pulses in between. */
export const LAUNCH_LENGTH = 1008;
export const AT = {
  cross: b(1.5), year: b(3), sign: b(6), phone: b(8), event: b(9.5), office: b(11), menu: b(13), pick: b(14),
  dish: b(16), more: b(17.5), most: b(19), price: b(22), date: b(24), day: b(25.5), details: b(27), review: b(29),
  sent: b(32), quote: b(33.5), status: b(35), track: b(38), turn: b(40), near: b(43),
  feast: b(48), feast2: b(49.5), pages: b(51), shop: b(54), close: b(56), off: b(61.5), code: b(64), say: b(66), end: LAUNCH_LENGTH,
};
export const clock = songClock(LAUNCH_LEVELS, b, LAUNCH_LENGTH, -12.5, -20);
const EARLY = 8;
const SNAP = 15;
/** 0 to 1 through a cut; half of it lies on the beat. */
const cut = (f: number, at: number, over = SNAP) => go(f, at - EARLY, over, EASE.snap);

const FLY = { from: b(4.4), over: b(6) - b(4.4) + 3 };
const LIFTS = [AT.dish, AT.dish + 3, AT.more, AT.more + 3, AT.most, AT.most + 3].map((at) => at - 8);

const CUES: Cue[] = [
  ["scratch", AT.cross - 6, 0.8, 9], ["brush", AT.cross + 4, 0.7], ["swish", AT.year - 4, 0.9], ["triangle", AT.sign, 0.6], ["whoosh", AT.phone - 3, 0.9], ["pop", AT.event, 0.7], ["tap", AT.office], ["whoosh", AT.menu - 3, 0.7], ["tap", AT.pick],
  ["whoosh", AT.dish - 3], ["pop", AT.more, 0.7], ["pop", AT.most, 0.7], ["thud", AT.price, 0.5], ["whoosh", AT.date - 3, 0.8], ["tap", AT.day], ["pop", AT.details, 0.6], ["tap", AT.review],
  ["tap", AT.sent, 0.8], ["triangle", AT.sent + 3, 0.7], ["pop", AT.quote, 0.6], ["whoosh", AT.status - 3, 0.7], ["whoosh", AT.track - 3, 0.8], ["swish", AT.turn - 3, 0.5], ["swish", AT.near - 3, 0.5],
  ["whoosh", AT.feast - 3], ["swish", AT.feast2 - 2, 0.7], ["whoosh", AT.pages - 3], ["swish", AT.shop - 2, 0.8], ["whoosh", AT.close - 4, 0.8], ["triangle", AT.close, 0.7], ["build", AT.code, 0.9], ["boom", AT.code], ["thud", AT.code, 0.8], ["bell", AT.say, 0.7],
];

const LIGHTS = [
  { at: 0, pose: { x: 540, y: 900, size: 900, power: 0.45 } },
  { at: AT.sign - 14, over: 28, pose: { x: 540, y: 960, size: 1250, power: 0.95 } },
  { at: AT.phone - 6, over: 24, pose: { x: 880, y: 700, size: 1100, power: 0.9 } },
  { at: AT.menu - 6, over: 24, pose: { x: 180, y: 1200, size: 1100, power: 0.9 } },
  { at: AT.dish - 6, over: 24, pose: { x: 540, y: 1150, size: 1200, power: 1.05 } },
  { at: AT.date - 6, over: 24, pose: { x: 900, y: 1200, size: 1100, power: 0.9 } },
  { at: AT.sent - 6, over: 24, pose: { x: 540, y: 900, size: 1250, power: 1.1 } },
  { at: AT.track - 6, over: 24, pose: { x: 180, y: 900, size: 1100, power: 0.85 } },
  { at: AT.close - 8, over: 24, pose: { x: 540, y: 740, size: 1300, power: 1.05 } },
  { at: AT.off, over: 18, pose: { x: 540, y: 740, size: 700, power: 0.25 } },
  { at: AT.code, over: 24, pose: { x: 540, y: 960, size: 1500, power: 1.2 } },
];

const SWELL = 1.05;
const Hook = () => {
  const f = useFilm();
  const { t, x, inside } = throughZero(f, FLY.from, FLY.over);
  return (
    <>
      <div style={{ position: "absolute", inset: 0, transformOrigin: "540px 960px", transform: `translateX(${x - 540}px) scale(${inside * mix(1, SWELL, go(f, AT.sign, AT.phone - AT.sign - 5, (k) => k))})`, opacity: go(t, 0.12, 0.3) }}>
        <Sign soft lights={[AT.sign - 6, AT.sign - 4, AT.sign - 2]} show={FLY.from} y={960} size={960} />
      </div>
      <Year cross={AT.cross} at={AT.year} under={AT.year + 9} leave={FLY.from} over={FLY.over} />
    </>
  );
};

/** The sign hangs on the phone's opening screen and flies to its place in the header. The phone fills the picture first, so the sign does not move when the phone takes it over. */
const SPLASH = 1.6;
const Splash = () => {
  const f = useFilm();
  const t = cut(f, AT.event, 16);
  return (
    <>
      <div style={{ position: "absolute", inset: 0, zIndex: 5, opacity: 1 - t }}><AppWall /></div>
      <div style={{ position: "absolute", inset: 0, zIndex: 6, opacity: 1 - go(f, AT.event + 2, 6) }}>
        <Sign soft lights={[0, 0, 0]} show={0} x={mix(W / 2, 81, t)} y={mix(H / 2, 62, t)} size={mix((960 * SWELL) / (1.72 * SPLASH), 46, t)} />
      </div>
    </>
  );
};

const press = (f: number, at: number) => stay(f, at - 13, at + 3, 5);
const near = (fx: number, fy: number, s: number, ry: number, y = 1090) => pose({ fx, fy, s, y, ry });
type Key = { at: number; over?: number; pose: ReturnType<typeof pose> };
/** Each key is a cut: the camera is on its way at the beat. */
const keys = (list: readonly (readonly [number, ReturnType<typeof pose>, number?])[]): Key[] => list.map(([at, p, over = 18]) => ({ at: at - EARLY, over, pose: p }));

const ORDER: Key[] = [
  { at: 0, pose: pose({ s: SPLASH, y: 960 }) },
  ...keys([
    [AT.phone, pose({ s: 0.94, y: 1090, ry: -17, rx: 6, rz: 2.5 }), 20],
    [AT.event, pose({ s: 0.98, y: 1090, ry: 12, rx: 4, rz: -1.5 }), 20],
    [AT.office, near(190, 430, 1.14, -6), 20],
    [AT.menu, pose({ s: 1, fx: 190, fy: 470, y: 1100, ry: 13, rx: 4 }), 20],
  ]),
  { at: AT.pick + 2, over: AT.dish - AT.pick - 8, pose: pose({ s: 3.1, fx: SPOT.dish[0], fy: 523, y: 1060 }) },
];
const TO_MENU: Shape = { x: 30, y: 802, w: 352, h: 50, r: 14 };

const Order = () => {
  const f = useFilm();
  const loose = 2 * go(f, AT.phone, 20) * (1 - go(f, AT.pick, 20, EASE.inOut));
  return (
    <AbsoluteFill style={{ opacity: go(f, AT.phone - 16, 8, EASE.inOut) * (1 - go(f, AT.dish - 7, 6, EASE.inOut)) }}>
      <Phone at={drift(poses(f, ORDER, EASE.snap), clock(f), loose)}>
        <Morph over={SNAP} easing={EASE.snap} screens={[
          { at: 0, node: <EventScreen office={go(f, AT.office, 8)} breakfast={go(f, AT.office + 7, 9)} pax={Math.round(mix(20, 50, go(f, AT.office + 4, 20)))} box={go(f, AT.office + 11, 9)} press={press(f, AT.menu)} /> },
          { at: AT.menu - EARLY, from: TO_MENU, node: <MenuScreen scroll={go(f, AT.menu - 3, 14, EASE.snap)} pick={go(f, AT.pick + 2, 9)} press={0} /> },
        ]} />
        {f < AT.event + 9 ? <Splash /> : null}
        <Touch at={AT.office} x={SPOT.office[0]} y={SPOT.office[1]} />
        <Touch at={AT.pick + 2} x={SPOT.dish[0]} y={SPOT.dish[1]} />
      </Phone>
      <TopShade height={500} strength={go(f, AT.event, 12) * (1 - go(f, AT.pick, 12))} />
      <Caption bm="Tempah katering" en="" at={AT.event - 3} until={AT.pick + 2} y={205} size={112} />
    </AbsoluteFill>
  );
};

const BOOK: Key[] = [
  { at: 0, pose: pose({ s: 1, y: 1090, ry: -12, rx: 4, rz: 1.5 }) },
  ...keys([
    [AT.day, near(206, 520, 1.3, 6), 20],
    [AT.details, pose({ s: 1, y: 1090, ry: 13, rx: 3, rz: -1.5 }), 20],
    [AT.review, pose({ s: 1.02, y: 1090, ry: -12, rx: 4, rz: 1.5 }), 20],
    [b(30.5), near(206, 640, 1.12, 0), 30],
    [AT.sent, pose({ s: 1, y: 1090, ry: 8, rx: 3, rz: -1 }), 20],
    [AT.quote, near(206, 505, 1.1, -7, 1130), 20],
    [AT.status, pose({ s: 1, y: 1090, ry: 13, rx: 4, rz: -1.5 }), 20],
    [AT.track, near(206, 440, 1.02, -9), 20],
    [AT.turn, near(206, 420, 1.3, 9), 20],
    [AT.near, near(206, 420, 1.62, -6, 1060), 22],
    [b(46), near(206, 420, 2.1, 0, 1000), 32],
  ]),
];
const bookAt = (f: number) => drift(poses(f, BOOK, EASE.snap), clock(f), 2 * go(f, AT.date, 20) * (1 - go(f, b(45), 20)));
const ride = (f: number) => mix(0.16, 0.86, ridden(clock, f, AT.track - 4, b(47.4)));
const NEXT = { details: { x: 180, y: 508, w: 52, h: 71, r: 7 }, review: { x: 144, y: 818, w: 238, h: 48, r: 14 }, sent: { x: 20, y: 806, w: 372, h: 54, r: 14 }, status: { x: 24, y: 750, w: 364, h: 52, r: 14 }, map: { x: 34, y: 637, w: 50, h: 50, r: 25 } };

/** A scene that opens as a circle round a spot. */
const Circle = ({ at, from, children }: { at: number; from: readonly [number, number]; children: React.ReactNode }) => {
  const t = cut(useFilm(), at);
  return <AbsoluteFill style={{ clipPath: t >= 1 ? undefined : `circle(${t * 2000}px at ${from[0]}px ${from[1]}px)` }}>{children}</AbsoluteFill>;
};

const DAY: [number, number] = onScreen(bookAt(AT.date), SPOT.day[0], SPOT.day[1]);

const Book = () => {
  const f = useFilm();
  const fill = (from: number, length: number) => ({ typed: go(f, from + 2, length, (t) => t), live: stay(f, from, from + length + 14, 6) });
  return (
    <>
      <Phone at={bookAt(f)}>
        <Morph over={SNAP} easing={EASE.snap} screens={[
          { at: 0, node: <CalendarScreen pick={go(f, AT.day, 9)} stars={go(f, AT.date + 4, 14)} /> },
          { at: AT.details - EARLY, from: NEXT.details, node: <DetailsScreen name={fill(AT.details + 1, 9)} date={fill(AT.details + 6, 7)} time={fill(AT.details + 10, 6)} deliver={go(f, AT.details + 13, 7)} place={fill(AT.details + 14, 9)} press={press(f, AT.review)} /> },
          { at: AT.review - EARLY, from: NEXT.review, node: <ReviewScreen seen={6 * go(f, AT.review + 5, 24, (t) => t)} glow={go(f, b(31), 12)} press={press(f, AT.sent)} /> },
          { at: AT.sent - EARLY, from: NEXT.sent, node: <SentScreen open={go(f, AT.sent - 2, 16)} tick={go(f, AT.sent + 2, 12) * 0.9} pdf={go(f, AT.quote - 3, 20)} /> },
          { at: AT.status - EARLY, from: NEXT.status, node: <StatusScreen reached={4 * go(f, AT.status, AT.track - AT.status - 6, EASE.drift)} /> },
          { at: AT.track - EARLY, from: NEXT.map, node: <TrackScreen ride={ride(f)} drawn={1} /> },
        ]} />
        <Touch at={AT.day} x={SPOT.day[0]} y={SPOT.day[1]} />
        <Touch at={AT.sent - 9} x={SPOT.send[0]} y={SPOT.send[1]} />
      </Phone>
      <TopShade height={500} strength={go(f, AT.date, 10)} />
      <Caption bm="Pilih tarikh" en="" at={AT.date - 2} until={AT.details + 4} y={205} size={120} />
      <Caption bm="Siap!" en="" at={AT.sent - 2} until={AT.status + 4} y={190} size={150} />
      <Caption bm="Jejak rider" en="" at={AT.track - 2} until={b(46.5)} y={205} size={120} />
    </>
  );
};

/** The plate takes over from the picture on the card at the same size and place, and ends as small as the day it is booked for. */
const Dish = () => {
  const f = useFilm();
  const plate = poses(f, [
    { at: 0, pose: { x: 540, y: 1060, w: 641 } },
    { at: AT.dish - 7, over: 18, pose: { x: 540, y: 1370, w: 900 } },
    { at: AT.price - 15, over: 20, pose: { x: 540, y: 880, w: 1000 } },
    { at: AT.date - 10, over: 13, pose: { x: DAY[0], y: DAY[1], w: 120 } },
  ], EASE.snap);
  const lean = 2.2 * Math.sin(clock(f) / 30) * go(f, AT.dish, 20) * (1 - go(f, AT.date - 16, 8));
  return (
    <AbsoluteFill style={{ opacity: go(f, AT.dish - 9, 4) * (1 - go(f, AT.date - 4, 5)) }}>
      <div style={{ position: "absolute", inset: 0, transformOrigin: "540px 1100px", transform: `rotate(${lean}deg) scale(${1 + 0.06 * go(f, AT.price, AT.date - AT.price, (t) => t)})` }}>
        <ExplodedDish lifts={LIFTS} land={AT.price} spread={0.8} x={plate.x} y={plate.y} width={plate.w} />
      </div>
      <div style={{ position: "absolute", left: 90, right: 90, top: 250 }}>
        <Words text="Nasi Lemak" at={AT.dish - 4} until={AT.date - 3} size={140} family={FONT.brand} weight={400} spacing={-0.01} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1270 }}>
        <Words text="RM 9 / pax" at={AT.price - 4} until={AT.date - 3} size={165} color={C.gold} gap={2} />
      </div>
    </AbsoluteFill>
  );
};

const FOOD = [
  { at: AT.feast, file: "nasi-lemak", x: 0.54 }, { at: AT.feast2, file: "lontong", x: 0.5 },
] as const;
/** The real dishes, cut straight on the beat: each plate stands exactly where the last one stood. */
const Feast = () => {
  const f = useFilm();
  const now = FOOD.filter(({ at }, i) => i === 0 || f >= at).pop() ?? FOOD[0];
  const tall = 1180;
  const wide = tall * 1.833;
  const close = mix(1.2, 1.04, go(f, now.at - 2, 16)) + 0.0011 * Math.max(0, f - now.at);
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      <Img src={staticFile(`photo/${now.file}.webp`)} style={{
        position: "absolute", left: 540 - wide * now.x, top: 930 - tall * 0.58, width: wide, height: tall, maxWidth: "none", objectFit: "cover",
        transformOrigin: `${now.x * 100}% 58%`, transform: `scale(${close}) rotate(${(close - 1.06) * 14}deg)`, filter: "brightness(1.14) saturate(1.1)", maskImage: "linear-gradient(transparent, #000 16%, #000 84%, transparent)",
      }} />
    </AbsoluteFill>
  );
};

const COLUMNS = [[3, 7, 1, 5], [8, 0, 4, 9], [5, 6, 7, 3], [1, 4, 8, 7], [9, 3, 2, 6]];
/** Every page of the app at once; the columns run past each other. */
const Pages = () => {
  const f = useFilm();
  const back = go(f, AT.pages, 22);
  const run = clock(f) - clock(AT.pages);
  return (
    <AbsoluteFill style={{ backgroundColor: C.night, perspective: 2400 }}>
      <div style={{ position: "absolute", left: 540, top: 960, width: 0, height: 0, transform: `scale(${mix(1.5, 0.66, back)}) rotateX(${20 * back}deg) rotateZ(${-15 * back}deg)` }}>
        {COLUMNS.map((column, c) => column.map((page, r) => (
          <Img key={`${c}-${r}`} src={staticFile(`pages/${page}.webp`)} style={{
            position: "absolute", width: 618, height: 1338, maxWidth: "none", left: (c - 2) * 668 - 309, top: (r - 2) * 1390 - 669 + (c % 2 ? 695 + run * 7 : run * -7), borderRadius: 66, border: "9px solid #0b0808", boxShadow: "0 0 0 2px #5a4d47, 0 40px 80px rgba(0,0,0,.55)", boxSizing: "border-box",
          }} />
        )))}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 640, height: 600, opacity: go(f, AT.pages, 8), background: "radial-gradient(ellipse 62% 50% at 50% 50%, rgba(18,13,12,.86), rgba(18,13,12,.6) 55%, transparent)" }} />
      <Caption bm="Satu app" en="" at={AT.pages - 2} until={AT.shop + 20} y={820} size={200} />
    </AbsoluteFill>
  );
};

/** The owner's photograph of the restaurant (768 × 1344). The camera goes for the name on the wall, which becomes the neon sign. */
const NAME = [632, 372] as const;
const Shop = () => {
  const f = useFilm();
  const into = go(f, AT.close - 8, 16, EASE.snap);
  const s = mix(1.46, 1.68, go(f, AT.shop - 6, AT.close - AT.shop)) * 3.1 ** into;
  return (
    <AbsoluteFill style={{ opacity: 1 - go(f, AT.close - 2, 9, EASE.inOut) }}>
      <Img src={staticFile("photo/restoran.webp")} style={{ position: "absolute", left: mix(1080 - 768 * s, 534 - NAME[0] * s, into), top: mix(Math.min(0, 1920 - 1344 * s) * 0.3, 740 - NAME[1] * s, into), width: 768 * s, height: 1344 * s, maxWidth: "none", filter: `brightness(${mix(1, 0.75, into)}) saturate(1.06)` }} />
    </AbsoluteFill>
  );
};

export const LaunchFilm = () => {
  const f = useFilm();
  return (
    <AbsoluteFill>
      <World lights={LIGHTS} clock={clock(f) * 1.6} />
      <Shot name="1 Year and sign" from={0} to={AT.phone - EARLY}><Hook /></Shot>
      <Shot name="2 Order" from={AT.phone - 16} to={AT.dish + 4}><Order /></Shot>
      <Shot name="4 Book" from={AT.date - EARLY} to={AT.feast + 10}><Circle at={AT.date} from={DAY}><Book /></Circle></Shot>
      <Shot name="3 The dish" from={AT.dish - 9} to={AT.date + 4}><Dish /></Shot>
      <Shot name="5 Feast" from={AT.feast - EARLY} to={AT.pages}><Circle at={AT.feast} from={riderOn(bookAt(AT.feast), ride(AT.feast))}><Feast /></Circle></Shot>
      <Shot name="7 Close" from={AT.close - 14} to={AT.end}><EndCard calm at={AT.close} off={AT.off} code={AT.code} say={AT.say - 4} lights={[AT.close - 2, AT.close, AT.close + 2]} /></Shot>
      <Shot name="6 All pages" from={AT.pages} to={AT.shop}><Pages /></Shot>
      <Shot name="6b The restaurant" from={AT.shop} to={AT.close + 8}><Shop /></Shot>
      <Finish />
      <Music file="bg-music.mp3" trim={MUSIC_TRIM_BEFORE} gain={0.78} dip={{ from: AT.off + 1, to: AT.code }} />
      <Sounds cues={CUES} mix={0.78} />
    </AbsoluteFill>
  );
};
