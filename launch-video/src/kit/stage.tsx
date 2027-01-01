import { Audio } from "@remotion/media";
import { AbsoluteFill, Img, interpolate, staticFile, useVideoConfig } from "remotion";
import { C, EASE, FONT } from "../theme";
import { Icon } from "./Icon";
import { bounce, FPS, go, useFilm } from "./motion";
import { H, W } from "./Phone";

/** Song with a 3-frame fade in (the first beat must stay sharp) and a 2-second fade out. */
export const Music = ({ file, trim, gain = 1 }: { file: string; trim: number; gain?: number }) => {
  const { durationInFrames } = useVideoConfig();
  return (
    <Audio src={staticFile(file)} trimBefore={trim} volume={(f) =>
      gain * interpolate(f, [0, 3, durationInFrames - 2 * FPS, durationInFrames - 1], [0.4, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    } />
  );
};

/** App screens that push each other aside, as in the app. */
export const Slides = ({ screens }: { screens: readonly { at: number; node: React.ReactNode }[] }) => {
  const f = useFilm();
  return screens.map(({ at, node }, i) => {
    const next = screens[i + 1];
    const enter = i ? go(f, at, 13) : 1;
    const leave = next ? go(f, next.at, 13) : 0;
    if (enter <= 0 || leave >= 1) return null;
    return (
      <div key={at} style={{ position: "absolute", inset: 0, width: W, height: H, overflow: "hidden", transform: `translateX(${(1 - enter) * W - leave * W * 0.3}px)`, filter: leave ? `brightness(${1 - 0.5 * leave})` : undefined, boxShadow: "-20px 0 40px rgba(0,0,0,.4)" }}>{node}</div>
    );
  });
};

/** Keeps the sentence readable while the phone passes under it. */
export const TopShade = ({ height = 560, strength = 1 }: { height?: number; strength?: number }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top: 0, height, opacity: strength, background: "linear-gradient(rgba(18,13,12,.97) 55%, rgba(18,13,12,.75) 78%, transparent)" }} />
);

export const BottomShade = ({ height = 700 }: { height?: number }) => (
  <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height, background: "linear-gradient(transparent, rgba(18,13,12,.82) 45%, rgba(18,13,12,.96))" }} />
);

/** Leaves the scene: a quick push towards the viewer. */
export const Exit = ({ until, children }: { until: number; children: React.ReactNode }) => {
  const t = go(useFilm(), until - 7, 7, EASE.in);
  return <AbsoluteFill style={{ opacity: 1 - t, transform: `scale(${1 + 0.12 * t})`, filter: t ? `blur(${t * 14}px)` : undefined }}>{children}</AbsoluteFill>;
};

/** Warm flash for the hardest hits. */
export const Flash = ({ at, power = 0.5 }: { at: number; power?: number }) => {
  const f = useFilm();
  const t = f < at ? 0 : 1 - go(f, at, 12);
  return <AbsoluteFill style={{ opacity: t * power, background: "radial-gradient(circle at 50% 45%, #FFE2A8, rgba(255,140,40,.6) 45%, transparent 80%)", mixBlendMode: "screen" }} />;
};

/** Full-width photograph that melts into the dark. */
export const Photo = ({ file, at, until, focus = 50, tall = false }: { file: string; at: number; until: number; focus?: number; tall?: boolean }) => {
  const f = useFilm();
  if (f < at || f >= until) return null;
  const settle = go(f, at, 16);
  return (
    <AbsoluteFill style={{ backgroundColor: C.night }}>
      <Img src={staticFile(`photo/${file}.webp`)} style={{
        position: "absolute", left: 0, top: tall ? 60 : 130, width: 1080, height: tall ? 1800 : 1620, objectFit: "cover", objectPosition: `${focus}% 50%`,
        transform: `scale(${1.2 - 0.14 * settle + (f - at) * 0.0016})`, filter: `brightness(${1.7 - 0.62 * settle}) saturate(1.08)`,
        maskImage: "linear-gradient(transparent, #000 18%, #000 82%, transparent)",
      }} />
    </AbsoluteFill>
  );
};

/** Where to order. */
export const Address = ({ at, y, swell }: { at: number; y: number; swell: number }) => {
  const f = useFilm();
  const t = bounce(f, at);
  const shine = ((f - at) % 70) / 34;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y, display: "flex", justifyContent: "center", opacity: Math.min(1, t * 2), transform: `translateY(${(1 - t) * 90}px) scale(${1 + 0.035 * swell})` }}>
      <div style={{ position: "relative", overflow: "hidden", display: "flex", alignItems: "center", gap: 24, padding: "33px 50px", borderRadius: 34, backgroundColor: C.gold, color: C.ink, fontFamily: FONT.ui, fontWeight: 800, fontSize: 49, letterSpacing: -1, boxShadow: `0 24px 70px rgba(255,150,40,${0.35 + 0.3 * swell})` }}>
        wawasanhub.vercel.app <Icon name="arrow-right" size={48} width={2.6} />
        <div style={{ position: "absolute", top: -40, bottom: -40, width: 90, left: `${shine * 130 - 20}%`, transform: "rotate(18deg)", background: "linear-gradient(90deg, transparent, rgba(255,255,255,.6), transparent)" }} />
      </div>
    </div>
  );
};
