import { C, EASE } from "../theme";
import { bounce, go, mix, useFilm } from "./motion";
import { QR } from "./qr";
import { Sign } from "./Sign";
import { Flash } from "./stage";
import { Words } from "./Type";

const PANEL = 660;
const QUIET = 4;

const PANEL_Y = 670;
const CENTRE = PANEL_Y + PANEL / 2;
const SIGN_Y = 740;
const FALL = 11;

/** The gold dot left by the sign hangs while the song sinks, falls, and opens on landing into the download code. The code builds itself from the centre outwards and stays perfectly still so that it can be scanned. */
const Code = ({ from, at, calm }: { from: number; at: number; calm: boolean }) => {
  const f = useFilm();
  const open = calm ? go(f, at, 30) : bounce(f, at, 14, 150);
  const spark = calm ? go(f, from, 12) : bounce(f, from, 10, 170);
  const dot = spark * (72 + (calm ? 0 : 6 * Math.sin((f - from) / 3.4)));
  const drop = calm ? 15 : FALL;
  const fall = go(f, at - drop, drop, (t) => t * t);
  const lift = calm ? 0 : go(f, at - FALL - 7, 7, EASE.inOut) * (1 - fall) * 46;
  const stretch = f < at ? 1 + 0.5 * fall : 1;
  const size = f < at ? dot : mix(44, PANEL, open);
  if (f < from) return null;
  const side = QR.length + QUIET * 2;
  return (
    <div style={{ position: "absolute", left: 540 - PANEL / 2, top: PANEL_Y, width: PANEL, height: PANEL, transform: `translateY(${(1 - fall) * (SIGN_Y - CENTRE) - lift}px) scale(${1 / Math.sqrt(stretch)}, ${stretch})` }}>
      <div style={{ position: "absolute", left: (PANEL - size) / 2, top: (PANEL - size) / 2, width: size, height: size, borderRadius: f < at ? size / 2 : mix(22, 46, open), backgroundColor: C.gold, boxShadow: "0 0 90px rgba(255,150,40,.6)" }} />
      <svg viewBox={`0 0 ${side} ${side}`} width={PANEL} height={PANEL} style={{ position: "absolute" }} shapeRendering="crispEdges">
        {QR.flatMap((row, r) => [...row].map((on, c) => {
          const s = on === "1" ? go(f, at + 3 + Math.hypot(r - 22, c - 22) * 0.4, 6) : 0;
          return s > 0 ? <rect key={`${r}-${c}`} x={QUIET + c + (1 - s) / 2} y={QUIET + r + (1 - s) / 2} width={s} height={s} fill={C.ink} /> : null;
        }))}
      </svg>
    </div>
  );
};

/** The one big hit: a ring of light runs out from the landing dot over the whole picture. */
const Wave = ({ at }: { at: number }) => {
  const f = useFilm();
  const t = go(f, at, 46);
  if (f < at || t >= 1) return null;
  const r = 60 + t * 1500;
  return <div style={{ position: "absolute", left: 540 - r, top: CENTRE - r, width: 2 * r, height: 2 * r, borderRadius: "50%", opacity: (1 - t) ** 0.7, border: `${10 + 50 * t}px solid rgba(255,176,46,.85)`, boxShadow: "0 0 120px rgba(255,140,40,.8), inset 0 0 160px rgba(255,140,40,.6)" }} />;
};

/** Last seconds of every film: the sign strikes, goes out at `off` and leaves one gold dot in the dark; on `code` the song returns and the dot opens. `behind` = something that looks over the code. */
export const EndCard = ({ at, off, code, say = code + 8, lights = [at + 1, at + 5, at + 10], swell = 0, calm = false, behind }: { at: number; off: number; code: number; say?: number; lights?: readonly [number, number, number]; swell?: number; /** No flash, flicker or bounce: the sign warms up, and the only hit is the code opening on the drop. */ calm?: boolean; behind?: React.ReactNode }) => {
  const f = useFilm();
  const out = go(f, off, 15, EASE.in);
  const flicker = !calm && f >= off && f < off + 7 && (f - off) % 4 < 2 ? 0.45 : 1;
  return (
    <>
      {out >= 1 ? null : (
        <div style={{ position: "absolute", inset: 0, transformOrigin: `540px ${SIGN_Y}px`, transform: `scale(${(1 + 0.07 * go(f, at, off - at, (t) => t)) * (1 - 0.95 * out)})`, opacity: 1 - 0.3 * out, filter: f < off ? undefined : `brightness(${flicker * (1 - 0.5 * out)})` }}>
          <Sign lights={lights} show={at - 12} y={SIGN_Y} size={1010} swell={swell} soft={calm} />
        </div>
      )}
      {calm ? null : <Flash at={at} power={0.45} />}
      {f < code + 6 ? null : behind}
      {calm ? <Wave at={code} /> : null}
      <Code from={off + 11} at={code} calm={calm} />
      {calm ? null : <Flash at={code} power={0.6} />}
      <div style={{ position: "absolute", left: 0, right: 0, top: PANEL_Y + PANEL + 90, transform: `scale(${1 + 0.03 * swell})` }}><Words text="Download Now!" at={say} until={9999} size={112} weight={800} /></div>
    </>
  );
};
