import { Img, staticFile } from "remotion";
import { C, FONT } from "../theme";
import { Icon } from "./Icon";
import type { IconName } from "./icons";

/** Channels of a hex colour or of an rgb() that blend made, so blends can be nested. */
const hex = (c: string) => (c.startsWith("#") ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : (c.match(/\d+/g) ?? []).map(Number));
/** Blend of two colours. */
export const blend = (a: string, b: string, t: number) => {
  const [x, y] = [hex(a), hex(b)];
  const k = Math.min(1, Math.max(0, t));
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(",")})`;
};

type Box = { x: number; y: number; w: number; h: number };
const place = ({ x, y, w, h }: Box): React.CSSProperties => ({ position: "absolute", left: x, top: y, width: w, height: h });

/** Red card with the restaurant's batik under it. */
export const Batik = ({ box, radius = 18, children }: { box: Box; radius?: number; children?: React.ReactNode }) => (
  <div style={{ ...place(box), borderRadius: radius, overflow: "hidden", background: `linear-gradient(120deg, ${C.orange}, ${C.red})`, color: C.cream, boxShadow: "0 8px 22px rgba(0,0,0,.35)" }}>
    <Img src={staticFile("world/batik.webp")} style={{ position: "absolute", width: "150%", right: "-60%", top: -60, mixBlendMode: "multiply", opacity: 0.5, maskImage: "linear-gradient(90deg, transparent 20%, #000 70%)" }} />
    {children}
  </div>
);

export const Card = ({ box, children, radius = 18, day = 0 }: { box: Box; children?: React.ReactNode; radius?: number; day?: number }) => (
  <div style={{ ...place(box), borderRadius: radius, backgroundColor: blend(C.surface, C.paper, day), border: `1px solid ${blend(C.border, C.line, day)}`, boxShadow: "0 10px 28px rgba(0,0,0,.28)" }}>{children}</div>
);

/** An option of the order form; `on` lights it up. */
export const Option = ({ box, icon, title, note, on, centre = false }: { box: Box; icon: IconName; title: React.ReactNode; note: React.ReactNode; on: number; centre?: boolean }) => (
  <div style={{
    ...place(box), borderRadius: 14, backgroundColor: blend(C.surface, "#483726", on), border: `1.6px solid ${blend(C.border, C.gold, on)}`, padding: centre ? "12px 4px" : "14px 12px",
    textAlign: centre ? "center" : "left", transform: `scale(${1 + 0.035 * Math.sin(Math.min(1, on) * Math.PI)})`, boxShadow: `0 0 ${26 * on}px rgba(255,176,46,${0.28 * on})`,
  }}>
    <Icon name={icon} size={19} color={blend(C.cream, C.gold, on)} />
    <div style={{ fontSize: 13, fontWeight: 700, marginTop: 7, color: blend(C.cream, C.gold, on), whiteSpace: "nowrap" }}>{title}</div>
    <div style={{ fontSize: 11.5, color: C.muted, marginTop: 3, whiteSpace: "nowrap" }}>{note}</div>
    <Tick on={on} style={{ position: "absolute", right: 9, top: 9 }} />
  </div>
);

/** A check mark that writes itself. */
export const Tick = ({ on, size = 14, color = C.gold, style }: { on: number; size?: number; color?: string; style?: React.CSSProperties }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" style={style}>
    <path d="M4 12l5 5L20 6" pathLength={1} strokeDasharray="1 2" strokeDashoffset={1 - on} opacity={on > 0.02 ? 1 : 0} />
  </svg>
);

export const Button = ({ box, label, icon = "arrow-right", press = 0, glow = 0, quiet = false, day = 0 }: { box: Box; label: React.ReactNode; icon?: IconName | null; press?: number; glow?: number; quiet?: boolean; day?: number }) => (
  <div style={{
    ...place(box), borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 12, fontSize: 14.5, fontWeight: 700, whiteSpace: "nowrap",
    backgroundColor: quiet ? blend(C.surface, C.paper, day) : C.gold, color: quiet && day < 0.5 ? C.cream : C.ink, border: quiet ? `1px solid ${blend(C.border, C.line, day)}` : "none",
    transform: `scale(${1 - 0.05 * press})`, boxShadow: quiet ? "none" : `0 8px ${20 + glow * 26}px rgba(255,176,46,${0.18 + glow * 0.4})`,
  }}>{label}{icon ? <Icon name={icon} size={17} width={2.2} /> : null}</div>
);

export const Label = ({ x, y, children, right }: { x: number; y: number; children: React.ReactNode; right?: React.ReactNode }) => (
  <div style={{ position: "absolute", left: x, right: x, top: y, display: "flex", justifyContent: "space-between", fontSize: 13.5, fontWeight: 600 }}>
    <span>{children}</span>{right ? <span style={{ color: C.muted, fontWeight: 500, fontSize: 12 }}>{right}</span> : null}
  </div>
);

/** A form field: placeholder, then text typed letter by letter. */
export const Field = ({ box, icon, hint, text, typed, live }: { box: Box; icon?: IconName; hint: string; text: string; typed: number; live: number }) => {
  const shown = text.slice(0, Math.round(text.length * typed));
  return (
    <div style={{ ...place(box), borderRadius: 14, backgroundColor: blend(C.surface, C.raised, live), border: `1.5px solid ${blend(C.border, C.gold, live)}`, display: "flex", alignItems: "center", padding: "0 15px", fontSize: 14, color: typed > 0 ? C.cream : C.muted, fontWeight: typed > 0 ? 600 : 400 }}>
      <span style={{ flex: 1, whiteSpace: "nowrap" }}>{typed > 0 ? shown : hint}{live > 0.5 && typed < 1 ? <span style={{ color: C.gold }}>|</span> : null}</span>
      {icon ? <Icon name={icon} size={17} color={blend(C.muted, C.gold, live)} /> : null}
    </div>
  );
};

/** One dish of the menu, as in the app's grid. */
export const DishCard = ({ box, file, name, on = 0, day = 0 }: { box: Box; file: string; name: string; on?: number; day?: number }) => (
  <div style={{ ...place(box), borderRadius: 15, overflow: "hidden", backgroundColor: blend(blend(C.surface, C.paper, day), "#483726", on), border: `1.6px solid ${blend(blend(C.border, C.line, day), C.gold, on)}`, boxShadow: `0 0 ${34 * on}px rgba(255,176,46,${0.35 * on})`, transform: `scale(${1 + 0.05 * Math.sin(Math.min(1, on) * Math.PI)})` }}>
    <div style={{ height: box.h * 0.67, display: "grid", placeItems: "center", background: day > 0.5 ? "radial-gradient(circle, #FFFDF8, #F1E6D6)" : "radial-gradient(circle at 50% 55%, #3a2e2b, #1d1615)" }}>
      <Img src={staticFile(`dish/card-${file}.webp`)} style={{ width: box.w * 0.62, maxHeight: box.h * 0.56, objectFit: "contain", transform: `scale(${1 + 0.14 * on})`, filter: "drop-shadow(0 8px 8px rgba(0,0,0,.35))" }} />
    </div>
    <div style={{ padding: "8px 10px", fontSize: box.w * 0.078, fontWeight: 650, lineHeight: 1.2, color: day > 0.5 ? C.ink : C.cream }}>{name}</div>
    <div style={{ position: "absolute", right: 7, top: 7, width: 27, height: 27, borderRadius: "50%", display: "grid", placeItems: "center", backgroundColor: blend(blend(C.surface, C.paper, day), C.gold, on), border: `1px solid ${blend(blend(C.border, C.line, day), C.gold, on)}` }}>
      {on > 0.3 ? <Tick on={on} color={C.ink} size={15} /> : <Icon name="plus" size={14} color={day > 0.5 ? C.ink : C.cream} />}
    </div>
  </div>
);

/** Docked progress card of the order form. */
export const StepBar = ({ step, title, note, fill, file }: { step: number; title: string; note: string; fill: number; file?: string }) => (
  <Batik box={{ x: 14, y: 100, w: 384, h: 72 }}>
    {file ? <Img src={staticFile(`dish/card-${file}.webp`)} style={{ position: "absolute", left: 14, top: 14, width: 50, height: 38, objectFit: "contain" }} /> : null}
    <div style={{ position: "absolute", left: file ? 78 : 18, top: 12, fontSize: 13 }}><b>Langkah {step}/4</b> · {title}<div style={{ marginTop: 3, fontSize: 12.5 }}>{note}</div></div>
    <div style={{ position: "absolute", left: 14, right: 14, bottom: 6, display: "flex", gap: 6 }}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,.28)", overflow: "hidden" }}>
          <div style={{ width: `${Math.min(1, Math.max(0, fill - i)) * 100}%`, height: "100%", backgroundColor: C.cream }} />
        </div>
      ))}
    </div>
  </Batik>
);

export const Title = ({ x, y, children, size = 22 }: { x: number; y: number; children: React.ReactNode; size?: number }) => (
  <div style={{ position: "absolute", left: x, right: x, top: y, fontSize: size, fontWeight: 750, letterSpacing: -0.5, fontFamily: FONT.ui }}>{children}</div>
);
