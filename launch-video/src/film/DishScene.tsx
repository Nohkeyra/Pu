import { AbsoluteFill, Easing, useCurrentFrame } from "remotion";
import { COPY } from "../copy";
import { C, FONT, SVG_SHADOW } from "../theme";
import { LAYERS, PLATE } from "./food";
import { BatikGround, Box, Headline } from "./parts";
import { beat, LEAD, mix, pop, pulse, ramp, SCENE_BEATS, SCENES, shake } from "./timing";

const B = SCENE_BEATS.dish;
/** The song's second drop: everything that hangs in the air lands on the plate. */
const SLAM = beat(B + 8);
const PRICE = beat(B + 9);

/** Scene 2: one layer per beat, all served on the drop, then pax and price count up with the beat. */
export const DishScene = () => {
  const frame = useCurrentFrame() + SCENES.dish.from;
  const fall = ramp(frame, SLAM - 9, SLAM, Easing.in(Easing.cubic));
  const s = shake(frame, SLAM, 20);
  const squash = frame >= SLAM ? 1 - 0.14 * (1 - pop(frame, SLAM, 9)) : 1;
  const plateIn = pop(frame, beat(B) - LEAD);
  const plateY = mix(PLATE.explodedY, PLATE.servedY, fall);
  const size = mix(1, PLATE.servedScale, fall);
  const steps = COPY.dish.pax.filter((_, i) => frame >= beat(B + 10 + i)).length;
  const pax = COPY.dish.pax[Math.max(0, steps - 1)];
  const price = pop(frame, PRICE);
  const count = pop(frame, beat(B + 10));
  const name = pop(frame, SLAM + 2);

  return (
    <AbsoluteFill>
      <BatikGround id="bg-dish" color={C.gold} motif="#00000014" rays={frame >= SLAM ? C.goldDeep : undefined} />
      <AbsoluteFill style={{ transform: `translate(${s.x}px, ${s.y}px)` }}>
        <Headline frame={frame} at={SCENES.dish.from - LEAD} bm={COPY.dish.bm} en={COPY.dish.en} top={150} />
        <svg width={1080} height={1920} style={{ position: "absolute" }}>
          {frame >= SLAM ? (
            <g transform={`translate(540 ${PLATE.servedY}) scale(${0.6 + 0.4 * pop(frame, SLAM, 10)}) rotate(${frame * 0.4})`}>
              <path fill={C.orange} stroke={C.ink} strokeWidth={4} strokeLinejoin="round" d={Array.from({ length: 32 }, (_, i) => {
                const r = i % 2 ? 400 : 485;
                const a = (i / 32) * Math.PI * 2;
                return `${i ? "L" : "M"}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
              }).join("") + "Z"} />
            </g>
          ) : null}
          {/* Crumbs thrown by the landing. */}
          {frame >= SLAM && frame < SLAM + 22 ? Array.from({ length: 14 }, (_, i) => {
            const t = frame - SLAM;
            const a = (i / 14) * Math.PI * 2 + 0.3;
            const d = 250 + 330 * ramp(frame, SLAM, SLAM + 20, Easing.out(Easing.cubic));
            return <circle key={i} cx={540 + Math.cos(a) * d} cy={PLATE.servedY + Math.sin(a) * d * 0.9 + t * t * 0.5}
              r={(8 + (i % 4) * 4) * (1 - t / 24)} fill={[C.brown, C.cream, C.leaf][i % 3]} stroke={C.ink} strokeWidth={4} />;
          }) : null}
          <g style={{ filter: SVG_SHADOW }}>
            <g transform={`translate(540 ${plateY + (1 - plateIn) * 500}) scale(${size * (2 - squash)} ${size * squash})`}>
              {PLATE.art}
              {LAYERS.map((layer) => {
                const at = beat(B + layer.land);
                // Starts 5 frames early so the landing, not the take-off, is on the beat.
                const fly = pop(frame, at - 5, 15);
                const side = layer.x > 540 ? 1 : -1;
                const hover = Math.sin(frame / 11 + layer.land) * 9 * (1 - fall);
                const x = mix(layer.x - 540 + side * (1 - fly) * 900, layer.onPlate[0], fall);
                const y = mix(layer.y - PLATE.explodedY + hover - (1 - fly) * 160, layer.onPlate[1], fall);
                const scale = mix(1, layer.onPlate[2], fall) * mix(pulse(frame, 0.04), 1, fall);
                return (
                  <g key={layer.id} opacity={frame >= at - 5 ? 1 : 0}
                    transform={`translate(${x} ${y}) rotate(${side * (1 - fly) * 70}) scale(${scale})`}>{layer.art}</g>
                );
              })}
            </g>
          </g>
        </svg>

        {LAYERS.map((layer) => {
          const p = pop(frame, beat(B + layer.land));
          const right = layer.x < 540;
          const gone = ramp(frame, SLAM - 12, SLAM - 6);
          if (!p || gone === 1) return null;
          return (
            <div key={layer.id} style={{
              position: "absolute", top: layer.y - 50 + (layer.labelY ?? 0), [right ? "left" : "right"]: 690, textAlign: right ? "left" : "right",
              fontFamily: FONT.ui, color: C.ink, opacity: Math.min(1, p * 2) * (1 - gone), whiteSpace: "nowrap",
              transform: `translateX(${(1 - p) * (right ? 60 : -60)}px)`,
            }}>
              <div style={{ fontSize: 44, fontWeight: 800, lineHeight: "50px" }}>{layer.bm}</div>
              <div style={{ fontSize: 32, fontWeight: 600, lineHeight: "40px" }}>{layer.en}</div>
            </div>
          );
        })}

        {frame >= SLAM ? (
          <>
            <Box color={C.ink} style={{
              position: "absolute", left: 90, right: 90, top: 1330, padding: "20px 10px 26px", textAlign: "center", color: C.cream,
              borderColor: C.cream, fontFamily: FONT.brand, fontSize: 60, whiteSpace: "nowrap",
              transform: `translateY(${(1 - name) * 80}px) scale(${0.8 + 0.2 * name})`, opacity: Math.min(1, name * 2),
            }}>{COPY.dish.name}</Box>
            <div style={{
              position: "absolute", right: 60, top: 530, width: 290, height: 290, borderRadius: "50%", background: C.green,
              border: `4px solid ${C.ink}`, boxShadow: `10px 10px 0px ${C.ink}`, boxSizing: "border-box", color: C.cream, fontFamily: FONT.ui,
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              transform: `scale(${price * pulse(frame, 0.09)}) rotate(${10 - (1 - price) * 60}deg)`,
            }}>
              <div style={{ fontSize: 74, fontWeight: 800, lineHeight: "80px" }}>RM {COPY.dish.price}</div>
              <div style={{ fontSize: 42, fontWeight: 700 }}>/ pax</div>
            </div>
            <div style={{
              position: "absolute", left: 90, right: 90, top: 1485, display: "flex", gap: 30, opacity: Math.min(1, count * 2),
              transform: `translateY(${(1 - count) * 90}px)`,
            }}>
              <Box style={{ flex: 1, padding: "18px 0 22px", textAlign: "center" }}>
                <div style={{ fontSize: 88, lineHeight: "96px", fontWeight: 800, transform: `scale(${pulse(frame, 0.08)})`, fontVariantNumeric: "tabular-nums" }}>{pax}</div>
                <div style={{ fontSize: 40, fontWeight: 700 }}>pax</div>
              </Box>
              <Box color={C.orange} style={{ flex: 1.5, padding: "18px 0 22px", textAlign: "center", color: C.cream }}>
                <div style={{ fontSize: 88, lineHeight: "96px", fontWeight: 800, transform: `scale(${pulse(frame, 0.08)})`, fontVariantNumeric: "tabular-nums" }}>RM {pax * COPY.dish.price}</div>
                <div style={{ fontSize: 40, fontWeight: 700 }}>{COPY.dish.total.bm} · {COPY.dish.total.en}</div>
              </Box>
            </div>
          </>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
