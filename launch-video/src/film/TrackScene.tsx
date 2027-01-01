import type { ReactNode } from "react";
import { AbsoluteFill, Easing, useCurrentFrame } from "remotion";
import { COPY } from "../copy";
import { C, FONT, LINE, SVG_SHADOW } from "../theme";
import { BatikFlower, BatikGround, BatikSprig, Box, Headline } from "./parts";
import { beat, LEAD, mix, pop, pulse, ramp, SCENE_BEATS, SCENES, shake } from "./timing";

const B = SCENE_BEATS.track;
const SWAP = beat(B + 8);

/** Route on the 920 x 1080 map: start, corners, destination. */
const ROUTE: [number, number][] = [[150, 900], [150, 690], [460, 690], [460, 430], [760, 430], [760, 210]];
const LENGTHS = ROUTE.slice(1).map(([x, y], i) => Math.hypot(x - ROUTE[i][0], y - ROUTE[i][1]));
const TOTAL = LENGTHS.reduce((a, b) => a + b, 0);
const onRoute = (t: number) => {
  let left = t * TOTAL;
  for (let i = 0; i < LENGTHS.length; i++) {
    if (left <= LENGTHS[i] || i === LENGTHS.length - 1) {
      const k = Math.min(1, left / LENGTHS[i]);
      return { x: mix(ROUTE[i][0], ROUTE[i + 1][0], k), y: mix(ROUTE[i][1], ROUTE[i + 1][1], k) };
    }
    left -= LENGTHS[i];
  }
  return { x: 0, y: 0 };
};
const PATH = `M${ROUTE.map((p) => p.join(" ")).join(" L")}`;

const Rider = ({ frame }: { frame: number }) => (
  <g stroke={C.ink} strokeWidth={LINE} strokeLinejoin="round" strokeLinecap="round">
    {[-62, 68].map((x) => (
      <g key={x} transform={`translate(${x} 52) rotate(${frame * 22})`}>
        <circle r={27} fill={C.ink} /><circle r={12} fill={C.cream} /><path d="M-12 0 H12" />
      </g>
    ))}
    <path d="M-96 34 C-96 0 -74 -8 -40 -8 H-6 L8 26 H34 L48 -46 H64 L78 22 C96 24 102 34 102 44 H88 C80 22 52 24 44 50 H-34 C-40 26 -84 26 -88 50Z" fill={C.orange} />
    <path d="M44 -52 L72 -62" strokeWidth={9} />
    <path d="M-112 -102 H-36 V-18 H-112Z" fill={C.gold} />
    <g transform="translate(-74 -60) scale(0.8)"><BatikFlower petal={C.orange} core={C.cream} /></g>
    <path d="M-24 -10 C-32 -60 -14 -84 8 -82 C26 -78 24 -56 20 -42 L14 -8Z" fill={C.green} />
    <path d="M10 -66 L52 -50" fill="none" stroke={C.ink} strokeWidth={22} /><path d="M10 -66 L52 -50" fill="none" stroke={C.green} strokeWidth={13} />
    <path d="M-10 -12 H24 L28 34 H42" fill="none" stroke={C.ink} strokeWidth={22} /><path d="M-10 -12 H24 L28 34 H42" fill="none" stroke={C.surface} strokeWidth={13} />
    <circle cx={14} cy={-106} r={30} fill={C.sand} />
    <path d="M-18 -102 C-20 -146 46 -152 48 -110 L16 -112 L8 -96Z" fill={C.cream} />
  </g>
);

const MapCard = ({ frame }: { frame: number }) => {
  // One move per beat: the rider surges on the beat and eases until the next.
  const first = B + 1;
  let t = 0;
  for (let i = 0; i < 7; i++) t += ramp(frame, beat(first + i), beat(first + i + 1), Easing.out(Easing.quad)) / 7;
  // Stops just below the pin, which it must not cover.
  t *= 1 - 205 / TOTAL;
  const at = onRoute(t);
  const pinIn = pop(frame, beat(B + 1), 10);
  return (
    <svg width={920} height={1080} viewBox="0 0 920 1080" style={{ display: "block" }}>
      <rect width={920} height={1080} fill={C.cream} />
      <g stroke={C.ink} strokeWidth={4} strokeLinejoin="round">
        <path d="M560 560 C640 520 780 560 960 520 V860 C840 900 700 830 620 800 C540 760 500 610 560 560Z" fill={C.water} />
        <path d="M-10 -10 H360 V330 H-10Z" fill="#CFE3B4" />
        <path d="M230 790 H520 V1100 H230Z" fill="#CFE3B4" />
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {[C.ink, C.white].map((color, i) => (
          <g key={color} stroke={color} strokeWidth={i ? 56 : 64}>
            <path d="M150 -40 V1120 M-40 690 H460 M460 -40 V690 M-40 430 H960 M760 -40 V430 M-40 980 H960" />
          </g>
        ))}
        <path d={PATH} stroke={C.ink} strokeWidth={28} /><path d={PATH} stroke={C.sand} strokeWidth={20} />
        <path d={PATH} stroke={C.orange} strokeWidth={20} pathLength={1} strokeDasharray="1 2" strokeDashoffset={1 - t} opacity={t > 0 ? 1 : 0} />
      </g>
      <g style={{ filter: `drop-shadow(6px 6px 0px ${C.ink})` }} stroke={C.ink} strokeWidth={4} strokeLinejoin="round">
        <path d="M220 560 V500 H280 V470 H340 V560Z" fill={C.gold} /><path d="M560 330 V250 H640 V330Z" fill={C.orange} />
        <path d="M560 250 L600 210 L640 250Z" fill={C.cream} /><path d="M560 120 H680 V50 H560Z" fill={C.gold} />
        <path d="M860 340 V230 H930 V340Z" fill={C.green} /><path d="M20 850 V770 H80 V850Z" fill={C.orange} />
        {[[60, 90], [60, 210], [250, 90], [290, 230], [300, 880], [420, 880], [350, 930]].map(([x, y]) => (
          <g key={`${x}-${y}`}><path d={`M${x} ${y} v34`} /><circle cx={x} cy={y - 12} r={28} fill={C.leaf} /></g>
        ))}
      </g>
      <g transform="translate(150 900)" stroke={C.ink} strokeWidth={4}><circle r={34} fill={C.gold} /><circle r={12} fill={C.ink} /></g>
      <g style={{ filter: `drop-shadow(6px 6px 0px ${C.ink})` }}>
        <g transform={`translate(760 ${196 - (1 - pinIn) * 400}) scale(${1.1 * pulse(frame, 0.06)})`} stroke={C.ink} strokeWidth={4} strokeLinejoin="round">
          <path d="M0 0 C-56 -66 -62 -92 -62 -112 A62 62 0 0 1 62 -112 C62 -92 56 -66 0 0Z" fill={C.green} />
          <path d="M-32 -102 L0 -132 L32 -102 V-80 H-32Z" fill={C.cream} />
        </g>
        <g transform={`translate(${at.x} ${at.y - 50}) scale(${1.15 * pulse(frame, 0.1)})`}><Rider frame={frame} /></g>
      </g>
    </svg>
  );
};

const WidgetCard = ({ frame, at, title, count, children, style }: {
  frame: number; at: number; title: string; count: number; children: ReactNode; style: React.CSSProperties;
}) => {
  // Falls for 6 frames and touches down on the beat.
  const p = pop(frame, at - 3, 12);
  return (
    <div style={{
      position: "absolute", background: C.ink, borderRadius: 34, border: `4px solid ${C.cream}`, boxSizing: "border-box", overflow: "hidden", color: C.cream,
      opacity: Math.min(1, p * 2), transform: `translateY(${(1 - p) * -260}px) scale(${(0.7 + 0.3 * p) * pulse(frame, 0.025)})`, ...style,
    }}>
      <div style={{ background: C.gold, color: C.ink, height: 76, padding: "0 24px", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 36, fontWeight: 800, whiteSpace: "nowrap" }}>
        <span>{title}</span>
        <span style={{ background: C.ink, color: C.gold, borderRadius: 999, minWidth: 50, height: 50, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30 }}>{count}</span>
      </div>
      {children}
    </div>
  );
};

const Row = ({ day, month, title, line, chip }: { day: string; month: string; title: string; line: string; chip?: ReactNode }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 20, padding: "13px 22px", borderBottom: `3px solid ${C.border}` }}>
    <div style={{ width: 66, textAlign: "center", color: C.gold, fontWeight: 800, flexShrink: 0 }}>
      <div style={{ fontSize: 40, lineHeight: "40px" }}>{day}</div><div style={{ fontSize: 24, lineHeight: "28px" }}>{month}</div>
    </div>
    <div style={{ flex: 1, whiteSpace: "nowrap" }}>
      <div style={{ fontSize: 33, fontWeight: 800, lineHeight: "40px" }}>{title}</div><div style={{ fontSize: 27, color: C.muted, lineHeight: "34px" }}>{line}</div>
    </div>
    {chip}
  </div>
);

const HomeScreen = ({ frame }: { frame: number }) => {
  const done = frame >= beat(B + 12);
  const tick = pop(frame, beat(B + 12), 9);
  return (
    <div style={{ width: 800, height: 1190, background: C.ink, borderRadius: 84, padding: 22, boxSizing: "border-box", border: `4px solid ${C.ink}`, boxShadow: `10px 10px 0px ${C.ink}`, fontFamily: FONT.ui }}>
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 62, overflow: "hidden", background: C.orange }}>
        <svg width={750} height={1140} style={{ position: "absolute" }}>
          <circle cx={375} cy={1020} r={430} fill={C.orangeDeep} />
          <g transform="translate(375 960) scale(3)"><BatikSprig petal={C.gold} core={C.cream} leaf={C.green} /></g>
        </svg>
        <div style={{ position: "absolute", left: 275, top: 22, width: 200, height: 40, borderRadius: 20, background: C.ink }} />
        <WidgetCard frame={frame} at={beat(B + 9)} title="Order! Order!" count={2} style={{ left: 34, top: 90, width: 682, height: 290 }}>
          <Row day="14" month="APR" title="Sarapan · 50 pax" line="Nasi Lemak Ayam Goreng" />
          <Row day="16" month="APR" title="Tengahari · 80 pax" line="Nasi Briyani" />
        </WidgetCard>
        <WidgetCard frame={frame} at={beat(B + 10)} title="Respond" count={1} style={{ left: 34, top: 412, width: 328, height: 330 }}>
          <div style={{ padding: "18px 22px", whiteSpace: "nowrap" }}>
            <div style={{ fontSize: 34, fontWeight: 800 }}>120 pax</div><div style={{ fontSize: 28, color: C.muted }}>20 Apr · Sarapan</div>
            <div style={{
              marginTop: 22, height: 84, borderRadius: 20, background: done ? C.green : C.gold, color: done ? C.cream : C.ink, display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 36, fontWeight: 800, transform: `scale(${done ? 0.85 + 0.15 * tick : 1})`,
            }}>{done ? "✓ Lulus" : "Lulus"}</div>
          </div>
        </WidgetCard>
        <WidgetCard frame={frame} at={beat(B + 11)} title="Set Price" count={1} style={{ left: 388, top: 412, width: 328, height: 330 }}>
          <div style={{ padding: "18px 22px", whiteSpace: "nowrap" }}>
            <div style={{ fontSize: 34, fontWeight: 800 }}>50 pax</div><div style={{ fontSize: 28, color: C.muted }}>14 Apr · Sarapan</div>
            <div style={{ marginTop: 22, height: 84, borderRadius: 20, background: C.cream, color: C.ink, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 40, fontWeight: 800, transform: `scale(${pulse(frame, 0.07)})` }}>RM 450</div>
          </div>
        </WidgetCard>
        <div style={{ position: "absolute", left: 34, right: 34, bottom: 30, height: 150, borderRadius: 44, background: C.cream, border: `4px solid ${C.ink}`, display: "flex", alignItems: "center", justifyContent: "space-around" }}>
          {[C.green, C.gold, C.orange, C.water].map((color, i) => (
            <div key={color} style={{ width: 100, height: 100, borderRadius: 28, background: color, border: `4px solid ${C.ink}`, boxSizing: "border-box" }}>
              <svg viewBox="0 0 92 92" width={92} height={92} fill={C.cream} stroke={C.ink} strokeWidth={4} strokeLinejoin="round">
                {[<path key="p" d="M28 20 L42 20 L46 38 L38 44 Q44 56 52 58 L58 50 L74 56 V70 Q50 76 32 52 Q22 34 28 20Z" />, <path key="m" d="M18 24 H74 V60 H42 L28 74 V60 H18Z" />,
                  <g key="w" transform="translate(46 46)"><BatikFlower petal={C.cream} core={C.gold} /></g>, <g key="c"><path d="M16 32 H30 L36 22 H56 L62 32 H76 V70 H16Z" /><circle cx={46} cy={50} r={12} fill={C.gold} /></g>][i]}
              </svg>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/** Scene 4: the rider moves one leg per beat, then the phone takes over and a widget lands on each beat. */
export const TrackScene = () => {
  const frame = useCurrentFrame() + SCENES.track.from;
  const swap = ramp(frame, SWAP - 8, SWAP + 4);
  const map = pop(frame, SCENES.track.from - LEAD);
  const s = shake(frame, beat(B + 12), 12);
  const chip = pop(frame, beat(B + 2));
  return (
    <AbsoluteFill>
      <BatikGround id="bg-track" color={C.green} motif="#FFFFFF1C" />
      <AbsoluteFill style={{ transform: `translate(${s.x}px, ${s.y}px)` }}>
        {frame < SWAP ? <Headline frame={frame} at={SCENES.track.from - LEAD} bm={COPY.track.bm} en={COPY.track.en} color={C.cream} pill={C.gold} pillText={C.ink} out={SWAP} top={150} />
          : <Headline frame={frame} at={SWAP - 3} bm={COPY.widgets.bm} en={COPY.widgets.en} color={C.cream} pill={C.gold} pillText={C.ink} top={150} />}
        <div style={{ position: "absolute", left: 76, top: 540, transform: `translate(${swap * -1150}px, ${(1 - map) * 300}px) rotate(${swap * -10}deg)`, opacity: Math.min(1, map * 2) }}>
          <Box style={{ overflow: "hidden", borderRadius: 44, width: 928 }}><MapCard frame={frame} /></Box>
          <Box color={C.ink} style={{
            position: "absolute", left: 250, bottom: -50, width: 620, padding: "20px 30px 24px", color: C.cream, borderColor: C.cream, display: "flex", alignItems: "center", gap: 24,
            transform: `scale(${chip})`, whiteSpace: "nowrap",
          }}>
            <div style={{ width: 36, height: 36, borderRadius: "50%", background: C.gold, transform: `scale(${pulse(frame, 0.4)})`, flexShrink: 0 }} />
            <div><div style={{ fontSize: 48, fontWeight: 800, lineHeight: "56px" }}>{COPY.track.status.bm}</div><div style={{ fontSize: 34, color: C.muted }}>{COPY.track.status.en}</div></div>
          </Box>
        </div>
        <div style={{ position: "absolute", left: 140, top: 540, filter: SVG_SHADOW, transform: `translateX(${(1 - swap) * 1150}px) rotate(${(1 - swap) * 10}deg)` }}>
          {swap > 0 ? <HomeScreen frame={frame} /> : null}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
