import { C, EASE, FONT } from "../theme";
import { bounce, go, mix, useFilm } from "./motion";
import { QR } from "./qr";
import { Sign } from "./Sign";
import { Flash } from "./stage";
import { Caption, Words } from "./Type";

const PANEL = 580;
const QUIET = 4;

/** Download code that builds itself from the centre outwards, then stays perfectly still so that it can be scanned. */
const Code = ({ at, y }: { at: number; y: number }) => {
  const f = useFilm();
  const t = bounce(f, at, 17, 150);
  const side = QR.length + QUIET * 2;
  return (
    <div style={{ position: "absolute", left: 540 - PANEL / 2, top: y, width: PANEL, height: PANEL, borderRadius: 46, backgroundColor: C.gold, transform: `translateY(${(1 - t) * 160}px) scale(${mix(0.7, 1, t)})`, opacity: Math.min(1, t * 3), boxShadow: "0 30px 90px rgba(255,150,40,.4)" }}>
      <svg viewBox={`0 0 ${side} ${side}`} width={PANEL} height={PANEL} shapeRendering="crispEdges">
        {QR.flatMap((row, r) => [...row].map((on, c) => {
          const s = on === "1" ? go(f, at + 3 + Math.hypot(r - 22, c - 22) * 0.55, 6) : 0;
          return s > 0 ? <rect key={`${r}-${c}`} x={QUIET + c + (1 - s) / 2} y={QUIET + r + (1 - s) / 2} width={s} height={s} fill={C.ink} /> : null;
        }))}
      </svg>
    </div>
  );
};

/** Last seconds of every film: the sign strikes, then makes room for the code. `beside` = something standing next to the sign. */
export const EndCard = ({ at, code, bm, en, swell, beside }: { at: number; code: number; bm: string; en: string; swell: number; beside?: React.ReactNode }) => {
  const f = useFilm();
  const up = go(f, code - 6, 16, EASE.inOut);
  return (
    <>
      <Sign at={at + 2} x={mix(540, beside ? 350 : 540, up)} y={mix(700, 400, up)} size={mix(1120, beside ? 620 : 720, up)} swell={swell} />
      {beside}
      <Flash at={at} power={0.45} />
      <Caption bm={bm} en={en} at={code - 2} until={9999} y={665} size={72} />
      <Code at={code} y={870} />
      <div style={{ position: "absolute", left: 60, right: 60, top: 1492 }}><Words text="Imbas untuk muat turun" at={code + 10} until={9999} size={60} color={C.gold} /></div>
      <div style={{ position: "absolute", left: 60, right: 60, top: 1576 }}><Words text="Scan to download for Android" at={code + 14} until={9999} size={42} weight={500} spacing={-0.01} gap={2} color={C.sand} /></div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1672, textAlign: "center", fontFamily: FONT.ui, fontSize: 40, fontWeight: 600, color: C.cream, opacity: go(f, code + 24, 12) }}><span style={{ color: C.muted, fontWeight: 400 }}>atau</span> wawasanhub.vercel.app</div>
    </>
  );
};
