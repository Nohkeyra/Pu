import { loadFont } from "@remotion/fonts";
import { Easing, staticFile } from "remotion";

/** Mirrors ../tokens/colors.css; the films are a separate project and cannot import it. */
export const C = {
  ink: "#211A19",
  night: "#120D0C",
  surface: "#2E2726",
  raised: "#3A3230",
  border: "#4D4643",
  cream: "#FFF8EC",
  muted: "#C1B7B1",
  sand: "#E3D3BE",
  gold: "#FFB02E",
  orange: "#E83D20",
  red: "#CF3820",
  green: "#186B45",
  leaf: "#4E9A3B",
  paper: "#FFFFFF",
  oat: "#F6EFE3",
  line: "#DDD0BD",
  inkSoft: "#6B5B53",
} as const;

export const FONT = { brand: "Uncial Antiqua", ui: "Plus Jakarta Sans" } as const;

export const EASE = {
  out: Easing.bezier(0.16, 1, 0.3, 1),
  inOut: Easing.bezier(0.76, 0, 0.24, 1),
  in: Easing.bezier(0.7, 0, 0.84, 0),
  /** A cut that moves: begun 8 frames early it is fastest on the beat and then lands softly. */
  snap: Easing.bezier(0.65, 0, 0.1, 1),
  /** Gentlest of all, for long zooms. */
  drift: Easing.bezier(0.42, 0, 0.58, 1),
  /** Long camera moves: leaves gently, lands softly. */
  glide: Easing.bezier(0.5, 0, 0.18, 1),
} as const;

loadFont({ family: FONT.brand, url: staticFile("fonts/uncial-antiqua.woff2"), weight: "400" });
loadFont({ family: FONT.ui, url: staticFile("fonts/plus-jakarta-sans.woff2"), weight: "200 800" });
