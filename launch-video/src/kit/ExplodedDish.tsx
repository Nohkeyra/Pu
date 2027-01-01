import { Img, staticFile } from "remotion";
import { EASE } from "../theme";
import { go, mix, useFilm, wave } from "./motion";

/** Ingredients cut from the app's own exploded picture: size, place in the air and place on the plate (from its centre). */
const PARTS = [
  { name: "egg", w: 330, x: -250, y: -890, r: -6, from: [-150, -40] },
  { name: "cucumber", w: 350, x: 235, y: -820, r: 8, from: [-190, -90] },
  { name: "peanut", w: 285, x: -265, y: -620, r: -4, from: [-20, 90] },
  { name: "bilis", w: 320, x: 240, y: -560, r: 6, from: [-170, 50] },
  { name: "sambal", w: 380, x: -215, y: -375, r: -10, from: [90, 100] },
  { name: "chicken", w: 400, x: 225, y: -300, r: 5, from: [220, -20] },
  { name: "rice", w: 400, x: -60, y: -190, r: 0, from: [0, -60] },
] as const;

/** `lifts` = the frame each ingredient leaves the plate; `land` = the frame all of them are back. */
export const ExplodedDish = ({ lifts, land, x = 540, y, width = 860, spread = 1 }: {
  lifts: readonly number[]; land: number; x?: number; y: number; width?: number; spread?: number;
}) => {
  const f = useFilm();
  const back = go(f, land - 11, 11, EASE.in);
  const open = go(f, lifts[0], 10) * (f < land ? 1 : 0);
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `scale(${width / 860})` }}>
      <div style={{ position: "absolute", left: -400, top: 190, width: 800, height: 120, borderRadius: "50%", background: "rgba(0,0,0,.55)", filter: "blur(34px)" }} />
      {(["plate-empty", "plate"] as const).map((name) => (
        <Img key={name} src={staticFile(`dish/${name}.webp`)} style={{ position: "absolute", width: 860, left: -430, top: -288, maxWidth: "none", opacity: name === "plate" ? 1 - open : 1 }} />
      ))}
      {PARTS.map((part, i) => {
        const up = go(f, lifts[i], 34) * (1 - back);
        if (f < lifts[i] || f >= land) return null;
        const px = mix(part.from[0], part.x * spread, up) + wave(f, 3.4, i * 0.37) * 7 * up;
        const py = mix(part.from[1], part.y * spread, up) + wave(f, 2.7, i * 0.21) * 12 * up;
        return (
          <Img key={part.name} src={staticFile(`dish/${part.name}.webp`)} style={{
            position: "absolute", width: part.w, left: px - part.w / 2, top: py, maxWidth: "none", opacity: Math.min(1, up * 5),
            transform: `translateY(-50%) scale(${mix(0.35, 1, up)}) rotate(${part.r + (1 - up) * 40 * (i % 2 ? 1 : -1) + wave(f, 5, i * 0.3) * 3}deg)`,
            filter: "drop-shadow(0 26px 24px rgba(0,0,0,.5))",
          }} />
        );
      })}
    </div>
  );
};
