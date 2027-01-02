import { AbsoluteFill, Easing, Img, staticFile } from "remotion";
import { SHOW_BASS, SHOW_DRUM, SHOW_SOFT, SHOW_TRIM, showBeat as b } from "../beats";
import { EndCard } from "../kit/EndCard";
import { Icon } from "../kit/Icon";
import { COVER, Dot, type Hop, Into, Iris, type Spot } from "../kit/Dot";
import { MapView, riderAt } from "../kit/MapView";
import { beatSwell, bounce, go, mix, poses, Shot, useFilm, wave } from "../kit/motion";
import { H, onScreen, Phone, pose, W } from "../kit/Phone";
import { CalendarScreen, EventScreen, MENU, MenuScreen, Paper, SPOT } from "../kit/screens";
import { Sign } from "../kit/Sign";
import { type Cue, Sounds } from "../kit/Sounds";
import { BottomShade, DrumLight, Flash, Kick, Music, Photo } from "../kit/stage";
import { Caption, Words } from "../kit/Type";
import { DishCard } from "../kit/ui";
import { Finish, World } from "../kit/World";
import { C, EASE, FONT } from "../theme";

/** 32.6 s. One gold batik flower carries the film: it lights the sign, strikes every feature open, turns into the language switch, the rider and the point of 4.9, and ends as the download code. One feature a bar, the exploded drink gets two; everything that strikes does so on the bass (SHOW_BASS). */
export const SHOW_LENGTH = 978;
const AT = { drink: b(8), menu: b(16), calendar: b(20), theme: b(24), language: b(28), map: b(32), paper: b(36), rating: b(40), sign: b(44), off: b(46.5), code: b(48), end: SHOW_LENGTH };
const BASS = SHOW_BASS.map(b);
const DRUMS = SHOW_DRUM.map(b);
const SOFT = SHOW_SOFT.map(b);

const CUES: Cue[] = [
  ["power", b(4), 0.7], ["power", b(5), 0.7], ["impact", b(6), 0.6], ["whoosh", b(6.5), 0.8], ["riser", b(8)], ["impact", b(8), 0.7], ["swish", b(9)], ["swish", b(10)], ["whoosh", b(11.25)], ["impact", b(12), 0.6], ...[0, 1, 2].map((i): Cue => ["pop", b(12) + 3 + i * 4]), ["punch", b(14.5)], ["gear", b(16)], ["gear", b(18.5), 0.7],
  ...[AT.calendar, AT.theme, AT.language, AT.map].map((at): Cue => ["whoosh", at]), ["ding", b(21.5)], ["click", b(22.5)], ["click", b(26.5)], ["click", b(30.5)], ["ding", b(35), 0.8],
  ["shutter", b(36)], ["camera", b(37)], ["ding", b(38)], ...[0, 1, 2, 3, 4].map((i): Cue => ["ding", b(40) + 8 + i * 4, 0.6]), ["impact", AT.sign, 0.9], ["whoosh", AT.off + 6], ["pop", AT.off + 12, 0.6], ["whoosh", AT.code - 7], ["riser", AT.code, 0.9], ["impact", AT.code], ["ding", AT.code + 16],
  ...[b(4), b(5), b(6), b(12), b(18.5), AT.calendar, AT.theme, AT.paper, AT.rating].map((at): Cue => ["pop", at, 0.5]),
];

const LIGHTS = [
  { at: 0, pose: { x: 540, y: 1500, size: 700, power: 0.4 } },
  { at: AT.drink - 4, over: 10, pose: { x: 540, y: 900, size: 1250, power: 1.1 } },
  { at: AT.menu, over: 14, pose: { x: 200, y: 700, size: 1000, power: 0.8 } },
  { at: AT.calendar, over: 14, pose: { x: 880, y: 1000, size: 1100, power: 0.9 } },
  { at: AT.language, over: 14, pose: { x: 540, y: 820, size: 1150, power: 1.05 } },
  { at: AT.paper, over: 14, pose: { x: 540, y: 1000, size: 1150, power: 0.95 } },
  { at: AT.sign, over: 8, pose: { x: 540, y: 740, size: 1300, power: 1.1 } },
  { at: AT.off, over: 14, pose: { x: 540, y: 740, size: 700, power: 0.25 } },
  { at: AT.code - 1, over: 5, pose: { x: 540, y: 960, size: 1500, power: 1.3 } },
];

const introPhone = (f: number) => poses(f, [
  { at: -1, pose: pose({ fy: 360, y: 930, s: 1.58 }) },
  { at: 0, over: b(6) + 20, pose: pose({ fy: 360, y: 930, s: 1.74 }) },
  { at: b(6.5) - 5, over: 15, pose: pose({ y: 975, ry: 14, rx: 7, rz: -3, s: 1.06 }) },
  { at: b(6.5) + 8, over: 26, pose: pose({ y: 965, ry: 4, rx: 4, rz: -1, s: 1.12 }) },
]);
const Intro = () => {
  const f = useFilm();
  const home = go(f, b(6.5) + 2, 11);
  return (
    <Into at={AT.drink} from={hit(AT.drink)}>
      <Phone at={introPhone(f)}>
        <div style={{ position: "absolute", width: W, height: H, backgroundColor: "#0c0807" }} />
        <div>
          <div style={{ position: "absolute", width: W, height: H, background: "radial-gradient(circle at 50% 42%, #4a2410, #150d0b 70%)" }} />
          <Sign lights={[b(4), b(5), b(6)]} show={-12} x={W / 2} y={360} size={356} swell={f > b(6) ? beatSwell(f, BASS) : 0} />
        </div>
        {home > 0 ? <div style={{ position: "absolute", width: W, height: H, overflow: "hidden", transform: `translateY(${(1 - home) * H}px)` }}><EventScreen office={0} breakfast={go(f, AT.drink - 1, 6)} pax={20} box={0} press={0} /></div> : null}
      </Phone>
    </Into>
  );
};

/** Pieces of the app's exploded teh tarik, at their own places in the picture (768 wide). */
const DRINK = [
  { file: "tea", box: [115, 3, 676] }, { file: "milk", box: [91, 598, 526] },
  { file: "foam", box: [166, 660, 709] }, { file: "mug", box: [236, 959, 618] },
] as const;

/** Dishes of the app's own menu; the glass of teh tarik is the last stop of the reel. */
const REEL = [
  ["asam_pedas", "Asam Pedas"], ["nasi_briyani", "Nasi Briyani"], ["mee_kari", "Mee Kari"], ["soto_ayam", "Soto Ayam"], ["roti_canai", "Roti Canai"], ["nasi_lemak_ayam_goreng", "Nasi Lemak Ayam Goreng"],
  ["kari_kambing", "Kari Kambing"], ["laksa_johor", "Laksa Johor"], ["udang_goreng_tepung", "Udang Goreng Tepung"], ["nasi_goreng_kampung", "Nasi Goreng Kampung"], ["rendang_daging", "Rendang Daging"], ["lontong_singapore", "Lontong Singapore"],
] as const;
/** Stops on beats 9 and 10, then runs through the rest of the menu and brakes on beat 12. */
const reelAt = (f: number) => go(f, b(9) - 8, 9, EASE.inOut) + go(f, b(10) - 8, 9, EASE.inOut) + (REEL.length - 2) * go(f, b(10.5) - 2, b(12) - b(10.5) + 2, Easing.bezier(0.45, 0, 0.3, 1));
/** A stop of the wheel, `d` places away from the middle. */
const onWheel = (d: number) => `translate(${110 * d * d}px, ${640 * d}px) rotate(${-8 * d}deg) scale(${1 - 0.3 * Math.min(2, Math.abs(d))})`;

const Reel = () => {
  const now = reelAt(useFilm());
  return REEL.map(([file, name], i) => {
    const d = i - now;
    if (Math.abs(d) > 2.2) return null;
    return (
      <div key={file} style={{ position: "absolute", left: 0, top: 560, width: 1080, height: 800, transform: onWheel(d), filter: `brightness(${1 - 0.5 * Math.min(1, Math.abs(d))})` }}>
        <Img src={staticFile(`dish/reel-${file}.webp`)} style={{ position: "absolute", left: 200, bottom: 240, width: 680, maxWidth: "none", filter: "drop-shadow(0 30px 30px rgba(0,0,0,.5))" }} />
        <div style={{ position: "absolute", left: 0, right: 0, top: 590, textAlign: "center", fontFamily: FONT.brand, fontSize: 68, color: C.cream, whiteSpace: "nowrap", opacity: 1 - Math.min(1, 1.6 * Math.abs(d)) }}>{name}</div>
      </div>
    );
  });
};

/** The glass closes and the table fills around it: dish, and where it ends up (its middle). */
const TABLE = [[5, 270, 560], [2, 815, 575], [0, 165, 985], [6, 930, 1000], [11, 285, 1420], [9, 800, 1415]] as const;
const Table = ({ at }: { at: number }) => {
  const f = useFilm();
  return TABLE.map(([dish, x, y], i) => {
    const t = f < at ? 0 : bounce(f, at + i * 0.7, 13, 190);
    return t <= 0 ? null : <Img key={dish} src={staticFile(`dish/reel-${REEL[dish][0]}.webp`)} style={{
      position: "absolute", left: x - 210, top: y, width: 420, maxWidth: "none", opacity: Math.min(1, t * 3),
      transform: `translate(${(1 - t) * (540 - x)}px, ${(1 - t) * (1000 - y) + wave(f, 3, i * 0.17) * 8}px) translateY(-50%) scale(${0.3 + 0.7 * t}) rotate(${(1 - t) * (i % 2 ? 90 : -90)}deg)`, filter: "drop-shadow(0 24px 24px rgba(0,0,0,.5))",
    }} />;
  });
};

const Drink = () => {
  const f = useFilm();
  const join = b(14.5);
  const back = go(f, join - 9, 10, EASE.in);
  const k = 1.06;
  const tap = b(12);
  // The glass arrives whole with the reel; the tap opens it, beat 14.5 closes it again.
  const grow = f < join - 2 ? (1 + 0.16 * go(f, AT.drink, tap - AT.drink, (t) => t)) * (1 - go(f, tap, 14)) : bounce(f, join - 2, 11) + 0.16 * go(f, join, AT.menu - join, (t) => t);
  return (
    <Into at={AT.menu} from={hit(AT.menu)}>
      {f < tap ? <Reel /> : null}
      <Table at={join} />
      <AbsoluteFill style={{ transform: f < tap ? onWheel(REEL.length - reelAt(f)) : undefined, opacity: REEL.length - reelAt(f) > 2.2 ? 0 : 1 }}>
      <div style={{ position: "absolute", left: 540 - 400 * k, top: 265 }}>
        {DRINK.map(({ file, box: [x, y, right] }, i) => {
          const mug = file === "mug";
          const t = mug ? 1 : bounce(f, tap + 1 + i * 4, 15, 150);
          const inside = Math.max(1 - t, back);
          if (!mug && f >= join) return null;
          const dx = mug ? 0 : mix(0, 427 - (x + right) / 2, inside);
          const dy = mug ? -330 * grow : mix(0, 890 - y, inside);
          return (
            <Img key={file} src={staticFile(`dish/teh-${file}.webp`)} style={{
              position: "absolute", left: x * k, top: y * k, width: (right - x) * k, maxWidth: "none", opacity: Math.min(1, t * 3),
              transform: `translate(${dx * k}px, ${dy * k + wave(f, 3, i * 0.3) * 9}px) scale(${mug ? 1 + (f < join - 2 ? 0.2 : -0.16) * grow : 1 - 0.75 * inside}) rotate(${(1 - t) * 14 * (i % 2 ? 1 : -1) + wave(f, 4.4, i * 0.2) * 1.6}deg)`,
              filter: "drop-shadow(0 30px 30px rgba(0,0,0,.5))",
            }} />
          );
        })}
      </div>
      </AbsoluteFill>
      <Flash at={tap} power={0.4} />
      <Flash at={join} power={0.45} />
    </Into>
  );
};

const Menu = () => {
  const f = useFilm();
  const run = 0.4 * go(f, AT.menu - 6, 36) + 0.35 * go(f, b(18.5) - 2, 30) + 0.25 * go(f, AT.menu, AT.calendar - AT.menu, (t) => t);
  return (
    <Into at={AT.calendar} from={hit(AT.calendar)}>
      <div style={{ position: "absolute", left: 540, top: 1060, transform: `perspective(1800px) rotateX(${28 - 8 * run}deg) rotateZ(-14deg) scale(${1.25 - 0.1 * run})` }}>
        {[0, 1, 2].map((column) => (
          <div key={column} style={{ position: "absolute", left: -560 + column * 380, top: -1250 + (column % 2 ? -1 : 1) * (run - 0.5) * 900 }}>
            {[...MENU, ...MENU.slice(0, 4)].map((_, i) => {
              const [file, name] = MENU[(i * 5 + column * 4) % MENU.length];
              return <div key={i} style={{ fontFamily: FONT.ui }}><DishCard file={file} name={name} on={0} box={{ x: 0, y: i * 376 - 1500, w: 356, h: 352 }} /></div>;
            })}
          </div>
        ))}
      </div>
      <BottomShade height={960} />
      <Caption bm="70+ menu" en="" at={AT.menu} until={AT.calendar + 20} y={1330} size={150} />
    </Into>
  );
};

const calendarPhone = (f: number) => poses(f, [
  { at: 0, pose: pose({ ry: -14, rx: 7, rz: 3, s: 1.12, fy: 440, y: 960 }) },
  { at: AT.calendar - 4, over: 24, pose: pose({ ry: -6, rx: 5, rz: 1, s: 1.38, fy: 440, y: 960 }) },
  { at: b(21.5) - 8, over: 16, pose: pose({ ry: 5, rx: 4, rz: 0, s: 1.5, fy: 460, y: 950 }) },
  { at: b(22.5) - 7, over: 18, pose: pose({ ry: -5, rx: 2, rz: -1, s: 1.9, fx: SPOT.day[0], fy: SPOT.day[1], y: 940 }) },
  { at: b(22.5) + 11, over: 24, pose: pose({ ry: -7, rx: 2, rz: -1.5, s: 2.02, fx: SPOT.day[0], fy: SPOT.day[1], y: 940 }) },
]);
/** The dot hops over the month: two public holidays, then the day that is chosen. */
const Calendar = () => {
  const f = useFilm();
  return (
    <Into at={AT.theme} from={hit(AT.theme)}>
      <Phone at={calendarPhone(f)}>
        <CalendarScreen stars={bounce(f, AT.calendar, 9)} later={bounce(f, b(21.5), 9)} pick={go(f, b(22.5), 10)} />
      </Phone>
    </Into>
  );
};

/** 0 = night, 1 = day. */
const dayAt = (f: number) => go(f, b(26.5) - 3, 11, EASE.inOut) * (f < AT.language + COVER ? 1 : 0);

const Grade = () => {
  const f = useFilm();
  return <Finish day={dayAt(f) * (1 - go(f, AT.language, 10))} />;
};

const themePhone = (f: number) => poses(f, [
  { at: 0, pose: pose({ y: 1000, ry: 14, rx: 6, s: 0.92 }) },
  { at: AT.theme - 4, over: 26, pose: pose({ y: 985, ry: 8, rx: 3, s: 1.06 }) },
  { at: b(26.5) - 10, over: 38, pose: pose({ y: 975, ry: -10, rx: 3, s: 1.14 }) },
]);
/** Light spreads from the sun button; the night returns with the next scene. */
const Theme = () => {
  const f = useFilm();
  const day = dayAt(f);
  const radius = day * 1150;
  return (
    <Into at={AT.language} from={hit(AT.language)}>
      <AbsoluteFill style={{ opacity: day, background: "radial-gradient(circle 1500px at 540px 760px, #FFFDF8, #F6EFE3 55%, #E9DCC8)" }} />
      <Phone at={themePhone(f)} light={day}>
        <div style={{ position: "absolute", inset: 0, isolation: "isolate" }}><MenuScreen scroll={0} pick={0} press={0} /></div>
        <div style={{ position: "absolute", inset: 0, isolation: "isolate", clipPath: `circle(${radius}px at 335px 61px)` }}><MenuScreen scroll={0} pick={0} press={0} day={1} /></div>
      </Phone>
    </Into>
  );
};

const TRACK = { y: 1430, left: 440, right: 640 };
const languagePhone = (f: number) => poses(f, [
  { at: 0, pose: pose({ fy: 300, y: 560, ry: -12, rx: 6, rz: 2, s: 1.15 }) },
  { at: AT.language - 4, over: 46, pose: pose({ fy: 300, y: 600, ry: -5, rx: 4, rz: 1, s: 1.3 }) },
  { at: b(30.5) - 8, over: 40, pose: pose({ fy: 300, y: 600, ry: 7, rx: 3, rz: -1, s: 1.38 }) },
]);
/** The dot is the knob of the switch; the app turns over into English, line by line. */
const Language = () => {
  const f = useFilm();
  const english = go(f, b(30.5) - 4, 6);
  return (
    <Into at={AT.map} from={hit(AT.map)}>
      <Phone at={languagePhone(f)}><EventScreen office={0} breakfast={1} pax={20} box={0} press={0} turn={go(f, b(30.5) - 2, 20, (t) => t)} /></Phone>
      <BottomShade height={1260} />
      <div style={{ position: "absolute", left: TRACK.left - 90, top: TRACK.y - 90, width: TRACK.right - TRACK.left + 180, height: 180, borderRadius: 90, backgroundColor: C.surface, border: `4px solid ${C.border}`, boxShadow: "inset 0 10px 30px rgba(0,0,0,.45)" }} />
      {["BM", "EN"].map((name, i) => {
        const on = i ? english : 1 - english;
        return <div key={name} style={{ position: "absolute", left: i ? 760 : 80, top: TRACK.y - 75, width: 240, lineHeight: "150px", textAlign: "center", fontFamily: FONT.ui, fontWeight: 800, fontSize: 104, color: C.cream, opacity: 0.35 + 0.65 * on, transform: `scale(${0.86 + 0.14 * on})` }}>{name}</div>;
      })}
    </Into>
  );
};

/** The dot is the rider: it drops onto the road, rides, and leaves from the door. */
const rideOn = (f: number) => 0.3 + 0.3 * go(f, AT.map - 3, b(34.5) - AT.map, (t) => t) + 0.33 * go(f, b(34.5) - 11, 22, EASE.inOut);
const mapZoom = (f: number) => 2.5 + 0.35 * go(f, AT.map, 75, EASE.inOut);
const mapScale = (f: number) => mix(1.2, 1, go(f, AT.map - 2, 24));
const rider = (f: number): Spot => {
  const [x, y] = riderAt(1080, 1920, rideOn(f), mapZoom(f), 0.48);
  return [540 + (x - 540) * mapScale(f), 960 + (y - 960) * mapScale(f)];
};
const Ride = () => {
  const f = useFilm();
  return (
    <Into at={AT.paper} from={hit(AT.paper)}>
      <div style={{ position: "absolute", inset: 0, transform: `scale(${mapScale(f)})` }}>
        <MapView width={1080} height={1920} zoom={mapZoom(f)} centre={0.48} ride={rideOn(f)} bike={f >= AT.map && f < LEAVE ? 1 : 0} drawn={go(f, AT.map - 10, 45, EASE.inOut)} swell={beatSwell(f, BASS)} />
      </div>
      <BottomShade height={1080} />
      <Caption bm="Jejak rider" en="" at={AT.map} until={AT.paper + 20} y={1340} size={130} />
    </Into>
  );
};

const Quotation = () => {
  const f = useFilm();
  return (
    <Into at={AT.rating} from={hit(AT.rating)}>
      {[-1, 1, 0].map((side, i) => {
        const t = bounce(f, AT.paper - 8 + i * 3, 15, 190);
        const fan = go(f, b(37) - 4, 14) + 0.25 * go(f, b(37) + 10, 50, (t) => t);
        const sent = go(f, b(39) + 2 + i * 2, 15, EASE.in);
        return <Paper key={side} width={610} on={side ? 1 : go(f, AT.paper - 3, 36)} style={{ position: "absolute", left: 235, top: 460, filter: side ? "brightness(.72)" : undefined, transform: `translate(${side * 130 * fan}px, ${(1 - t) * 1500 + Math.abs(side) * 36 * fan - sent * 2100}px) rotate(${side * 11 * fan + (1 - t) * 25 + (side ? 0 : wave(f, 4) * 1)}deg)` }} />;
      })}
      {f < b(38) || f >= b(39) ? null : <div style={{ position: "absolute", left: SEAL[0] - 95, top: SEAL[1] - 95, width: 190, height: 190, borderRadius: "50%", backgroundColor: C.green, display: "grid", placeItems: "center", transform: `scale(${(0.5 + 0.5 * bounce(f, b(38) - 2, 10)) * (1 + 0.05 * beatSwell(f, BASS)) * (1 - 0.6 * go(f, b(39) - 6, 6, EASE.in))})`, boxShadow: "0 24px 60px rgba(0,0,0,.5)" }}><Icon name="check" size={110} color={C.cream} width={3} /></div>}
    </Into>
  );
};

const STAR = "M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95z";
/** Size of 4.9 around its own middle, 540 by 770. */
const digits = (f: number) => 1 + 0.05 * go(f, AT.rating, 75, (t) => t) + 0.06 * beatSwell(f, [b(42.5)]);
const point = (f: number): Spot => [540, 770 + 148 * digits(f)];
const Rating = () => {
  const f = useFilm();
  return (
    <Into at={AT.sign} from={hit(AT.sign)}>
      <AbsoluteFill style={{ opacity: 0.42, filter: "blur(5px)" }}><Photo file="nasi-lemak" at={AT.rating - 2} until={AT.sign + COVER} focus={46} /></AbsoluteFill>
      {["4", "9"].map((digit, i) => (
        <div key={digit} style={{ position: "absolute", [i ? "left" : "right"]: 540 + 62, top: 530, fontFamily: FONT.ui, fontSize: 480, fontWeight: 800, lineHeight: 1, color: C.gold, transformOrigin: `${i ? -62 : "calc(100% + 62px)"} 240px`.replace("-62 ", "-62px "), transform: `translateX(${(i ? 1 : -1) * 700 * (1 - go(f, AT.rating - 6, 9))}px) scale(${digits(f)})`, textShadow: "0 12px 60px rgba(0,0,0,.55)" }}>{digit}</div>
      ))}
      <div style={{ position: "absolute", left: 0, right: 0, top: 1050, display: "flex", justifyContent: "center", gap: 20 }}>
        {[0, 1, 2, 3, 4].map((i) => {
          const t = bounce(f, AT.rating + 6 + i * 4, 10);
          return (
            <svg key={i} width={118} height={118} viewBox="0 0 24 24" style={{ transform: `scale(${t * (1 + 0.28 * beatSwell(f, [b(42.5) + i * 2]))}) rotate(${(1 - t) * -90}deg)` }}>
              <path d={STAR} fill={C.surface} /><path d={STAR} fill={C.gold} style={{ clipPath: i === 4 ? "inset(0 10% 0 0)" : undefined }} />
            </svg>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 60, right: 60, top: 1235 }}><Words text="Penarafan Google, Disember 2026" at={AT.rating + 6} until={AT.sign + 20} size={46} weight={500} spacing={-0.01} color={C.sand} /></div>
    </Into>
  );
};

const End = () => {
  const f = useFilm();
  const swell = beatSwell(f, BASS);
  return (
    <EndCard at={AT.sign} off={AT.off} code={AT.code} swell={swell} />
  );
};

const LEAVE = b(36) - 20;
const SEAL: Spot = [851, 1265];
const on = (phone: (f: number) => ReturnType<typeof pose>, x: number, y: number) => (f: number) => onScreen(phone(f), x, y);
const still = (x: number, y: number) => (): Spot => [x, y];
const HOPS: readonly Hop[] = [
  { at: 0, over: 1, arc: 0, size: 108, to: still(300, -140), soft: true },
  { at: b(4), over: 34, arc: 120, size: 108, to: on(introPhone, 176, 268) },
  { at: b(5), over: b(5) - b(4) - 2, arc: 240, size: 108, to: on(introPhone, 300, 322) },
  { at: b(6), over: b(6) - b(5) - 2, arc: 260, size: 108, to: on(introPhone, 206, 398) },
  { at: AT.drink, over: AT.drink - b(6) - 2, arc: 620, size: 108, to: on(introPhone, 85, 487) },
  { at: b(9), over: b(9) - AT.drink - 2, arc: 330, size: 108, to: still(905, 1090) },
  { at: b(10), over: b(10) - b(9) - 2, arc: 360, size: 108, to: still(175, 1090) },
  { at: b(10.5), over: b(10.5) - b(10) - 1, arc: 130, size: 108, to: still(540, 1250) },
  { at: b(12), over: b(12) - b(10.5) - 2, arc: 640, size: 108, to: still(520, 880) },
  { at: b(14.5), over: b(14.5) - b(12) - 8, arc: 620, size: 108, to: still(520, 940) },
  { at: AT.menu, over: AT.menu - b(14.5) - 2, arc: 480, size: 114, to: still(540, 860) },
  { at: b(18.5), over: b(18.5) - AT.menu - 4, arc: 620, size: 114, to: still(560, 900) },
  { at: AT.calendar, over: AT.calendar - b(18.5) - 2, arc: 420, size: 108, to: on(calendarPhone, 260, 397) },
  { at: b(21.5), over: b(21.5) - AT.calendar - 3, arc: 330, size: 108, to: on(calendarPhone, 260, 616) },
  { at: b(22.5), over: b(22.5) - b(21.5) - 2, arc: 260, size: 116, to: on(calendarPhone, SPOT.day[0], SPOT.day[1] + 8) },
  { at: AT.theme, over: AT.theme - b(22.5) - 4, arc: 300, size: 88, to: on(themePhone, 335, 61) },
  { at: b(26.5), over: 26, arc: 150, size: 88, to: on(themePhone, 335, 61) },
  { at: AT.language, over: AT.language - b(26.5) - 5, arc: 160, size: 148, to: still(TRACK.left, TRACK.y) },
  { at: b(30.5), over: 8, arc: 0, size: 148, to: still(TRACK.right, TRACK.y) },
  { at: AT.map, over: AT.map - b(30.5) - 7, arc: 260, size: 150, to: rider },
  { at: AT.paper, over: AT.paper - LEAVE, arc: 420, size: 116, to: still(540, 980) },
  { at: b(38), over: b(38) - AT.paper - 3, arc: 560, size: 120, to: () => SEAL },
  { at: AT.rating, over: AT.rating - b(39), arc: 420, size: 104, to: point },
  { at: AT.sign, over: 13, arc: 190, size: 104, to: point },
];
/** Where the dot strikes at the start of a scene. */
const hit = (at: number): Spot => HOPS.find((hop) => hop.at === at)?.to(at) ?? [540, 960];
const GONE = [[AT.map, LEAVE], [b(38), b(39)], [AT.sign + 1, AT.end]] as const;

export const ShowcaseFilm = () => (
  <AbsoluteFill>
    <Kick hits={BASS} soft={SOFT} power={0.8}>
    <World lights={LIGHTS} />
    <DrumLight hits={DRUMS} vines />
    <Shot name="0 Intro" from={0} to={AT.drink + COVER}><Intro /></Shot>
    <Shot name="1 Exploded drink" from={AT.drink - 2} to={AT.menu + COVER}><Iris at={AT.drink} from={hit(AT.drink)} lights={LIGHTS} drums={DRUMS}><Drink /></Iris></Shot>
    <Shot name="2 Menu" from={AT.menu - 2} to={AT.calendar + COVER}><Iris at={AT.menu} from={hit(AT.menu)} lights={LIGHTS} drums={DRUMS}><Menu /></Iris></Shot>
    <Shot name="3 Calendar" from={AT.calendar - 2} to={AT.theme + COVER}><Iris at={AT.calendar} from={hit(AT.calendar)} lights={LIGHTS} drums={DRUMS}><Calendar /></Iris></Shot>
    <Shot name="4 Dark and light" from={AT.theme - 2} to={AT.language + COVER}><Iris at={AT.theme} from={hit(AT.theme)} lights={LIGHTS} drums={DRUMS}><Theme /></Iris></Shot>
    <Shot name="5 Two languages" from={AT.language - 2} to={AT.map + COVER}><Iris at={AT.language} from={hit(AT.language)} lights={LIGHTS} drums={DRUMS}><Language /></Iris></Shot>
    <Shot name="6 Rider map" from={AT.map - 2} to={AT.paper + COVER}><Iris at={AT.map} from={hit(AT.map)} lights={LIGHTS} drums={DRUMS}><Ride /></Iris></Shot>
    <Shot name="7 Quotation" from={AT.paper - 2} to={AT.rating + COVER}><Iris at={AT.paper} from={hit(AT.paper)} lights={LIGHTS} drums={DRUMS}><Quotation /></Iris></Shot>
    <Shot name="8 Rating" from={AT.rating - 2} to={AT.sign + COVER}><Iris at={AT.rating} from={hit(AT.rating)} lights={LIGHTS} drums={DRUMS}><Rating /></Iris></Shot>
    <Shot name="9 Sign" from={AT.sign - 2} to={AT.end}><Iris at={AT.sign} from={hit(AT.sign)} lights={LIGHTS} drums={DRUMS}><End /></Iris></Shot>
    <Dot hops={HOPS} gone={GONE} drums={DRUMS} />
    <DrumLight hits={DRUMS} />
    </Kick>
    <Grade />
    <Music file="showcase-music.mp3" trim={SHOW_TRIM} dip={{ from: AT.off + 1, to: AT.code }} repeats={[{ at: AT.code, from: b(44) }, { at: b(52), from: b(44) }]} />
    <Sounds cues={CUES} mix={0.34} />
  </AbsoluteFill>
);
