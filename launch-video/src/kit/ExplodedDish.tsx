import { Img, staticFile } from "remotion";
import { EASE } from "../theme";
import { go, mix, useFilm, wave } from "./motion";

/** Ingredients: size and place in the air (the app's own exploded picture), and centre on the plate. Drawn in this order on the plate. */
const PARTS = [
  { name: "cucumber", order: 1, w: 350, x: 235, y: -820, r: 8, from: [-250, -65] },
  { name: "chicken", order: 5, w: 400, x: 225, y: -300, r: 5, from: [262, 12] },
  { name: "sambal", order: 4, w: 380, x: -215, y: -345, r: -10, from: [148, 147] },
  { name: "peanut", order: 2, w: 285, x: -265, y: -620, r: -4, from: [-65, 137] },
  { name: "bilis", order: 3, w: 320, x: 240, y: -560, r: 6, from: [-215, 86] },
  { name: "egg", order: 0, w: 330, x: -250, y: -890, r: -6, from: [-182, -21] },
] as const;

/** `lifts` = the frame each ingredient leaves the plate; `land` = the frame all of them are back. */
export const ExplodedDish = ({ lifts, land, x = 540, y, width = 860, spread = 1 }: {
  lifts: readonly number[]; land: number; x?: number; y: number; width?: number; spread?: number;
}) => {
  const f = useFilm();
  const back = go(f, land - 34, 34, EASE.glide);
  const at = (order: number) => lifts[order];
  const taken = go(f, Math.min(...lifts) - 2, 10) * (1 - go(f, land - 8, 10));
  const onPlate = { position: "absolute", width: 860, left: -430, top: -288, maxWidth: "none" } as const;
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `scale(${width / 860})` }}>
      <div style={{ position: "absolute", left: -400, top: 190, width: 800, height: 120, borderRadius: "50%", background: "rgba(0,0,0,.55)", filter: "blur(34px)" }} />
      <Img src={staticFile("dish/plate-bare.webp")} style={onPlate} />
      {PARTS.map(({ name, order }) => {
        const gone = go(f, at(order), 9) * (1 - go(f, land - 11, 10));
        return gone >= 1 ? null : <Img key={name} src={staticFile(`dish/on-${name}.webp`)} style={{ ...onPlate, opacity: 1 - gone, transform: `translateY(${gone * -50}px)` }} />;
      })}
      <Img src={staticFile("dish/plate.webp")} style={{ ...onPlate, opacity: 1 - taken }} />
      {PARTS.map((part, i) => {
        const up = go(f, at(part.order), 48, EASE.glide) * (1 - back);
        if (f < at(part.order) || f >= land) return null;
        const px = mix(part.from[0], part.x * spread, up) + wave(f, 3.4, i * 0.37) * 7 * up;
        const py = mix(part.from[1], part.y * spread, up) + wave(f, 2.7, i * 0.21) * 12 * up;
        return (
          <Img key={part.name} src={staticFile(`dish/${part.name}.webp`)} style={{
            position: "absolute", width: part.w, left: px - part.w / 2, top: py, maxWidth: "none", opacity: Math.min(1, up * 5),
            transform: `translateY(-50%) scale(${mix(0.45, 1, up)}) rotate(${part.r + (1 - up) * 40 * (i % 2 ? 1 : -1) + wave(f, 5, i * 0.3) * 3}deg)`,
            filter: "drop-shadow(0 26px 24px rgba(0,0,0,.5))",
          }} />
        );
      })}
    </div>
  );
};
