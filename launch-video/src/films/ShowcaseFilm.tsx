import { AbsoluteFill, Img, staticFile } from "remotion";
import { beatList, SHOW_TRIM, showBeat as b } from "../beats";
import { EndCard } from "../kit/EndCard";
import { Icon } from "../kit/Icon";
import { MapView } from "../kit/MapView";
import { beatSwell, bounce, go, mix, poses, Shot, useFilm, wave } from "../kit/motion";
import { H, Phone, pose, Touch, W } from "../kit/Phone";
import { CalendarScreen, EventScreen, MENU, MenuScreen, Paper, SPOT } from "../kit/screens";
import { type Cue, Sounds } from "../kit/Sounds";
import { BottomShade, Exit, Flash, Music, TopShade } from "../kit/stage";
import { Caption, Words } from "../kit/Type";
import { DishCard } from "../kit/ui";
import { Finish, World } from "../kit/World";
import { C, EASE, FONT } from "../theme";

/** 30 s, 48 beats. Two quiet bars, then the drums: one feature a bar, the exploded drink gets two. */
export const SHOW_LENGTH = 1015;
const AT = { drink: b(8), menu: b(16), calendar: b(20), theme: b(24), language: b(28), map: b(32), paper: b(36), rating: b(39), sign: b(43), off: b(46) - 6, code: b(48), end: SHOW_LENGTH };
const BEATS = beatList(b, 54);

const CUES: Cue[] = [
  ["whoosh", 12, 0.7], ["power", b(2), 0.9], ["whoosh", b(5), 0.8], ["riser", b(8)], ["impact", b(8), 0.7], ["click", b(9)], ...[0, 1, 2].map((i): Cue => ["pop", b(9) + 3 + i * 6]), ["punch", b(12)], ["gear", b(16)], ["gear", b(17) + 4, 0.7],
  ...[AT.calendar, AT.theme, AT.language, AT.map].map((at): Cue => ["whoosh", at]), ["ding", b(21)], ["click", b(23) - 6], ["click", b(25)], ["click", b(27)], ["click", b(29)], ["click", b(30)], ["click", b(31)], ["ding", b(35), 0.8],
  ["shutter", b(36)], ["camera", b(37)], ["ding", b(38)], ...[0, 1, 2, 3, 4].map((i): Cue => ["ding", b(39) + 8 + i * 4, 0.6]), ["impact", AT.sign, 0.9], ["whoosh", AT.off + 6], ["pop", AT.off + 12, 0.6], ["whoosh", AT.code - 7], ["riser", AT.code, 0.9], ["impact", AT.code], ["ding", AT.code + 16],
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

const Intro = () => {
  const f = useFilm();
  const phone = poses(f, [
    { at: 0, pose: pose({ y: 1960, ry: 58, rx: 24, rz: -10, s: 0.84 }) },
    { at: 0, over: 50, pose: pose({ y: 1330, ry: 18, rx: 10, rz: -3, s: 0.86 }) },
    { at: AT.drink - 12, over: 12, pose: pose({ y: 960, ry: 0, rx: 0, rz: 0, s: 1.9 }) },
  ]);
  const lit = go(f, b(2), 10);
  const home = go(f, b(5) - 2, 16);
  return (
    <Exit until={AT.drink}>
      <Phone at={phone}>
        <div style={{ position: "absolute", width: W, height: H, backgroundColor: "#0c0807" }} />
        <div style={{ opacity: lit }}>
          <div style={{ position: "absolute", width: W, height: H, background: "radial-gradient(circle at 50% 42%, #4a2410, #150d0b 70%)" }} />
          <Img src={staticFile("brand/neon-sign.webp")} style={{ position: "absolute", left: 16, top: 170, width: 380, filter: `brightness(${0.4 + 0.6 * lit})`, maskImage: "radial-gradient(ellipse 50% 46% at 50% 48%, #000 78%, transparent 100%)" }} />
        </div>
        {home > 0 ? <div style={{ position: "absolute", width: W, height: H, overflow: "hidden", transform: `translateY(${(1 - home) * H}px)` }}><EventScreen office={0} breakfast={0} pax={20} box={0} press={0} /></div> : null}
      </Phone>
      <Caption bm="Satu app, macam-macam ada" en="One app, so much inside" at={2} until={b(7) + 4} y={200} size={61} />
    </Exit>
  );
};

/** Pieces of the app's exploded teh tarik, at their own places in the picture (768 wide). */
const DRINK = [
  { file: "tea", box: [115, 3, 676] }, { file: "milk", box: [91, 598, 526] },
  { file: "foam", box: [166, 660, 709] }, { file: "mug", box: [236, 959, 618] },
] as const;

const Drink = () => {
  const f = useFilm();
  const join = b(12);
  const back = go(f, join - 9, 10, EASE.in);
  const k = 1.06;
  const tap = b(9);
  // Whole glass first; the tap opens it, beat 12 closes it again.
  const grow = f < join - 2 ? 1 - go(f, tap, 14) : bounce(f, join - 2, 11);
  return (
    <Exit until={AT.menu}>
      <div style={{ position: "absolute", left: 540 - 400 * k, top: 110 }}>
        {DRINK.map(({ file, box: [x, y, right] }, i) => {
          const mug = file === "mug";
          const t = bounce(f, mug ? AT.drink - 4 : tap + 1 + i * 6, 15, 150);
          const inside = Math.max(1 - t, back);
          if (!mug && f >= join) return null;
          const dx = mug ? 0 : mix(0, 427 - (x + right) / 2, inside);
          const dy = mug ? -330 * grow : mix(0, 890 - y, inside);
          return (
            <Img key={file} src={staticFile(`dish/teh-${file}.webp`)} style={{
              position: "absolute", left: x * k, top: y * k, width: (right - x) * k, maxWidth: "none", opacity: Math.min(1, t * 3),
              transform: `translate(${dx * k}px, ${(mug ? (1 - t) * 500 : 0) + dy * k + wave(f, 3, i * 0.3) * 9}px) scale(${mug ? 1 + 0.55 * grow : 1 - 0.75 * inside}) rotate(${(1 - t) * 14 * (i % 2 ? 1 : -1) + wave(f, 4.4, i * 0.2) * 1.6}deg)`,
              filter: "drop-shadow(0 30px 30px rgba(0,0,0,.5))",
            }} />
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 540, top: 985, transform: "scale(2.6)" }}><Touch at={tap} x={0} y={0} /></div>
      <Flash at={join} power={0.45} />
      <Caption bm="Ketik hidangan, ia terurai" en="Tap a dish and it comes apart" at={AT.drink + 5} until={AT.menu + 20} y={1590} size={78} />
    </Exit>
  );
};

const Menu = () => {
  const f = useFilm();
  const run = go(f, AT.menu - 4, 110, EASE.out);
  return (
    <Exit until={AT.calendar}>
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
      <BottomShade height={800} />
      <Caption bm="Lebih 70 pilihan menu" en="Over 70 menu choices" at={AT.menu} until={AT.calendar + 20} y={1510} size={92} />
    </Exit>
  );
};

const Calendar = () => {
  const f = useFilm();
  return (
    <Exit until={AT.theme}>
      <Phone at={poses(f, [
        { at: 0, pose: pose({ x: 1500, y: 1100, ry: -50, rz: 8, s: 1.1, fy: 500 }) },
        { at: AT.calendar - 5, over: 20, pose: pose({ ry: -12, rx: 6, rz: 2, s: 1.3, fy: 500, y: 1080 }) },
        { at: b(22), over: 36, pose: pose({ ry: 8, rx: 4, rz: -1, s: 1.38, fy: 510, y: 1060 }) },
      ])}>
        <CalendarScreen stars={bounce(f, b(21) - 3, 9)} pick={go(f, b(23) - 6, 10)} />
        <Touch at={b(23) - 6} x={SPOT.day[0]} y={SPOT.day[1]} />
      </Phone>
      <TopShade height={430} />
      <Caption bm="Cuti umum siap bertanda" en="Public holidays already marked" at={AT.calendar} until={AT.theme + 20} y={140} size={76} />
    </Exit>
  );
};

/** 0 = night, 1 = day. */
const dayAt = (f: number) => go(f, b(25), 15, EASE.inOut) * (1 - go(f, b(27), 15, EASE.inOut));

const Grade = () => <Finish day={dayAt(useFilm())} />;

/** Light spreads from the sun button, then the night returns. */
const Theme = () => {
  const f = useFilm();
  const day = dayAt(f);
  const radius = day * 1150;
  const phone = poses(f, [
    { at: 0, pose: pose({ y: 2400, rx: -20, s: 0.95 }) },
    { at: AT.theme - 5, over: 18, pose: pose({ y: 1170, ry: 10, rx: 3, s: 0.98 }) },
    { at: b(25), over: 40, pose: pose({ y: 1170, ry: -10, rx: 3, s: 1.02 }) },
  ]);
  return (
    <Exit until={AT.language}>
      <AbsoluteFill style={{ opacity: day, background: "radial-gradient(circle 1500px at 540px 760px, #FFFDF8, #F6EFE3 55%, #E9DCC8)" }} />
      <Phone at={phone} light={day}>
        <div style={{ position: "absolute", inset: 0, isolation: "isolate" }}><MenuScreen scroll={0} pick={0} press={0} /></div>
        <div style={{ position: "absolute", inset: 0, isolation: "isolate", clipPath: `circle(${radius}px at 335px 61px)` }}><MenuScreen scroll={0} pick={0} press={0} day={1} /></div>
        <Touch at={b(25)} x={335} y={61} />
        <Touch at={b(27)} x={335} y={61} />
      </Phone>
      <Caption dark={day > 0.5} bm="Gelap atau cerah" en="Dark or light, your call" at={AT.theme} until={AT.language + 20} y={130} size={88} />
    </Exit>
  );
};

const WORDS = [["Tempah", "Order"], ["Jadual", "Calendar"], ["Kisah", "Story"]] as const;
const Language = () => {
  const f = useFilm();
  const english = (b(29) <= f && f < b(30)) || f >= b(31) ? 1 : 0;
  const knob = go(f, b(29) - 3, 9) - go(f, b(30) - 3, 9) + go(f, b(31) - 3, 9);
  const turned = [29, 30, 31].reduce((last, n) => (f >= b(n) - 3 ? b(n) - 3 : last), AT.language - 4);
  return (
    <Exit until={AT.map}>
      {WORDS.map(([bm, en], i) => {
        const t = go(f, turned + i * 3, 13);
        return (
          <div key={bm} style={{ position: "absolute", left: 0, right: 0, top: 290 + i * 235, textAlign: "center", fontFamily: FONT.brand, fontSize: 176, lineHeight: 1.25, color: i === 1 ? C.gold : C.cream, opacity: t, transform: `perspective(1200px) rotateX(${(1 - t) * 88}deg)`, transformOrigin: "50% 100%" }}>{english ? en : bm}</div>
        );
      })}
      <div style={{ position: "absolute", left: 300, top: 1120, width: 480, height: 150, borderRadius: 75, backgroundColor: C.surface, border: `3px solid ${C.border}`, transform: `scale(${bounce(f, AT.language - 2)})` }}>
        <div style={{ position: "absolute", left: 12 + knob * 228, top: 12, width: 222, height: 120, borderRadius: 60, backgroundColor: C.gold, boxShadow: "0 10px 40px rgba(255,160,40,.5)" }} />
        {["BM", "EN"].map((name, i) => <div key={name} style={{ position: "absolute", left: 12 + i * 228, top: 12, width: 222, lineHeight: "120px", textAlign: "center", fontFamily: FONT.ui, fontWeight: 800, fontSize: 56, color: Math.abs(knob - i) < 0.5 ? C.ink : C.muted }}>{name}</div>)}
      </div>
      <Caption bm="Dua bahasa, satu ketikan" en="Two languages, one tap" at={AT.language + 3} until={AT.map + 20} y={1430} size={80} />
    </Exit>
  );
};

const Ride = () => {
  const f = useFilm();
  return (
    <Exit until={AT.paper}>
      <div style={{ position: "absolute", inset: 0, transform: `scale(${mix(1.25, 1, go(f, AT.map - 2, 24))})` }}>
        <MapView width={1080} height={1920} zoom={2.5 + 0.35 * go(f, AT.map, 75, EASE.inOut)} centre={0.48} ride={mix(0.3, 0.93, go(f, AT.map - 8, 86, EASE.inOut))} drawn={go(f, AT.map - 10, 45, EASE.inOut)} swell={beatSwell(f, BEATS)} />
      </div>
      <BottomShade height={800} />
      <Caption bm="Ikut rider di peta" en="Follow your rider on the map" at={AT.map} until={AT.paper + 20} y={1510} size={92} />
    </Exit>
  );
};

const Quotation = () => {
  const f = useFilm();
  return (
    <Exit until={AT.rating}>
      {[-1, 1, 0].map((side, i) => {
        const t = bounce(f, AT.paper - 4 + i * 4, 13, 130);
        const fan = go(f, b(37) - 4, 20);
        return <Paper key={side} width={610} on={side ? 1 : go(f, AT.paper, 48, EASE.inOut)} style={{ position: "absolute", left: 235, top: 290, filter: side ? "brightness(.72)" : undefined, transform: `translate(${side * 130 * fan}px, ${(1 - t) * 1500 + Math.abs(side) * 36 * fan}px) rotate(${side * 11 * fan + (1 - t) * 25 + (side ? 0 : wave(f, 4) * 1)}deg)` }} />;
      })}
      <div style={{ position: "absolute", left: 756, top: 1000, width: 190, height: 190, borderRadius: "50%", backgroundColor: C.green, display: "grid", placeItems: "center", transform: `scale(${bounce(f, b(38) - 3, 10) * (1 + 0.05 * beatSwell(f, BEATS))})`, boxShadow: "0 24px 60px rgba(0,0,0,.5)" }}><Icon name="check" size={110} color={C.cream} width={3} /></div>
      <Caption bm="Sebut harga PDF ke e-mel" en="A PDF quotation in your e-mail" at={AT.paper} until={AT.rating + 20} y={1400} size={76} />
    </Exit>
  );
};

const STAR = "M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95z";
const Rating = () => {
  const f = useFilm();
  return (
    <Exit until={AT.sign}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 530, textAlign: "center", fontFamily: FONT.ui, fontSize: 480, fontWeight: 800, letterSpacing: -30, lineHeight: 1, color: C.gold, transform: `scale(${mix(1.6, 1, go(f, AT.rating - 4, 18))})`, opacity: go(f, AT.rating - 4, 7) }}>{mix(4, 4.9, go(f, AT.rating, 22)).toFixed(1)}</div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1050, display: "flex", justifyContent: "center", gap: 20 }}>
        {[0, 1, 2, 3, 4].map((i) => {
          const t = bounce(f, AT.rating + 6 + i * 4, 10);
          return (
            <svg key={i} width={118} height={118} viewBox="0 0 24 24" style={{ transform: `scale(${t}) rotate(${(1 - t) * -90}deg)` }}>
              <path d={STAR} fill={C.surface} /><path d={STAR} fill={C.gold} style={{ clipPath: i === 4 ? "inset(0 10% 0 0)" : undefined }} />
            </svg>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 60, right: 60, top: 1235 }}><Words text="Penarafan Google, Disember 2026" at={AT.rating + 6} until={AT.sign + 20} size={46} weight={500} spacing={-0.01} color={C.muted} /></div>
    </Exit>
  );
};

const End = () => {
  const f = useFilm();
  const swell = beatSwell(f, BEATS);
  return (
    <EndCard at={AT.sign} off={AT.off} code={AT.code} swell={swell} />
  );
};

export const ShowcaseFilm = () => (
  <AbsoluteFill>
    <World lights={LIGHTS} />
    <Shot name="0 Intro" from={0} to={AT.drink}><Intro /></Shot>
    <Shot name="1 Exploded dish" from={AT.drink} to={AT.menu}><Drink /></Shot>
    <Shot name="2 Menu" from={AT.menu} to={AT.calendar}><Menu /></Shot>
    <Shot name="3 Calendar" from={AT.calendar} to={AT.theme}><Calendar /></Shot>
    <Shot name="4 Dark and light" from={AT.theme} to={AT.language}><Theme /></Shot>
    <Shot name="5 Two languages" from={AT.language} to={AT.map}><Language /></Shot>
    <Shot name="6 Rider map" from={AT.map} to={AT.paper}><Ride /></Shot>
    <Shot name="7 Quotation" from={AT.paper} to={AT.rating}><Quotation /></Shot>
    <Shot name="8 Rating" from={AT.rating} to={AT.sign}><Rating /></Shot>
    <Shot name="9 Sign" from={AT.sign} to={AT.end}><End /></Shot>
    <Grade />
    <Music file="showcase-music.mp3" trim={SHOW_TRIM} dip={{ from: AT.off - 4, to: AT.code }} repeats={[{ at: AT.code, from: b(44) }, { at: b(52), from: b(44) }]} />
    <Sounds cues={CUES} mix={0.34} />
  </AbsoluteFill>
);
