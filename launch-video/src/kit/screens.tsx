import { Img, staticFile } from "remotion";
import { C, FONT } from "../theme";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { MapView } from "./MapView";
import { H, W } from "./Phone";
import { AppHeader, AppWall } from "./Phone";
import { Batik, blend, Button, Card, DishCard, Field, Label, Option, StepBar, Tick, Title } from "./ui";

/** The app's screens, redrawn piece by piece so that each part can move. Wording and order follow the app. */

/** Centres of what gets pressed, in app pixels. */
export const SPOT = {
  office: [115, 349], breakfast: [85, 487], plus: [148, 629], box: [297, 739], toMenu: [206, 827],
  dish: [115, 550], toDetails: [266, 842], deliver: [115, 592], toReview: [266, 842], send: [206, 833], day: [206, 543],
} as const;

/** A label of the app in both its languages: it turns over as the change (`turn`, 0 to 1) passes its height on the screen. */
const Two = ({ bm, en, y, turn }: { bm: string; en: string; y: number; turn: number }) => {
  const t = Math.min(1, Math.max(0, turn * 2.1 - y / 800));
  return t <= 0 ? <>{bm}</> : t >= 1 ? <>{en}</> : <span style={{ display: "inline-block", transform: `perspective(300px) rotateX(${t < 0.5 ? t * 180 : (t - 1) * 180}deg)`, color: C.gold }}>{t < 0.5 ? bm : en}</span>;
};

/** `turn` = 1 shows the app's own English wording. */
export const EventScreen = ({ office, breakfast, pax, box, press, turn = 0 }: { office: number; breakfast: number; pax: number; box: number; press: number; turn?: number }) => {
  const two = (y: number, bm: string, en: string) => <Two bm={bm} en={en} y={y} turn={turn} />;
  return (
  <>
    <AppWall />
    <Batik box={{ x: 14, y: 104, w: 384, h: 60 }}>
      <div style={{ position: "absolute", left: 14, top: 11, fontSize: 11, fontWeight: 700, letterSpacing: 1 }}>{two(104, "KATERING · PAK USOP", "CATERING · PAK USOP")}</div>
      <div style={{ position: "absolute", left: 14, top: 29, fontSize: 15.5, fontWeight: 750 }}>{two(125, "Majlis anda, sentuhan kami.", "Your occasion, our touch.")}</div>
      <Img src={staticFile("dish/card-nasi_lemak_ayam_goreng.webp")} style={{ position: "absolute", right: 14, top: 8, width: 64 }} />
    </Batik>
    <div style={{ position: "absolute", left: 28, top: 180, fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
      {two(180, "LANGKAH", "STEP")} 1 / 4 {[1, 0, 0, 0].map((on, i) => <div key={i} style={{ width: 17, height: 6, borderRadius: 3, backgroundColor: on ? C.gold : C.border }} />)}
    </div>
    <Card box={{ x: 14, y: 208, w: 384, h: 664 }} />
    <Title x={30} y={224}>Order</Title>
    <Label x={30} y={278}>{two(278, "Jenis majlis *", "Event type *")}</Label>
    <Option box={{ x: 30, y: 302, w: 170, h: 94 }} icon="briefcase" title={two(320, "Jamuan pejabat", "Office feast")} note={two(340, "Urusan rasmi", "Meetings & corporate")} on={office} />
    <Option box={{ x: 212, y: 302, w: 170, h: 94 }} icon="smile" title={two(320, "Majlis katering", "Catering event")} note={two(340, "Sambutan & kenduri", "Birthday & gatherings")} on={0} />
    <Label x={30} y={418} right={two(418, "Boleh pilih lebih", "Choose one or more")}>{two(418, "Sajian *", "Meals *")}</Label>
    <Option centre box={{ x: 30, y: 442, w: 110, h: 90 }} icon="coffee" title={two(480, "Sarapan", "Breakfast")} note="7 - 10 AM" on={breakfast} />
    <Option centre box={{ x: 151, y: 442, w: 110, h: 90 }} icon="sun" title={two(480, "Tengah hari", "Lunch")} note="12 - 3 PM" on={0} />
    <Option centre box={{ x: 272, y: 442, w: 110, h: 90 }} icon="utensils" title="Hi-Tea" note="3 - 6 PM" on={0} />
    <Label x={30} y={554}>{two(554, "Kuantiti", "Quantity")}</Label>
    <div style={{ position: "absolute", left: 30, top: 606, width: 138, height: 46, borderRadius: 13, border: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 16px", fontSize: 17, fontWeight: 700 }}>
      <Icon name="minus" size={15} />{pax}<Icon name="plus" size={15} color={C.gold} />
    </div>
    <div style={{ position: "absolute", left: 30, top: 578, fontSize: 12, color: C.muted }}>{two(578, "Hari bekerja: dari 1 pax", "Weekdays: from 1 pax")}</div>
    <Label x={30} y={670}>{two(670, "Gaya hidangan *", "Serving style *")}</Label>
    <Option box={{ x: 30, y: 694, w: 170, h: 90 }} icon="utensils-crossed" title={two(710, "Bufet", "Buffet")} note={two(730, "Dulang & meja bufet", "Tray / buffet setup")} on={0} />
    <Option box={{ x: 212, y: 694, w: 170, h: 90 }} icon="package" title="Set box" note={two(730, "Bungkus individu", "Packed boxes")} on={box} />
    <Button box={{ x: 30, y: 802, w: 352, h: 50 }} label={two(800, "Seterusnya: pilih menu", "Next: choose menu")} press={press} glow={box} />
    <AppHeader />
  </>
  );
};

export const MENU = [
  ["nasi_lemak_sambal_sotong", "Nasi Lemak Sambal Sotong"], ["asam_laksa", "Asam Laksa"], ["mee_kari", "Mee Kari"], ["lontong_singapore", "Lontong Singapore"],
  ["soto_ayam", "Soto Ayam"], ["mee_soto", "Mee Soto"], ["nasi_lemak_ayam_goreng", "Nasi Lemak Ayam Goreng"], ["mee_siam", "Mee Siam"],
  ["mee_rebus", "Mee Rebus"], ["bihun_goreng", "Bihun Goreng"], ["maggi_goreng", "Maggi Goreng"], ["bubur_ayam", "Bubur Ayam"],
] as const;

/** `scroll` = 1 puts Nasi Lemak Ayam Goreng in the middle of the screen. */
export const MenuScreen = ({ scroll, pick, press, day = 0, pax = 50 }: { scroll: number; pick: number; press: number; day?: number; pax?: number }) => (
  <>
    <AppWall day={day} />
    <div style={{ position: "absolute", left: 0, top: -scroll * 406, width: W }}>
      <Title x={30} y={196}><span style={{ color: day > 0.5 ? C.ink : C.cream }}>Pilih hidangan</span></Title>
      <div style={{ position: "absolute", left: 30, top: 236, width: 352, height: 44, borderRadius: 13, backgroundColor: blend(C.surface, C.paper, day), border: `1px solid ${blend(C.border, C.line, day)}`, display: "flex", alignItems: "center", gap: 12, padding: "0 14px", color: day > 0.5 ? C.inkSoft : C.muted, fontSize: 13.5 }}><Icon name="search" size={17} />Cari dalam menu...</div>
      <div style={{ position: "absolute", left: 30, top: 294, display: "flex", gap: 9 }}>
        {["Semua", "Sarapan", "Minuman"].map((name, i) => <div key={name} style={{ padding: "8px 14px", borderRadius: 11, fontSize: 12.5, fontWeight: 600, border: `1.4px solid ${i ? blend(C.border, C.line, day) : C.gold}`, backgroundColor: blend(C.surface, C.paper, day), color: day > 0.5 ? C.ink : C.cream }}>{name}</div>)}
      </div>
      {MENU.map(([file, name], i) => (
        <DishCard key={file} day={day} file={file} name={name} on={i === 6 ? pick : 0} box={{ x: i % 2 ? 212 : 30, y: 346 + Math.floor(i / 2) * 176, w: 170, h: 164 }} />
      ))}
    </div>
    <StepBar step={2} title="Menu" note={`${pax} pax · ${pick > 0.5 ? 1 : 0} pilihan · Set box`} fill={2} file="nasi_lemak_ayam_goreng" />
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 120, background: `linear-gradient(transparent, ${day > 0.5 ? C.oat : C.ink} 45%)` }} />
    <Button quiet day={day} box={{ x: 24, y: 818, w: 110, h: 48 }} label="Kembali" icon={null} />
    <Button box={{ x: 144, y: 818, w: 244, h: 48 }} label="Seterusnya: butiran" press={press} glow={pick} />
    <AppHeader day={day} />
  </>
);

export type Fill = { typed: number; live: number };
export const DetailsScreen = ({ name, date, time, deliver, place, press }: { name: Fill; date: Fill; time: Fill; deliver: number; place: Fill; press: number }) => (
  <>
    <AppWall />
    <Card box={{ x: 14, y: 186, w: 384, h: 690 }} />
    <Title x={30} y={200} size={20}>Butiran tempahan</Title>
    <Label x={30} y={244}>Nama anda (PIC) *</Label>
    <Field box={{ x: 30, y: 268, w: 352, h: 48 }} hint="Contoh: Ahmad bin Abdullah" text="Ahmad bin Abdullah" icon="user-round" {...name} />
    <Label x={30} y={336} right="Min. 12 jam awal">Tarikh majlis *</Label>
    <Field box={{ x: 30, y: 360, w: 352, h: 48 }} hint="Pilih tarikh" text="14 Jan 2027" icon="calendar-days" {...date} />
    <Label x={30} y={428}>Masa majlis *</Label>
    <Field box={{ x: 30, y: 452, w: 352, h: 48 }} hint="Pilih masa" text="8:30 AM" icon="clock" {...time} />
    <Label x={30} y={520}>Kaedah penghantaran *</Label>
    <Option box={{ x: 30, y: 546, w: 170, h: 92 }} icon="truck" title="Hantar ke lokasi" note="Dihantar ke majlis" on={deliver} />
    <Option box={{ x: 212, y: 546, w: 170, h: 92 }} icon="store" title="Ambil sendiri" note="Presint 2, Putrajaya" on={0} />
    <Label x={30} y={660}>Lokasi majlis *</Label>
    <Field box={{ x: 30, y: 684, w: 352, h: 50 }} hint="cth: Dewan Banquet, Putrajaya" text="Dewan Banquet, Putrajaya" icon="map-pin" {...place} />
    <div style={{ position: "absolute", left: 30, top: 748, display: "flex", gap: 9, fontSize: 13, fontWeight: 600, alignItems: "center" }}><Icon name="map-pin" color={C.gold} size={17} />Pilih pada peta</div>
    <StepBar step={3} title="Butiran" note="50 pax · 1 pilihan · Set box" fill={3} file="nasi_lemak_ayam_goreng" />
    <Button quiet box={{ x: 30, y: 818, w: 104, h: 48 }} label="Kembali" icon={null} />
    <Button box={{ x: 144, y: 818, w: 238, h: 48 }} label="Seterusnya: semak" press={press} glow={place.typed} />
    <AppHeader />
  </>
);

/** `seen` counts the rows that have been read through. */
export const ReviewScreen = ({ seen, press, glow }: { seen: number; press: number; glow: number }) => {
  const rows: [IconName, string, string][] = [
    ["briefcase", "Jenis majlis", "Jamuan pejabat"], ["coffee", "Sajian", "Sarapan"], ["user-round", "Kuantiti", "50 pax"],
    ["package", "Gaya hidangan", "Set box"], ["calendar-days", "Tarikh & masa", "14 Jan 2027, 8:30 AM"], ["map-pin", "Lokasi", "Dewan Banquet, Putrajaya"],
  ];
  return (
    <>
      <AppWall />
      <Title x={24} y={194}>Semak & sahkan</Title>
      <Card box={{ x: 14, y: 240, w: 384, h: 366 }} />
      {rows.map(([icon, name, value], i) => {
        const on = Math.min(1, Math.max(0, seen - i));
        return (
          <div key={name} style={{ position: "absolute", left: 28, right: 28, top: 254 + i * 57, height: 48, display: "flex", alignItems: "center", gap: 13, borderBottom: i < 5 ? `1px solid ${C.border}` : "none", paddingBottom: 6 }}>
            <div style={{ width: 34, height: 34, borderRadius: 11, display: "grid", placeItems: "center", backgroundColor: blend(C.raised, "#4B3925", on) }}><Icon name={icon} size={17} color={blend(C.muted, C.gold, on)} /></div>
            <div style={{ flex: 1 }}><div style={{ fontSize: 11, color: C.muted }}>{name}</div><div style={{ fontSize: 14, fontWeight: 650 }}>{value}</div></div>
            <Tick on={on} size={17} color={C.gold} />
          </div>
        );
      })}
      <Card box={{ x: 14, y: 622, w: 384, h: 118 }}>
        <Img src={staticFile("dish/card-nasi_lemak_ayam_goreng.webp")} style={{ position: "absolute", left: 16, top: 22, width: 122 }} />
        <div style={{ position: "absolute", left: 156, top: 30, fontSize: 11, color: C.muted }}>Hidangan<div style={{ fontSize: 16, fontWeight: 700, color: C.cream, lineHeight: 1.25, marginTop: 4 }}>Nasi Lemak<br />Ayam Goreng</div></div>
      </Card>
      <Button box={{ x: 20, y: 806, w: 372, h: 54 }} label="Tempah" press={press} glow={glow} icon={null} />
      <StepBar step={4} title="Semak" note="50 pax · 1 pilihan · Set box" fill={4} file="nasi_lemak_ayam_goreng" />
      <AppHeader />
    </>
  );
};

export const SentScreen = ({ open, tick, pdf }: { open: number; tick: number; pdf: number }) => (
  <>
    <AppWall />
    <Img src={staticFile("dish/lunchbox.webp")} style={{ position: "absolute", left: 24, top: 150 + (1 - open) * 120, width: 364, opacity: Math.min(1, open * 2), transform: `scale(${0.7 + 0.3 * open})`, filter: "drop-shadow(0 26px 26px rgba(0,0,0,.5))" }} />
    <div style={{ position: "absolute", left: W / 2 - 34, top: 362, width: 68, height: 68, borderRadius: "50%", backgroundColor: C.green, display: "grid", placeItems: "center", transform: `scale(${Math.min(1.15, tick * 1.1)})`, boxShadow: "0 0 50px rgba(24,107,69,.8)" }}><Tick on={tick} color={C.cream} size={36} /></div>
    <div style={{ position: "absolute", left: 20, right: 20, top: 452, textAlign: "center" }}>
      <div style={{ fontFamily: FONT.brand, fontSize: 27 }}>Tempahan dihantar!</div>
      <div style={{ fontSize: 14, color: C.muted, marginTop: 12, lineHeight: 1.5 }}>Menunggu semakan.<br />Kami akan hubungi anda.</div>
    </div>
    <Card box={{ x: 24, y: 590, w: 364, h: 120 }}>
      <Paper width={66} on={pdf} style={{ position: "absolute", left: 20, top: 16 }} />
      <div style={{ position: "absolute", left: 108, top: 36, fontSize: 16, fontWeight: 700 }}>Sebut harga (PDF)<div style={{ fontSize: 12.5, fontWeight: 500, color: C.muted, marginTop: 5 }}>Terus ke e-mel anda</div></div>
    </Card>
    <Button box={{ x: 24, y: 750, w: 364, h: 52 }} label="Lihat tempahan ini" />
    <AppHeader />
  </>
);

/** A quotation as a drawing: no number and no amount, because those belong to real orders only. */
export const Paper = ({ width, on, style }: { width: number; on: number; style?: React.CSSProperties }) => {
  const u = width / 100;
  const bar = (w: number, color: string, i: number, h = 3.4) => <div style={{ width: w * u * Math.min(1, Math.max(0, on * 9 - i)), height: h * u, borderRadius: 2 * u, backgroundColor: color }} />;
  return (
    <div style={{ width, height: width * 1.36, backgroundColor: "#FFFDF8", borderRadius: 4 * u, padding: 9 * u, boxShadow: `0 ${8 * u}px ${20 * u}px rgba(0,0,0,.45)`, ...style }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Img src={staticFile("brand/wawasan_logo.png")} style={{ width: 23 * u }} />
        <div style={{ fontSize: 7.4 * u, fontWeight: 800, color: C.ink, letterSpacing: 0.3 * u, fontFamily: FONT.ui }}>SEBUT HARGA</div>
      </div>
      <div style={{ height: 1.4 * u, backgroundColor: C.orange, margin: `${4 * u}px 0 ${6 * u}px` }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4 * u }}>
        {bar(48, C.inkSoft, 0)}{bar(34, C.line, 1)}
        <div style={{ height: 4 * u }} />
        {[44, 36, 48, 40, 30].map((w, i) => <div key={i} style={{ display: "flex", justifyContent: "space-between" }}>{bar(w, C.line, 1.5 + i)}{bar(14, C.line, 2 + i)}</div>)}
        <div style={{ height: 3 * u }} />
        <div style={{ display: "flex", justifyContent: "flex-end" }}>{bar(38, C.gold, 7, 9)}</div>
      </div>
    </div>
  );
};

const HOLIDAYS = [1, 22];
/** January 2027 as the app draws it: today ringed, public holidays starred. */
export const CalendarScreen = ({ pick, stars, later = stars }: { pick: number; stars: number; /** The second star, when it comes on its own. */ later?: number }) => {
  const cells = new Array(35).fill(0).map((_, i) => i - 3);
  return (
    <>
      <AppWall />
      <Batik box={{ x: 14, y: 106, w: 384, h: 72 }}>
        <div style={{ textAlign: "center", fontSize: 20, lineHeight: "72px", fontWeight: 600 }}>Januari 2027</div>
        {(["chevron-left", "chevron-right"] as const).map((name, i) => <div key={name} style={{ position: "absolute", top: 13, [i ? "right" : "left"]: 13, width: 46, height: 46, borderRadius: 12, backgroundColor: "rgba(255,255,255,.14)", border: "1px solid rgba(255,255,255,.3)", display: "grid", placeItems: "center" }}><Icon name={name} size={19} /></div>)}
      </Batik>
      <Card box={{ x: 14, y: 192, w: 384, h: 112 }}>
        <div style={{ padding: "17px 18px", fontSize: 18, fontWeight: 700 }}>
          {pick > 0.5 ? "14 Jan 27" : "01 Jan 27"} <span style={{ fontWeight: 500, color: C.muted, fontSize: 15 }}>{pick > 0.5 ? "Khamis" : "Jumaat"}</span>
          <div style={{ fontSize: 13.5, marginTop: 9, color: pick > 0.5 ? C.muted : C.gold, fontWeight: pick > 0.5 ? 500 : 700 }}>{pick > 0.5 ? "Tiada tempahan untuk tarikh ini." : "Tahun Baharu 2027"}</div>
        </div>
      </Card>
      <Card box={{ x: 14, y: 318, w: 384, h: 418 }} />
      {["I", "S", "R", "K", "J", "S", "A"].map((d, i) => <div key={i} style={{ position: "absolute", left: 20 + i * 53.4, top: 332, width: 51, textAlign: "center", fontSize: 12.5, fontWeight: 700, color: i > 4 ? C.orange : C.muted }}>{d}</div>)}
      {cells.map((day, i) => {
        const real = day > 0;
        const star = HOLIDAYS.includes(day);
        const chosen = day === 14 ? pick : 0;
        const shine = day === 22 ? later : stars;
        return (
          <div key={i} style={{ position: "absolute", left: 20 + (i % 7) * 53.4, top: 362 + Math.floor(i / 7) * 73, width: 52, height: 71, borderRadius: 7, backgroundColor: chosen ? blend(C.surface, "#5A431F", chosen) : star ? "#3B2F24" : real ? "#332B2A" : "#2A2322", border: `2px solid ${chosen ? blend(C.surface, C.gold, chosen) : "transparent"}`, transform: `scale(${1 + 0.16 * Math.sin(Math.min(1, chosen) * Math.PI) + 0.06 * chosen})`, zIndex: chosen ? 2 : 1 }}>
            <div style={{ padding: "7px 7px", fontSize: 14, fontWeight: 700, color: !real ? C.border : star || chosen ? C.gold : i % 7 > 4 ? "#F0705A" : C.cream }}>{real ? day : 31 + day}</div>
            {star ? <Icon name="sparkles" size={17} color={C.gold} style={{ position: "absolute", right: 7, bottom: 8, transform: `scale(${shine}) rotate(${(1 - shine) * -90}deg)` }} /> : null}
          </div>
        );
      })}
      <div style={{ position: "absolute", left: 24, top: 752, display: "flex", gap: 20, fontSize: 12.5, color: C.muted, alignItems: "center" }}>
        <span style={{ display: "flex", gap: 7, alignItems: "center" }}><Icon name="sparkles" size={15} color={C.gold} />Cuti umum</span>
        <span style={{ display: "flex", gap: 7, alignItems: "center" }}><span style={{ width: 13, height: 13, borderRadius: 4, border: `2px solid ${C.gold}` }} />Dipilih</span>
      </div>
      <AppHeader />
    </>
  );
};

/** Steps of an order as the customer sees them. `reached` 0 to 4. */
export const StatusScreen = ({ reached }: { reached: number }) => {
  const steps: [IconName, string, string][] = [
    ["check", "Diterima", "Tempahan sampai kepada kami"], ["shield-check", "Diluluskan", "Disemak dan disahkan"],
    ["file-text", "Diinvois", "Invois boleh dimuat turun"], ["truck", "Dihantar", "Ikut rider di peta"],
  ];
  return (
    <>
      <AppWall />
      <Title x={24} y={116} size={24}>Tempahan saya</Title>
      <Card box={{ x: 14, y: 166, w: 384, h: 132 }}>
        <Img src={staticFile("dish/card-nasi_lemak_ayam_goreng.webp")} style={{ position: "absolute", left: 16, top: 26, width: 124 }} />
        <div style={{ position: "absolute", left: 158, top: 28, fontSize: 16.5, fontWeight: 700, lineHeight: 1.3 }}>Nasi Lemak<br />Ayam Goreng<div style={{ fontSize: 12.5, fontWeight: 500, color: C.muted, marginTop: 6 }}>50 pax · 14 Jan 2027</div></div>
      </Card>
      <Card box={{ x: 14, y: 314, w: 384, h: 430 }} />
      <div style={{ position: "absolute", left: 57, top: 374, width: 4, height: 290, borderRadius: 2, backgroundColor: C.border }}><div style={{ width: "100%", height: `${Math.min(1, Math.max(0, (reached - 1) / 3)) * 100}%`, borderRadius: 2, backgroundColor: C.gold, boxShadow: `0 0 14px ${C.gold}` }} /></div>
      {steps.map(([icon, name, note], i) => {
        const on = Math.min(1, Math.max(0, reached - i));
        return (
          <div key={name} style={{ position: "absolute", left: 34, top: 346 + i * 97, display: "flex", alignItems: "center", gap: 20 }}>
            <div style={{ width: 50, height: 50, borderRadius: "50%", display: "grid", placeItems: "center", backgroundColor: blend(C.raised, C.gold, on), border: `3px solid ${blend(C.border, C.gold, on)}`, transform: `scale(${1 + 0.22 * Math.sin(on * Math.PI)})`, boxShadow: `0 0 ${26 * on}px rgba(255,176,46,${0.5 * on})` }}><Icon name={icon} size={23} color={blend(C.muted, C.ink, on)} width={2.3} /></div>
            <div style={{ fontSize: 18, fontWeight: 700, color: blend(C.muted, C.cream, on) }}>{name}<div style={{ fontSize: 13, fontWeight: 500, color: C.muted, marginTop: 3 }}>{note}</div></div>
          </div>
        );
      })}
      <AppHeader />
    </>
  );
};

export const TrackScreen = ({ ride, drawn, swell, sheet = 1, zoom = 1.15 }: { ride: number; drawn: number; swell: number; sheet?: number; zoom?: number }) => {
  const there = ride > 0.925;
  return (
    <>
      <MapView width={W} height={H} ride={ride} drawn={drawn} swell={swell} zoom={zoom} centre={0.47} arrived={there ? 1 : 0} />
      <div style={{ position: "absolute", left: 24, top: 52, display: "flex", alignItems: "center", gap: 14 }}>
        <Icon name="arrow-left" size={22} /><div style={{ fontSize: 19, fontWeight: 750 }}><div style={{ fontSize: 10.5, letterSpacing: 1.2, color: C.gold, marginBottom: 2 }}>WAWASAN · PENGHANTARAN</div>Jejak pesanan</div>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: H - 218 * sheet, height: 240, borderRadius: "26px 26px 0 0", backgroundColor: C.surface, borderTop: `1px solid ${C.border}`, boxShadow: "0 -14px 40px rgba(0,0,0,.45)" }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, margin: "10px auto" }} />
        <div style={{ position: "absolute", left: 24, top: 30, fontSize: 20, fontWeight: 750, letterSpacing: -0.4 }}>{there ? "Pesanan telah dihantar" : "Rider anda dalam perjalanan"}</div>
        <div style={{ position: "absolute", left: 24, top: 60, fontSize: 13, color: C.muted }}>Lokasi daripada GPS telefon rider</div>
        <div style={{ position: "absolute", left: 46, right: 46, top: 103, height: 4, borderRadius: 2, backgroundColor: C.border }}><div style={{ width: `${(0.5 + 0.5 * ride) * 100}%`, height: "100%", borderRadius: 2, backgroundColor: C.gold }} /></div>
        {([["check", "Disahkan", 1], ["truck", "Perjalanan", 1], ["map-pin", "Dihantar", there ? 1 : 0]] as const).map(([icon, name, on], i) => (
          <div key={name} style={{ position: "absolute", left: [14, 156, 298][i], width: 100, top: 86, textAlign: "center", fontSize: 12.5, fontWeight: 650, color: on ? C.cream : C.muted }}>
            <div style={{ width: 38, height: 38, borderRadius: "50%", margin: "0 auto 8px", display: "grid", placeItems: "center", backgroundColor: on ? C.gold : C.raised, border: `3px solid ${C.surface}` }}><Icon name={icon} size={18} color={on ? C.ink : C.muted} width={2.3} /></div>{name}
          </div>
        ))}
      </div>
    </>
  );
};
