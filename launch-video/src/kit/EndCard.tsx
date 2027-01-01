import { C, EASE } from "../theme";
import { bounce, go, mix, useFilm } from "./motion";
import { QR } from "./qr";
import { Sign } from "./Sign";
import { Flash } from "./stage";
import { Words } from "./Type";

const PANEL = 660;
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
export const EndCard = ({ at, code, swell, beside }: { at: number; code: number; swell: number; beside?: React.ReactNode }) => {
  const f = useFilm();
  const up = go(f, code - 6, 16, EASE.inOut);
  return (
    <>
      <Sign at={at + 2} x={mix(540, beside ? 350 : 540, up)} y={mix(700, 470, up)} size={mix(1120, beside ? 640 : 840, up)} swell={swell} />
      {beside}
      <Flash at={at} power={0.45} />
      <Code at={code} y={880} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 1610, transform: `scale(${1 + 0.03 * swell})` }}><Words text="Download Now!" at={code + 12} until={9999} size={104} weight={800} /></div>
    </>
  );
};
