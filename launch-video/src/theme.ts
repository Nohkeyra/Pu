import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

/** Mirrors the dark theme in ../tokens/colors.css; the film is a separate project and cannot import it. */
export const C = {
  ink: "#211A19",
  surface: "#2E2726",
  border: "#4D4643",
  cream: "#FFF8EC",
  white: "#FFFFFF",
  orange: "#E83D20",
  orangeDeep: "#B92D15",
  gold: "#FFB02E",
  goldDeep: "#EE9A12",
  green: "#186B45",
  greenDeep: "#10502F",
  leaf: "#4E9A3B",
  sand: "#E5C37A",
  muted: "#C1B7B1",
  mutedOnCream: "#5A4A43",
  water: "#8CC9C4",
  brown: "#8A4B22",
  crust: "#C8701F",
} as const;

export const FONT = { brand: "Uncial Antiqua", ui: "Plus Jakarta Sans" } as const;

/** House style: 4px dark outline and a solid 10px block shadow. */
export const LINE = 4;
export const SHADOW = `10px 10px 0px ${C.ink}`;
export const SVG_SHADOW = `drop-shadow(10px 10px 0px ${C.ink})`;

loadFont({ family: FONT.brand, url: staticFile("fonts/uncial-antiqua.woff2"), weight: "400" });
loadFont({ family: FONT.ui, url: staticFile("fonts/plus-jakarta-sans.woff2"), weight: "200 800" });
