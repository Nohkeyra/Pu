import { AbsoluteFill, Easing, useCurrentFrame } from "remotion";
import { COPY } from "../copy";
import { C, FONT, SVG_SHADOW } from "../theme";
import { BatikFlower, BatikGround, Box, Headline } from "./parts";
import { beat, LEAD, pop, pulse, ramp, SCENE_BEATS, SCENES, shake } from "./timing";

const B = SCENE_BEATS.order;
const TEXT = COPY.order;

const StepTitle = ({ n, bm, en, scale }: { n: number; bm: string; en: string; scale: number }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
    <div style={{
      width: 92, height: 92, borderRadius: "50%", background: C.orange, color: C.cream, border: `4px solid ${C.ink}`, boxSizing: "border-box",
      display: "flex", alignItems: "center", justifyContent: "center", fontSize: 54, fontWeight: 800, flexShrink: 0, transform: `scale(${scale})`,
    }}>{n}</div>
    <div>
      <div style={{ fontSize: 50, lineHeight: "58px", fontWeight: 800, whiteSpace: "nowrap" }}>{bm}</div>
      <div style={{ fontSize: 34, lineHeight: "42px", fontWeight: 600, color: C.mutedOnCream }}>{en}</div>
    </div>
  </div>
);

const Calendar = ({ frame }: { frame: number }) => {
  const picked = pop(frame, beat(B + 3), 9);
  return (
    <div style={{ width: 430, border: `4px solid ${C.ink}`, borderRadius: 20, overflow: "hidden", background: C.white }}>
      <div style={{ background: C.green, color: C.cream, textAlign: "center", fontWeight: 800, fontSize: 36, padding: "10px 0 12px", borderBottom: `4px solid ${C.ink}` }}>{TEXT.month}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", padding: 12, rowGap: 4 }}>
        {Array.from({ length: TEXT.firstWeekday + TEXT.days }, (_, i) => {
          const day = i - TEXT.firstWeekday + 1;
          const on = day === TEXT.day;
          return (
            <div key={i} style={{ position: "relative", height: 60, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 29, fontWeight: 700 }}>
              {on ? <div style={{
                position: "absolute", width: 66, height: 66, borderRadius: 18, background: C.gold, border: `4px solid ${C.ink}`, boxSizing: "border-box",
                transform: `scale(${picked * pulse(frame, 0.1)})`,
              }} /> : null}
              <span style={{ position: "relative", fontWeight: on ? 800 : 600 }}>{day > 0 ? day : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Putrajaya at a glance: the domed mosque by the lake and the cable-stayed bridge. */
const Skyline = ({ frame }: { frame: number }) => {
  const drop = pop(frame, beat(B + 4), 10);
  return (
    <svg width={426} height={430} viewBox="0 0 390 430" preserveAspectRatio="xMidYMid slice" style={{ border: `4px solid ${C.ink}`, borderRadius: 20, background: C.gold, boxSizing: "border-box" }}>
      <g stroke={C.ink} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round">
        <circle cx={310} cy={80} r={38} fill={C.cream} />
        <path d="M-10 330 H400 V440 H-10Z" fill={C.water} />
        <path d="M0 312 H400 V332 H0Z" fill={C.cream} />
        <path d="M300 312 L330 150 L340 150 L332 312Z" fill={C.cream} />
        <path d="M332 165 L236 312 M332 185 L262 312 M333 210 L284 312 M336 165 L396 290" fill="none" />
        <path d="M30 312 V150 L40 122 L50 150 V312Z" fill={C.cream} />
        <path d="M70 312 V246 H220 V312Z" fill={C.cream} />
        <path d="M84 246 C78 186 120 168 145 140 C170 168 212 186 206 246Z" fill={C.orange} />
        <path d="M145 140 V120 M145 142 C120 190 120 220 122 246 M145 142 C170 190 170 220 168 246" fill="none" />
        <path d="M130 312 V282 Q145 262 160 282 V312Z" fill={C.green} />
        <path d="M40 365 H110 M170 385 H260 M290 358 H350" fill="none" stroke={C.cream} />
      </g>
      <g transform={`translate(252 ${306 - (1 - drop) * 340}) scale(${pulse(frame, 0.08)})`} stroke={C.ink} strokeWidth={4} strokeLinejoin="round">
        <path d="M0 0 C-56 -66 -62 -92 -62 -112 A62 62 0 0 1 62 -112 C62 -92 56 -66 0 0Z" fill={C.orange} />
        <g transform="translate(0 -112) scale(0.9)"><BatikFlower petal={C.cream} core={C.gold} /></g>
      </g>
    </svg>
  );
};

const Paper = ({ title, color, children }: { title: string; color: string; children?: React.ReactNode }) => (
  <div style={{ width: 330, height: 410, background: C.white, border: `4px solid ${C.ink}`, borderRadius: 18, boxShadow: `10px 10px 0px ${C.ink}`, overflow: "hidden", boxSizing: "border-box", position: "relative" }}>
    <div style={{ background: color, color: C.cream, fontSize: 38, fontWeight: 800, padding: "14px 22px 16px", borderBottom: `4px solid ${C.ink}`, whiteSpace: "nowrap" }}>{title}</div>
    <div style={{ padding: "22px 22px 0" }}>
      {[0.9, 0.7, 0.8].map((w, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", marginBottom: 20 }}>
          <div style={{ height: 16, width: `${w * 58}%`, background: C.sand, borderRadius: 8 }} />
          <div style={{ height: 16, width: "22%", background: C.ink, borderRadius: 8 }} />
        </div>
      ))}
      <div style={{ borderTop: `4px solid ${C.ink}`, paddingTop: 14, fontSize: 34, fontWeight: 800, display: "flex", justifyContent: "space-between" }}>
        <span>50 pax</span><span>RM 450</span>
      </div>
    </div>
    {children}
  </div>
);

const Stamp = ({ scale, color }: { scale: number; color: string }) => (
  <div style={{
    position: "absolute", right: 14, bottom: 14, width: 104, height: 104, borderRadius: "50%", background: color, border: `4px solid ${C.ink}`, boxSizing: "border-box",
    transform: `scale(${scale}) rotate(-12deg)`, display: "flex", alignItems: "center", justifyContent: "center", color: C.cream, fontSize: 36, fontWeight: 800,
  }}>PDF</div>
);

/** Scene 3: date and place on the first bars, the PDF lands on the song's third drop. */
export const OrderScene = () => {
  const frame = useCurrentFrame() + SCENES.order.from;
  const card1 = pop(frame, SCENES.order.from - 2);
  const card2 = pop(frame, beat(B + 6));
  const DROP = beat(B + 8);
  const pdf = ramp(frame, DROP - 7, DROP, Easing.in(Easing.cubic));
  const quote = pop(frame, beat(B + 7));
  const s = shake(frame, DROP, 14);
  const stamp = pop(frame, beat(B + 9), 9);
  return (
    <AbsoluteFill>
      <BatikGround id="bg-order" color={C.cream} motif="#E83D2022" />
      <AbsoluteFill style={{ transform: `translate(${s.x}px, ${s.y}px)` }}>
        <Headline frame={frame} at={SCENES.order.from - LEAD} bm={TEXT.bm} en={TEXT.en} pill={C.green} top={150} />
        <Box color={C.white} style={{
          position: "absolute", left: 60, right: 60, top: 500, height: 630, padding: "28px 36px", opacity: Math.min(1, card1 * 2),
          transform: `translateX(${(1 - card1) * -500}px) rotate(${(1 - card1) * -8}deg)`,
        }}>
          <StepTitle n={1} bm={TEXT.step1.bm} en={TEXT.step1.en} scale={pulse(frame, 0.08)} />
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24 }}>
            <Calendar frame={frame} />
            <div style={{ position: "relative", height: 430 }}>
              <Skyline frame={frame} />
              <div style={{ position: "absolute", left: 14, right: 14, bottom: 14, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
                {TEXT.areas.map((area, i) => {
                  const p = pop(frame, beat(B + 4 + i));
                  return <div key={area} style={{ background: i ? C.cream : C.ink, color: i ? C.ink : C.cream, border: `4px solid ${C.ink}`, borderRadius: 999, padding: "3px 18px 5px", fontSize: 30, fontWeight: 800, transform: `scale(${p})`, transformOrigin: "left" }}>{area}</div>;
                })}
              </div>
            </div>
          </div>
        </Box>
        <Box color={C.gold} style={{
          position: "absolute", left: 60, right: 60, top: 1180, height: 540, padding: "28px 36px", opacity: Math.min(1, card2 * 2),
          transform: `translateX(${(1 - card2) * 500}px) rotate(${(1 - card2) * 8}deg)`,
        }}>
          <StepTitle n={2} bm={TEXT.step2.bm} en={TEXT.step2.en} scale={pulse(frame, 0.08)} />
        </Box>
        <div style={{ position: "absolute", left: 150, top: 1358, fontFamily: FONT.ui, color: C.ink, opacity: Math.min(1, quote * 2), transform: `translateY(${(1 - quote) * 300}px) rotate(-5deg)` }}>
          <Paper title={TEXT.quote} color={C.green}><Stamp scale={stamp * pulse(frame, 0.08)} color={C.orange} /></Paper>
        </div>
        <div style={{
          position: "absolute", left: 560, top: 1346, fontFamily: FONT.ui, color: C.ink, opacity: pdf > 0 ? 1 : 0,
          transform: `translateY(${(1 - pdf) * -900}px) rotate(${5 - (1 - pdf) * 25}deg) scale(${1 + (1 - pdf) * 0.5})`,
        }}>
          <Paper title={TEXT.invoice} color={C.orange}><Stamp scale={stamp * pulse(frame, 0.08)} color={C.green} /></Paper>
        </div>
        <svg width={1080} height={1920} style={{ position: "absolute", pointerEvents: "none" }}>
          <g style={{ filter: SVG_SHADOW }}>
            <g transform={`translate(985 480) scale(${1.5 * pop(frame, beat(B + 2)) * pulse(frame, 0.06)})`}><BatikFlower petal={C.orange} core={C.gold} /></g>
          </g>
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
