import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, useCurrentFrame } from "remotion";
import { C, FONT, LINE, SHADOW } from "../theme";
import { pop, ramp } from "./timing";

/** Six-petal flower of widget_batik_vector.xml / wawasan-batik-flower.svg, centred on 0,0. */
export const BatikFlower = ({ petal, core, line = C.ink, width = 2 }: {
  petal: string; core: string; line?: string; width?: number;
}) => (
  <g stroke={line} strokeWidth={width} strokeLinejoin="round">
    {[0, 60, 120, 180, 240, 300].map((r) => (
      <path key={r} d="M0-32 C-13-48-21-21 0-6 C21-21 13-48 0-32Z" fill={petal} transform={`rotate(${r})`} />
    ))}
    <circle r="6" fill={core} />
  </g>
);

/** The same motif's two leaves and vine, drawn around the flower. */
export const BatikSprig = ({ petal, core, leaf, line = C.ink, width = 2 }: {
  petal: string; core: string; leaf: string; line?: string; width?: number;
}) => (
  <g transform="translate(-54 -91)">
    <g fill="none" stroke={line} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round">
      <path d="M0 85 Q55 54 112 80 T220 73" />
      <path d="M52 78 C22 54 27 25 52 13 C68 39 65 61 52 78Z" fill={leaf} />
      <path d="M52 78 Q46 42 52 13" />
      <path d="M66 83 C80 46 107 39 122 53 C111 77 88 89 66 83Z" fill={leaf} />
      <path d="M66 83 Q93 66 122 53" />
    </g>
    <g transform="translate(54 91)"><BatikFlower petal={petal} core={core} line={line} width={width} /></g>
  </g>
);

/** Full-screen colour with a slowly drifting batik repeat. */
export const BatikGround = ({ color, motif, id, rays }: {
  color: string; motif: string; id: string; rays?: string;
}) => {
  const frame = useCurrentFrame();
  const drift = frame * 0.5;
  return (
    <AbsoluteFill style={{ backgroundColor: color }}>
      <svg width={1080} height={1920}>
        {rays ? (
          <g transform={`translate(540 860) rotate(${frame * 0.25})`} fill={rays}>
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d="M0 0 L-180 -1500 L180 -1500Z" transform={`rotate(${i * 30})`} />
            ))}
          </g>
        ) : null}
        <defs>
          <pattern id={id} width={300} height={300} patternUnits="userSpaceOnUse"
            patternTransform={`translate(${drift} ${drift})`}>
            {[[75, 75], [225, 225]].map(([x, y]) => (
              <g key={x} transform={`translate(${x} ${y}) scale(1.35)`}>
                <BatikFlower petal="none" core={motif} line={motif} width={2.4} />
              </g>
            ))}
            {[[225, 75], [75, 225]].map(([x, y]) => (
              <g key={x} transform={`translate(${x} ${y})`} fill="none" stroke={motif} strokeWidth={3}>
                <path d="M0-26 L26 0 L0 26 L-26 0Z" /><circle r={5} fill={motif} />
              </g>
            ))}
          </pattern>
        </defs>
        <rect width={1080} height={1920} fill={`url(#${id})`} />
      </svg>
    </AbsoluteFill>
  );
};

export const Box = ({ children, color = C.cream, style }: {
  children?: ReactNode; color?: string; style?: CSSProperties;
}) => (
  <div style={{
    backgroundColor: color, border: `${LINE}px solid ${C.ink}`, borderRadius: 28, boxShadow: SHADOW,
    boxSizing: "border-box", color: C.ink, fontFamily: FONT.ui, ...style,
  }}>{children}</div>
);

/** Malay headline in the brand face, English line in a pill below. Enters line by line. */
export const Headline = ({ frame, at, gap = 4, bm, en, color = C.ink, pill = C.ink, pillText = C.cream, out, top = 190 }: {
  frame: number; at: number; gap?: number; bm: readonly string[]; en: string; color?: string;
  pill?: string; pillText?: string; out?: number; top?: number;
}) => {
  const leave = out === undefined ? 0 : ramp(frame, out - 8, out, Easing.in(Easing.cubic));
  return (
    <div style={{
      position: "absolute", top, left: 50, right: 50, textAlign: "center",
      opacity: 1 - leave, transform: `translateY(${-70 * leave}px)`,
    }}>
      {bm.map((line, i) => {
        const p = pop(frame, at + i * gap);
        return (
          <div key={line} style={{
            fontFamily: FONT.brand, fontSize: 96, lineHeight: "112px", color, whiteSpace: "nowrap",
            opacity: Math.min(1, p * 2), transform: `translateY(${(1 - p) * 70}px) scale(${0.8 + 0.2 * p})`,
          }}>{line}</div>
        );
      })}
      <div style={{
        display: "inline-block", marginTop: 20, padding: "12px 34px 14px", borderRadius: 999, background: pill,
        color: pillText, fontFamily: FONT.ui, fontWeight: 700, fontSize: 40, whiteSpace: "nowrap",
        opacity: Math.min(1, pop(frame, at + 10) * 2), transform: `scale(${pop(frame, at + 10)})`,
      }}>{en}</div>
    </div>
  );
};

/** Three stripes sweep in and close the screen exactly on frame `at`, in the colour of the next scene. */
export const Stripes = ({ at, color }: { at: number; color: string }) => {
  const frame = useCurrentFrame();
  if (frame < at - 10 || frame >= at) return null;
  return (
    <AbsoluteFill>
      {[C.ink, C.cream, color].map((fill, i) => {
        const p = ramp(frame, at - 10 + i * 1.5, at - 1 - (2 - i) * 0.5, Easing.inOut(Easing.quad));
        return (
          <div key={i} style={{
            position: "absolute", left: -400, width: 1880, top: -100, height: 2120, background: fill,
            transform: `translateX(${(1 - p) * -2300}px) skewX(-12deg)`,
          }} />
        );
      })}
    </AbsoluteFill>
  );
};
