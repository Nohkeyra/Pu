import { Img, staticFile } from "remotion";

/** Daun Penarik, the app's own leaf character. Its 3-second clip as 45 stills (15 a second):
 *  1–6 peeks in, 7–15 steps out, 16–28 pulls, 29–33 rests, 34–45 waves. */
export const Mascot = ({ still, x, y, width = 560, style }: { still: number; x: number; y: number; width?: number; style?: React.CSSProperties }) => (
  <Img src={staticFile(`mascot/${String(Math.min(45, Math.max(1, Math.round(still)))).padStart(2, "0")}.webp`)} style={{
    position: "absolute", left: x, top: y, width, maxWidth: "none", filter: "drop-shadow(0 18px 24px rgba(0,0,0,.45))", ...style,
  }} />
);
