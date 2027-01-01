import { C, EASE, FONT } from "../theme";
import { go, useFilm } from "./motion";

/** Words that rise out of their own line, one after another. */
export const Words = ({ text, at, until, size, color = C.cream, weight = 800, family = FONT.ui, spacing = -0.035, gap = 3 }: {
  text: string; at: number; until: number; size: number; color?: string; weight?: number; family?: string; spacing?: number; gap?: number;
}) => {
  const f = useFilm();
  const out = go(f, until - 9, 9, EASE.in);
  return (
    <div style={{
      display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: size * 0.24, opacity: 1 - out,
      transform: `translateY(${-size * 0.35 * out}px)`, fontFamily: family, fontWeight: weight, fontSize: size,
      letterSpacing: size * spacing, lineHeight: 1.1, color, textAlign: "center",
    }}>
      {text.split(" ").map((word, i) => {
        const t = go(f, at + i * gap, 20);
        return (
          <span key={i} style={{ display: "inline-block", overflow: "hidden", padding: `${size * 0.08}px ${size * 0.05}px ${size * 0.2}px`, margin: `${-size * 0.08}px ${-size * 0.05}px ${-size * 0.2}px` }}>
            <span style={{ display: "inline-block", transform: `translateY(${(1 - t) * 150}%) rotate(${(1 - t) * 5}deg)`, transformOrigin: "0 100%" }}>{word}</span>
          </span>
        );
      })}
    </div>
  );
};

/** The one sentence of a scene: Malay large, English small under it. */
export const Caption = ({ bm, en, at, until, y, size = 82, dark = false }: {
  bm: string; en: string; at: number; until: number; y: number; size?: number; dark?: boolean;
}) => (
  <div style={{ position: "absolute", left: 70, right: 70, top: y, display: "flex", flexDirection: "column", gap: 20 }}>
    <Words text={bm} at={at} until={until} size={size} color={dark ? C.ink : C.cream} />
    <Words text={en} at={at + 9} until={until} size={42} weight={500} spacing={-0.01} gap={2} color={dark ? C.inkSoft : C.sand} />
  </div>
);
