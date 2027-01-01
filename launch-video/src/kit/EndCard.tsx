import { C, EASE } from "../theme";
import { bounce, go, mix, useFilm } from "./motion";
import { QR } from "./qr";
import { Sign } from "./Sign";
import { Flash } from "./stage";
import { Words } from "./Type";

const PANEL = 660;
const QUIET = 4;

/** The gold dot falls from the sign and opens into the download code. The code builds itself from the centre outwards, then stays perfectly still so that it can be scanned. */
const Code = ({ at, y }: { at: number; y: number }) => {
  const f = useFilm();
  const fall = go(f, at - 11, 11, EASE.in);
  const open = bounce(f, at, 16, 150);
  const size = mix(76, PANEL, open);
  if (fall <= 0) return null;
  const side = QR.length + QUIET * 2;
  return (
    <div style={{ position: "absolute", left: 540 - PANEL / 2, top: y, width: PANEL, height: PANEL, transform: `translateY(${(1 - fall) * -760}px)`, opacity: Math.min(1, fall * 6) }}>
      <div style={{ position: "absolute", left: (PANEL - size) / 2, top: (PANEL - size) / 2, width: size, height: size, borderRadius: mix(38, 46, open), backgroundColor: C.gold, boxShadow: "0 20px 90px rgba(255,150,40,.5)" }} />
      <svg viewBox={`0 0 ${side} ${side}`} width={PANEL} height={PANEL} style={{ position: "absolute" }} shapeRendering="crispEdges">
        {QR.flatMap((row, r) => [...row].map((on, c) => {
          const s = on === "1" ? go(f, at + 5 + Math.hypot(r - 22, c - 22) * 0.55, 6) : 0;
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
