import { Img, staticFile } from "remotion";
import { C, EASE, FONT } from "../theme";
import { Icon } from "./Icon";
import { go, useFilm } from "./motion";

export const W = 412;
export const H = 892;
/** Film pixels for one app pixel when the phone stands at scale 1. */
export const BASE = 1.72;

/** `fx`/`fy` = the app pixel that is held at film position `x`/`y`. */
export type PhonePose = { x: number; y: number; s: number; fx: number; fy: number; rx: number; ry: number; rz: number };
export const pose = (p: Partial<PhonePose>): PhonePose => ({ x: 540, y: 1130, s: 1, fx: W / 2, fy: H / 2, rx: 0, ry: 0, rz: 0, ...p });

/** Where an app pixel lies in the film: the same projection as the phone's own transform below. */
export const onScreen = (at: PhonePose, px: number, py: number): [number, number] => {
  const [a, b, c] = [at.rx, at.ry, at.rz].map((d) => (d * Math.PI) / 180);
  const [u, v] = [(px - at.fx) * BASE, (py - at.fy) * BASE];
  const [x1, y1] = [u * Math.cos(c) - v * Math.sin(c), u * Math.sin(c) + v * Math.cos(c)];
  const [x2, z2] = [x1 * Math.cos(b), -x1 * Math.sin(b)];
  const [y3, z3] = [y1 * Math.cos(a) - z2 * Math.sin(a), y1 * Math.sin(a) + z2 * Math.cos(a)];
  const near = 2600 / (2600 - z3);
  const [ox, oy] = [at.fx * BASE, at.fy * BASE];
  return [ox + (at.x - ox + x2 * at.s) * near, oy + (at.y - oy + y3 * at.s) * near];
};

export const Phone = ({ at, children, light = 0 }: { at: PhonePose; children: React.ReactNode; light?: number }) => (
  <div style={{
    position: "absolute", left: 0, top: 0, width: W * BASE, height: H * BASE, transformStyle: "preserve-3d",
    transform: `perspective(2600px) translate(${at.x - at.fx * BASE}px, ${at.y - at.fy * BASE}px) scale(${at.s}) rotateX(${at.rx}deg) rotateY(${at.ry}deg) rotateZ(${at.rz}deg)`,
    transformOrigin: `${at.fx * BASE}px ${at.fy * BASE}px`,
  }}>
    <div style={{ position: "absolute", inset: 30, borderRadius: 90, boxShadow: "0 70px 130px 20px rgba(0,0,0,.65), 0 0 150px rgba(255,140,40,.16)" }} />
    <div style={{ position: "absolute", inset: -17, borderRadius: 101, background: "linear-gradient(128deg, #8b7d76, #2b2422 16%, #14100f 48%, #3a312e 84%, #a39389)" }} />
    <div style={{ position: "absolute", inset: -13, borderRadius: 97, backgroundColor: "#070505" }} />
    <div style={{ position: "absolute", inset: 0, borderRadius: 84, overflow: "hidden", backgroundColor: C.ink }}>
      <div style={{ zoom: BASE, position: "relative", width: W, height: H, fontFamily: FONT.ui, color: C.cream, overflow: "hidden" }}>
        {children}
        <div style={{ position: "absolute", left: W / 2 - 6, top: 11, width: 12, height: 12, borderRadius: "50%", backgroundColor: "#050404" }} />
      </div>
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(${118 + at.ry}deg, rgba(255,255,255,${0.1 - light * 0.05}), transparent 26%, transparent 74%, rgba(255,255,255,.035))` }} />
    </div>
  </div>
);

/** Status bar and the app's own header. */
export const AppHeader = ({ day = 0 }: { day?: number }) => {
  const ink = day > 0.5 ? C.ink : C.cream;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 92, backgroundColor: day > 0.5 ? "#FFFDF8" : "#1F1817", zIndex: 5, color: ink }}>
      <div style={{ position: "absolute", left: 26, top: 9, fontSize: 13, fontWeight: 700 }}>9:41</div>
      <div style={{ position: "absolute", right: 24, top: 12, display: "flex", gap: 5, alignItems: "flex-end" }}>
        {[5, 7, 9, 11].map((h) => <div key={h} style={{ width: 3, height: h, borderRadius: 1, backgroundColor: ink }} />)}
        <div style={{ width: 22, height: 11, borderRadius: 3.5, border: `1.4px solid ${ink}`, padding: 1.4, marginLeft: 4 }}><div style={{ width: "80%", height: "100%", borderRadius: 1.4, backgroundColor: ink }} /></div>
      </div>
      <Icon name="menu" size={21} style={{ position: "absolute", left: 26, top: 51 }} />
      <Img src={staticFile("brand/wawasan_logo.png")} style={{ position: "absolute", left: 62, top: 43, width: 38, height: 38, objectFit: "contain" }} />
      <div style={{ position: "absolute", left: 107, top: 42, fontFamily: FONT.brand, fontSize: 17.5, lineHeight: 1.15 }}>
        Restoran Wawasan<div style={{ fontSize: 12.5, color: day > 0.5 ? C.green : C.gold }}>pak usop</div>
      </div>
      <Icon name={day > 0.5 ? "moon" : "sun"} size={19} style={{ position: "absolute", right: 68, top: 52 }} />
      <Icon name="ellipsis" size={19} style={{ position: "absolute", right: 26, top: 52 }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2, backgroundImage: `repeating-linear-gradient(90deg, ${C.gold} 0 5px, transparent 5px 9px, ${C.green} 9px 13px, transparent 13px 18px)` }} />
    </div>
  );
};

/** The app's wall behind every screen. */
export const AppWall = ({ day = 0 }: { day?: number }) => (
  <div style={{ position: "absolute", inset: 0, backgroundColor: day > 0.5 ? C.oat : C.ink }}>
    <Img src={staticFile("world/botanical.webp")} style={{ position: "absolute", width: "130%", left: "-15%", opacity: day > 0.5 ? 0.1 : 0.7 }} />
  </div>
);

/** The gold dot of the teaser does every press (app pixels): dot down on `at`, ring out after it. */
export const Touch = ({ at, x, y }: { at: number; x: number; y: number }) => {
  const f = useFilm();
  if (f < at - 12 || f > at + 18) return null;
  const arrive = go(f, at - 12, 11);
  const leave = go(f, at + 5, 10, EASE.in);
  const ring = go(f, at, 18);
  return (
    <div style={{ position: "absolute", left: x, top: y, zIndex: 20 }}>
      <div style={{ position: "absolute", left: -34, top: -34, width: 68, height: 68, borderRadius: "50%", border: `2.5px solid ${C.gold}`, opacity: f < at ? 0 : 0.9 * (1 - ring), transform: `scale(${0.35 + ring * 0.9})` }} />
      <div style={{
        position: "absolute", left: -17 + (1 - arrive) * 26, top: -17 + (1 - arrive) * 44, width: 34, height: 34, borderRadius: "50%", opacity: arrive * (1 - leave),
        backgroundColor: C.gold, border: `2.5px solid ${C.cream}`, transform: `scale(${f >= at - 2 && f < at + 4 ? 0.8 : 1.05})`, boxShadow: "0 0 22px rgba(255,176,46,.9), 0 5px 14px rgba(0,0,0,.45)",
      }} />
    </div>
  );
};
