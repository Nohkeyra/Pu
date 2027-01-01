import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { COPY } from "../copy";
import { C, FONT, SVG_SHADOW } from "../theme";
import { BatikGround, BatikSprig, Box } from "./parts";
import { beat, pop, pulse, SCENES, shake } from "./timing";

const SPRIGS = [
  { x: 190, y: 300, r: -20, s: 1.9 }, { x: 880, y: 1640, r: 160, s: 2 }, { x: 900, y: 290, r: 60, s: 1.7 },
  { x: 180, y: 1620, r: -110, s: 1.9 }, { x: 540, y: 200, r: 20, s: 1.3 }, { x: 540, y: 1740, r: 200, s: 1.4 },
];

/** Scene 1: the official logo lands on the drop, batik blooms on every beat. */
export const HookScene = () => {
  const frame = useCurrentFrame() + SCENES.hook.from;
  const hit = pop(frame, 0, 11);
  const s = shake(frame, 1, 16);
  const name = pop(frame, beat(2));
  const line = pop(frame, beat(4));
  return (
    <AbsoluteFill>
      <BatikGround id="bg-hook" color={C.orange} motif="#00000018" rays={C.orangeDeep} />
      <AbsoluteFill style={{ transform: `translate(${s.x}px, ${s.y}px)` }}>
        <svg width={1080} height={1920} style={{ position: "absolute" }}>
          {SPRIGS.map((b, i) => {
            const p = pop(frame, beat(i + 1));
            return (
              <g key={i} style={{ filter: SVG_SHADOW }}>
                <g transform={`translate(${b.x} ${b.y}) rotate(${b.r + (1 - p) * -90}) scale(${b.s * p * pulse(frame, 0.05)})`}>
                  <BatikSprig petal={C.gold} core={C.cream} leaf={C.green} />
                </g>
              </g>
            );
          })}
        </svg>
        <Img src={staticFile("brand/wawasan_logo.png")} style={{
          position: "absolute", left: 90, top: 440, width: 900,
          transform: `scale(${(1.45 - 0.45 * hit) * pulse(frame, 0.025)}) rotate(${(1 - hit) * -7}deg)`, filter: SVG_SHADOW,
        }} />
        <Box color={C.ink} style={{
          position: "absolute", left: 90, right: 90, top: 1240, padding: "24px 20px 30px", textAlign: "center", color: C.cream,
          borderColor: C.cream, opacity: Math.min(1, name * 2), transform: `translateY(${(1 - name) * 90}px) scale(${0.85 + 0.15 * name})`,
        }}>
          <div style={{ fontFamily: FONT.brand, fontSize: 74, lineHeight: "90px", whiteSpace: "nowrap" }}>{COPY.brand.name}</div>
          <div style={{ fontFamily: FONT.brand, fontSize: 58, lineHeight: "70px", color: C.gold }}>{COPY.brand.owner}</div>
        </Box>
        <Box color={C.gold} style={{
          position: "absolute", left: 130, right: 130, top: 1478, padding: "18px 20px 22px", textAlign: "center",
          opacity: Math.min(1, line * 2), transform: `translateY(${(1 - line) * 80}px) scale(${(0.85 + 0.15 * line) * pulse(frame, 0.02)})`,
        }}>
          <div style={{ fontSize: 50, fontWeight: 800, whiteSpace: "nowrap" }}>{COPY.hook.bm}</div>
          <div style={{ fontSize: 36, fontWeight: 600, marginTop: 4 }}>{COPY.hook.en}</div>
        </Box>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
