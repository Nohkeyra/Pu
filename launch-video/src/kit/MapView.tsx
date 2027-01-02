import { C } from "../theme";
import { BUILDINGS } from "./buildings";
import { Icon } from "./Icon";
import { mix, useFilm } from "./motion";

/** An illustrated ride from the restaurant down the boulevard; not a recorded trip. */
const ROUTE: readonly (readonly [number, number])[] = [
  [0, 0], [32, 55], [58, 130], [55, 225], [34, 330], [8, 420], [-4, 520], [-14, 600], [-52, 700], [-105, 780], [-150, 870], [-182, 960], [-205, 1050],
];

const LENGTHS = ROUTE.slice(1).map(([x, y], i) => Math.hypot(x - ROUTE[i][0], y - ROUTE[i][1]));
const TOTAL = LENGTHS.reduce((a, b) => a + b, 0);

/** Catmull-Rom through the points, so the rider never turns a sharp corner. */
const along = (t: number): [number, number] => {
  let left = Math.min(0.9999, Math.max(0, t)) * TOTAL;
  let i = 0;
  while (left > LENGTHS[i]) left -= LENGTHS[i++];
  const u = left / LENGTHS[i];
  const p = [ROUTE[Math.max(0, i - 1)], ROUTE[i], ROUTE[i + 1], ROUTE[Math.min(ROUTE.length - 1, i + 2)]];
  const axis = (k: 0 | 1) => 0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * u + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * u * u
    + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * u ** 3);
  return [axis(0), axis(1)];
};

const ROAD = `M${new Array(121).fill(0).map((_, i) => along(i / 120).map((n) => n.toFixed(1)).join(" ")).join("L")}`;
const ROAD_LENGTH = 1200;
const BOX = { x: -900, y: -600, w: 1700, h: 2080 };
const TILT = 50;
const TURN = -12;

const Pin = ({ at, lift = 0, children }: { at: [number, number]; lift?: number; children: React.ReactNode }) => (
  <div style={{
    position: "absolute", left: at[0] - BOX.x, top: at[1] - BOX.y, transformStyle: "preserve-3d",
    transform: `translateZ(${8 + lift}px) rotateZ(${-TURN}deg) rotateX(${-TILT}deg)`,
  }}>{children}</div>
);

/** Where the rider stands in a map of this size: the same projection as the view below. */
export const riderAt = (width: number, height: number, ride: number, zoom: number, centre: number): [number, number] => {
  const [rider, goal] = [along(ride), along(1)];
  const [u, v] = [0, 1].map((k) => rider[k] - mix(rider[k], goal[k], 0.22));
  const [a, c] = [TILT, TURN].map((d) => (d * Math.PI) / 180);
  const y1 = u * Math.sin(c) + v * Math.cos(c);
  const x = (u * Math.cos(c) - v * Math.sin(c)) * zoom;
  const y = (y1 * Math.cos(a) - 24 * Math.sin(a)) * zoom + height * (centre - 0.5);
  const near = (height * 1.15) / (height * 1.15 - y1 * Math.sin(a) - 24 * Math.cos(a));
  return [width / 2 + x * near, height / 2 + y * near];
};

/** The app's map view (same tilt, turn and colours) drawn from the real building outlines. */
export const MapView = ({ width, height, ride, zoom = 1, drawn = 1, swell = 0, centre = 0.5, arrived = 0, bike = 1, still = false }: {
  width: number; height: number; ride: number; zoom?: number; drawn?: number; swell?: number; centre?: number; arrived?: number; bike?: number; /** No radar ring round the rider. */ still?: boolean;
}) => {
  const f = useFilm();
  const rider = along(ride);
  const goal = along(1);
  const look = [mix(rider[0], goal[0], 0.22), mix(rider[1], goal[1], 0.22)];
  const layer = (z: number, fill: string, opacity = 1, stroke = "none") => (
    <svg width={BOX.w} height={BOX.h} viewBox={`${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`} style={{ position: "absolute", left: 0, top: 0, transform: `translateZ(${z}px)`, opacity }}>
      <path d={BUILDINGS} fill={fill} stroke={stroke} strokeWidth={1.2} />
    </svg>
  );
  const ring = (f % 40) / 40;
  return (
    <div style={{ position: "absolute", width, height, overflow: "hidden", backgroundColor: C.ink, perspective: height * 1.15 }}>
      <div style={{
        position: "absolute", left: width / 2, top: height * centre, transformStyle: "preserve-3d",
        transform: `scale(${zoom}) rotateX(${TILT}deg) rotateZ(${TURN}deg) translate(${-(look[0] - BOX.x)}px, ${-(look[1] - BOX.y)}px)`,
        transformOrigin: "0 0", width: BOX.w, height: BOX.h,
      }}>
        {layer(0, "#3A302D")}
        <svg width={BOX.w} height={BOX.h} viewBox={`${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`} style={{ position: "absolute", left: 0, top: 0, transform: "translateZ(1px)" }}>
          <path d={ROAD} stroke="#5A4F4A" strokeWidth={20} fill="none" strokeLinecap="round" />
          <path d={ROAD} stroke={C.gold} strokeWidth={30} opacity={0.22} fill="none" strokeLinecap="round" strokeDasharray={ROAD_LENGTH} strokeDashoffset={ROAD_LENGTH * (1 - drawn)} style={{ filter: "blur(9px)" }} />
          <path d={ROAD} stroke={C.gold} strokeWidth={10} fill="none" strokeLinecap="round" strokeDasharray={ROAD_LENGTH} strokeDashoffset={ROAD_LENGTH * (1 - drawn)} />
        </svg>
        {layer(7, "#4A3E39")}
        {layer(14, "#5F504A", 1, "#8A756A")}
        <Pin at={goal} lift={14}>
          <div style={{ position: "absolute", left: -26, top: -66, width: 52, height: 52, borderRadius: "50% 50% 50% 9px", transform: `rotate(-45deg) scale(${1 + 0.25 * arrived})`, backgroundColor: C.orange, border: `3px solid ${C.cream}`, display: "grid", placeItems: "center", boxShadow: "0 6px 20px rgba(0,0,0,.5)" }}>
            <Icon name="house" color={C.cream} size={26} style={{ transform: "rotate(45deg)" }} />
          </div>
        </Pin>
        <Pin at={rider} lift={16}>
          <div style={{ position: "absolute", left: -60, top: -60, width: 120, height: 120, borderRadius: "50%", border: `3px solid ${C.gold}`, opacity: still ? 0 : bike * (1 - ring), transform: `scale(${0.4 + ring})` }} />
          <div style={{ opacity: bike, position: "absolute", left: -28, top: -28, width: 56, height: 56, borderRadius: "50%", backgroundColor: C.gold, border: `4px solid ${C.cream}`, display: "grid", placeItems: "center", transform: `scale(${1 + 0.14 * swell})`, boxShadow: "0 0 34px rgba(255,176,46,.75)" }}>
            <Icon name="bike" color={C.ink} size={30} width={2.3} />
          </div>
        </Pin>
      </div>
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(${C.ink}, transparent 26%)` }} />
    </div>
  );
};
