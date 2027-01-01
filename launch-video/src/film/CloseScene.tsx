import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { COPY } from "../copy";
import { C, FONT, SVG_SHADOW } from "../theme";
import { LAYERS, PLATE } from "./food";
import { BatikGround, BatikSprig, Box, Headline } from "./parts";
import { beat, LEAD, pop, pulse, SCENE_BEATS, SCENES, shake } from "./timing";

const B = SCENE_BEATS.close;
const CTA = beat(B + 4);
const LAST = beat(B + 12);

const TABS = ["Utama", "Tempah", "Jadual", "Profil"];

const App = ({ frame }: { frame: number }) => (
  <div style={{ width: 640, height: 930, background: C.ink, borderRadius: 76, border: `4px solid ${C.ink}`, boxShadow: `10px 10px 0px ${C.ink}`, padding: 20, boxSizing: "border-box", fontFamily: FONT.ui, color: C.cream }}>
    <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 56, overflow: "hidden", background: C.surface }}>
      <div style={{ position: "absolute", left: 200, top: 18, width: 192, height: 36, borderRadius: 18, background: C.ink }} />
      <Img src={staticFile("brand/wawasan_logo.png")} style={{ position: "absolute", left: 186, top: 74, width: 220 }} />
      <div style={{ position: "absolute", top: 272, width: "100%", textAlign: "center", fontFamily: FONT.brand, fontSize: 42 }}>{COPY.brand.name}</div>
      <div style={{ position: "absolute", left: 28, right: 28, top: 346, height: 372, borderRadius: 30, background: C.orange, border: `4px solid ${C.ink}`, boxSizing: "border-box" }}>
        <svg width={530} height={230} viewBox="-400 -190 800 350" style={{ display: "block" }}>
          {PLATE.art}
          {LAYERS.map((l) => <g key={l.id} transform={`translate(${l.onPlate[0]} ${l.onPlate[1]}) scale(${l.onPlate[2]})`}>{l.art}</g>)}
        </svg>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 24px" }}>
          <div style={{ fontWeight: 800, fontSize: 33, lineHeight: "40px" }}>Nasi Lemak<br />Ayam Goreng</div>
          <div style={{ background: C.gold, color: C.ink, border: `4px solid ${C.ink}`, borderRadius: 18, padding: "8px 18px 10px", fontSize: 36, fontWeight: 800, whiteSpace: "nowrap", transform: `scale(${pulse(frame, 0.08)})` }}>RM {COPY.dish.price}</div>
        </div>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 140, background: C.ink, display: "flex", justifyContent: "space-around", alignItems: "center", padding: "0 10px" }}>
        {TABS.map((tab, i) => (
          <div key={tab} style={{ textAlign: "center", color: i === 1 ? C.gold : C.muted, fontWeight: 700, fontSize: 27 }}>
            <svg width={48} height={48} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", margin: "0 auto 4px" }}>
              <path d={["M4 11 L12 4 L20 11 V20 H4Z", "M6 4 V11 M4 4 V9 H8 V4 M6 11 V20 M17 4 C14 7 14 12 17 13 V20", "M4 6 H20 V20 H4Z M4 11 H20 M8 3 V7 M16 3 V7", "M12 4 A4 4 0 1 1 11.9 4 M4 20 C5 14 19 14 20 20"][i]} />
            </svg>{tab}
          </div>
        ))}
      </div>
    </div>
  </div>
);

/** Scene 5: the app, then the button on the last phrase; the closing hit is the song's fifth drop. */
export const CloseScene = () => {
  const frame = useCurrentFrame() + SCENES.close.from;
  const phone = pop(frame, SCENES.close.from - LEAD, 14);
  const cta = pop(frame, CTA, 11);
  const web = pop(frame, CTA + 10);
  const s = shake(frame, CTA, 12);
  const last = frame >= LAST ? 1 + 0.07 * (1 - Math.min(1, (frame - LAST) / 12)) : 1;
  return (
    <AbsoluteFill>
      <BatikGround id="bg-close" color={C.orange} motif="#00000018" rays={C.orangeDeep} />
      <AbsoluteFill style={{ transform: `translate(${s.x}px, ${s.y}px)` }}>
        <Headline frame={frame} at={SCENES.close.from - LEAD} bm={COPY.close.bm} en={COPY.close.en} color={C.cream} top={150} />
        <svg width={1080} height={1920} style={{ position: "absolute" }}>
          {[[130, 760, -30], [950, 1180, 150], [945, 690, 60], [135, 1250, -120]].map(([x, y, r], i) => (
            <g key={i} style={{ filter: SVG_SHADOW }}>
              <g transform={`translate(${x} ${y}) rotate(${r}) scale(${1.7 * pop(frame, beat(B + i)) * pulse(frame, 0.06)})`}><BatikSprig petal={C.gold} core={C.cream} leaf={C.green} /></g>
            </g>
          ))}
        </svg>
        <div style={{ position: "absolute", left: 220, top: 500, transform: `translateY(${(1 - phone) * 900 + Math.sin(frame / 16) * 6}px) rotate(${(1 - phone) * 12 - 2}deg)` }}><App frame={frame} /></div>
        <Box color={C.gold} style={{
          position: "absolute", left: 80, right: 80, top: 1478, height: 176, borderRadius: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 30,
          opacity: Math.min(1, cta * 2), transform: `translateY(${(1 - cta) * 260}px) scale(${(0.7 + 0.3 * cta) * pulse(frame, 0.05) * last})`,
        }}>
          <svg width={92} height={100} viewBox="0 0 92 100"><path d="M12 8 L84 50 L12 92Z" fill={C.orange} stroke={C.ink} strokeWidth={6} strokeLinejoin="round" /></svg>
          <div style={{ whiteSpace: "nowrap" }}>
            <div style={{ fontSize: 52, fontWeight: 800, lineHeight: "62px" }}>{COPY.close.cta.bm}</div>
            <div style={{ fontSize: 38, fontWeight: 600, lineHeight: "46px" }}>{COPY.close.cta.en}</div>
          </div>
        </Box>
        <div style={{ position: "absolute", top: 1688, width: "100%", textAlign: "center", color: C.cream, fontFamily: FONT.ui, fontWeight: 700, fontSize: 40, opacity: web, transform: `translateY(${(1 - web) * 40}px)` }}>{COPY.close.web}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
