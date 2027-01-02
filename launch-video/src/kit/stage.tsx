import { Audio } from "@remotion/media";
import { AbsoluteFill, Img, interpolate, Sequence, staticFile, useVideoConfig } from "remotion";
import { C, EASE } from "../theme";
import { beatSwell, FPS, MOMENTS, go, useFilm } from "./motion";
import { H, W } from "./Phone";

type Dip = { from: number; to: number };

/** Song with a 3-frame fade in (the first beat must stay sharp) and a 1.3-second fade out.
 *  `dip`: sinks at `from` and is back at full strength exactly on `to`. `repeats`: at film frame `at` the song goes on from its own film frame `from` (a whole number of bars away). */
export const Music = ({ file, trim, gain = 1, dip, fade = 1.3, repeats = [] }: { file: string; trim: number; gain?: number; /** seconds the song takes to go out at the end */ fade?: number; dip: Dip; repeats?: readonly { at: number; from: number }[] }) => {
  const { durationInFrames: end } = useVideoConfig();
  const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  const level = (f: number) => gain
    * interpolate(f, [0, 3, end - fade * FPS, end - 1], [0.4, 1, 1, 0], clamp)
    * interpolate(f, [dip.from, dip.from + 12, dip.to - 2, dip.to], [1, 0.14, 0.1, 1], clamp);
  const parts = [{ at: 0, from: 0 }, ...repeats];
  if (MOMENTS) return null;
  return parts.map(({ at, from }, i) => {
    const until = parts[i + 1]?.at ?? end;
    return (
      <Sequence key={at} name={`Song ${i + 1}`} from={at} durationInFrames={until - at} layout="none">
        <Audio src={staticFile(file)} trimBefore={trim + from} volume={(f) => level(f + at)} />
      </Sequence>
    );
  });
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

/** The whole picture takes a small push and a warm breath on every bass hit of the song, so that the eye hears it too.
 *  The key redraws it from scratch each frame: inside a scaled layer Chromium kept a sign's old brightness in every other frame. */
export const Kick = ({ hits, soft = [], power = 1, children }: { hits: readonly number[]; /** Smaller bass notes, felt at under half the strength. */ soft?: readonly number[]; power?: number; children: React.ReactNode }) => {
  const f = useFilm();
  const k = power * Math.max(beatSwell(f, hits), 0.42 * beatSwell(f, soft));
  return (
    <AbsoluteFill key={Math.round(f * 64)} style={{ transform: `scale(${1 + 0.034 * k})` }}>
      {children}
      <AbsoluteFill style={{ opacity: 0.07 * k, background: "radial-gradient(circle at 50% 45%, #FFD08A, rgba(255,140,40,.5) 55%, transparent 100%)", mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};

/** The drums light the room from its sides, left and right in turn: a warm edge in which the vines of the wall glow. */
/** The vines stand behind the scene so they never cross the app; the glow lies over everything. */
export const DrumLight = ({ hits, power = 1, vines = false }: { hits: readonly number[]; power?: number; vines?: boolean }) => {
  const f = useFilm();
  return [0, 1].map((side) => {
    const k = power * beatSwell(f, hits.filter((_, i) => i % 2 === side));
    if (k <= 0) return null;
    return (
      <AbsoluteFill key={side} style={{ opacity: k, mixBlendMode: "screen", transform: side ? "scaleX(-1)" : undefined }}>
        {vines ? null : <AbsoluteFill style={{ background: "radial-gradient(ellipse 400px 1100px at 0 50%, rgba(255,140,30,.6), rgba(232,80,20,.24) 45%, rgba(200,50,10,.07) 75%, transparent 100%)" }} />}
        {!vines ? null : <Img src={staticFile("world/botanical.webp")} style={{ position: "absolute", width: 1300, left: -110 - 26 * (1 - k), top: -140, filter: "grayscale(1) contrast(1.23) brightness(3.4) sepia(1) saturate(3) hue-rotate(-12deg)", maskImage: "linear-gradient(90deg, #000 6%, transparent 30%)" }} />}
      </AbsoluteFill>
    );
  });
};
