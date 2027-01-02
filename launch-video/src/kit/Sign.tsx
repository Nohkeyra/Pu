import { Img, interpolate, staticFile } from "remotion";
import { EASE } from "../theme";
import { go, useFilm, wave } from "./motion";

/** A neon tube striking: two stutters, then steady. Peaks on `at`. */
const strike = (f: number, at: number) =>
  interpolate(f - at, [-4, -3, -2, 0, 2, 3, 6, 16], [0, 0.4, 0.05, 1.55, 0.7, 1.3, 1.1, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

/** The owner's own neon sign, artwork untouched: it hangs there unlit and comes on in three parts, the sun, "Restoran" with the nut, and "Wawasan". `lights` = the frame each part strikes; `show` = the frame the unlit sign starts to appear. */
export const Sign = ({ lights, show, x = 540, y, size, swell = 0, soft = false }: { lights: readonly [number, number, number]; show: number; x?: number; y: number; size: number; swell?: number; /** Warms up instead of striking. */ soft?: boolean }) => {
  const f = useFilm();
  const power = lights.map((at) => (soft ? go(f, at - 12, 30, EASE.glide) : strike(f, at)));
  const all = f >= lights[2] + 18;
  const total = (power[0] + power[1] + power[2]) / 3;
  const hum = 1 + 0.02 * wave(f, 1.7) + 0.08 * swell;
  const art = { position: "absolute", width: "100%", height: "100%" } as const;
  return (
    <div style={{ position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size, transform: `scale(${1 + 0.015 * swell})`, opacity: interpolate(f - show, [0, 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
      <div style={{ position: "absolute", inset: -size * 0.45, opacity: 0.7 * total * hum, background: "radial-gradient(circle, rgba(255,130,30,.5), rgba(220,80,20,.18) 42%, transparent 68%)" }} />
      <Img src={staticFile("brand/sign-off.webp")} style={{ ...art, filter: `brightness(${0.46 + 0.06 * total}) saturate(.9)` }} />
      {all ? <Img src={staticFile("brand/sign-on.webp")} style={{ ...art, filter: `brightness(${hum})` }} /> : ["sun", "name", "word"].map((part, i) => (
        power[i] <= 0 ? null : <Img key={part} src={staticFile(`brand/sign-${part}.webp`)} style={{ ...art, opacity: Math.min(1, power[i]), filter: `brightness(${Math.max(1, power[i]) * hum})` }} />
      ))}
    </div>
  );
};
