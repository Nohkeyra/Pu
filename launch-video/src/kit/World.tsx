import { AbsoluteFill, Img, random, staticFile } from "remotion";
import { C } from "../theme";
import { poses, useFilm, wave } from "./motion";

export type Light = { at: number; over?: number; pose: { x: number; y: number; size: number; power: number } };

const DUST = new Array(30).fill(0).map((_, i) => ({
  x: random(`x${i}`) * 1080,
  y: random(`y${i}`) * 1920,
  size: 3 + random(`s${i}`) ** 3 * 16,
  speed: 0.25 + random(`v${i}`) * 0.7,
  phase: random(`p${i}`),
}));

/** One dark room for the whole film: the app's own botanical wall, a warm lamp that moves, drifting dust. */
export const World = ({ lights, day = 0, clock }: { lights: readonly Light[]; day?: number; /** Time for everything that drifts, when it should follow the song instead of the seconds. */ clock?: number }) => {
  const film = useFilm();
  const f = clock ?? film;
  const lamp = poses(film, lights);
  return (
    <AbsoluteFill style={{ backgroundColor: C.night, overflow: "hidden" }}>
      <Img
        src={staticFile("world/botanical.webp")}
        style={{
          position: "absolute", width: 1300, left: -110, top: -240, opacity: 0.55,
          transform: `translateY(${-f * 0.12}px) scale(${1.02 + f * 0.00006})`,
        }}
      />
      <AbsoluteFill style={{
        background: `radial-gradient(circle ${lamp.size}px at ${lamp.x}px ${lamp.y}px, rgba(255,140,40,${0.42 * lamp.power}), rgba(190,70,20,${0.2 * lamp.power}) 45%, transparent 100%)`,
      }} />
      <AbsoluteFill style={{
        background: `radial-gradient(circle 900px at ${1080 - lamp.x}px ${1920 - lamp.y * 0.5}px, rgba(24,107,69,.16), transparent 100%)`,
      }} />
      <AbsoluteFill style={{ opacity: day, background: `radial-gradient(circle 1500px at 540px 760px, #FFFDF8, ${C.oat} 55%, #E9DCC8)` }} />
      {DUST.map((d, i) => (
        <div key={i} style={{
          position: "absolute", left: d.x + wave(f, 9, d.phase) * 26, top: ((d.y - f * d.speed) % 1920 + 1920) % 1920,
          width: d.size, height: d.size, borderRadius: "50%", backgroundColor: C.gold, filter: `blur(${d.size * 0.28}px)`,
          opacity: (0.14 + 0.22 * (0.5 + 0.5 * wave(f, 4, d.phase))) * (d.size > 10 ? 0.5 : 1),
        }} />
      ))}
    </AbsoluteFill>
  );
};

/** Vignette and film grain, always on top. */
export const Finish = ({ day = 0 }: { day?: number }) => {
  const f = Math.floor(useFilm());
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ opacity: 1 - day * 0.8, background: "radial-gradient(ellipse 78% 70% at 50% 47%, transparent 55%, rgba(8,4,3,.62))" }} />
      <Img src={staticFile("world/grain.webp")} style={{
        position: "absolute", width: 1600, maxWidth: "none", left: -Math.floor(random(`gx${f}`) * 500), top: -Math.floor(random(`gy${f}`) * 490),
        mixBlendMode: "overlay", opacity: 0.12,
      }} />
    </AbsoluteFill>
  );
};
