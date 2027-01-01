import { useEffect, useRef, useState } from 'react';
import { getAssetUrl } from '@/lib/utils';
import { explodedPlate, explodedPlateImage, partsMap, pileOf, soft, type ExplodedPlate } from './explodedPlates';
import { buildExplodedLayerMap, type ExplodedLayerSpec, type LayerSpringPreset, type ExplodedMotionMode, type ExplodedVessel } from './verticalExplodedLayers';

interface LayerSprite {
  spec: ExplodedLayerSpec;
  canvas: HTMLCanvasElement;
  /** Destination rect in full image coordinates. */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

interface PreparedCutout {
  mode: ExplodedMotionMode;
  width: number;
  height: number;
  anchorTopY: number;
  sprites: LayerSprite[];
  baseSprite: LayerSprite | undefined;
  /** The dish with and without its toppings, for a dish that has both pictures. */
  plate?: PreparedPlate;
}

interface PreparedPlate {
  spec: ExplodedPlate;
  sheet: HTMLImageElement;
  /** For each sprite the topping it comes from, or -1. */
  pile: number[];
  /** For each topping the middle of what it becomes, in picture dots. */
  goals: Array<{ x: number; y: number; lead: number }>;
}

const ANALYSIS_WIDTH = 128;
const MAX_DPR = 3;
/** Leaves room for what floats and leans, so nothing is cut at the edge of the stage. */
const FIT = 0.92;
/** The eye draws back with what rises. It stays back until what hangs highest has left the top of the stage. */
const CAMERA_OPEN = { stiffness: 20.25, damping: 9, delay: 0 };
const CAMERA_CLOSE = { stiffness: 25, damping: 10, delay: 0.24 };
/** Seconds over which a move is asked for, so that everything sets off as softly as it arrives. */
const GLIDE = 0.7;
const POUR_SLICE_PX = 5;
/** Picture dots over which the head of a rising stream thins out. */
const STREAM_HEAD = 150;
/** Picture dots over which what rose out of a bowl fades into it. */
const ROOT_FADE = 26;
/** The highest ingredient keeps this far from the top of the stage, in pixels. */
const TOP_ROOM = 12;
const PARALLAX_MAX_X = 12;
const PARALLAX_MAX_Y = 10;
const GYRO_MAX_TILT_DEG = 4;
const POINTER_DRAG_RANGE_PX = 88;
const POINTER_DRAG_THRESHOLD_PX = 6;
const GYRO_RANGE_DEG = 22;

type DeviceOrientationPermissionCtor = {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

const MAX_CACHED_CUTOUTS = 4;
const preparedCache = new Map<string, PreparedCutout>();
let sharedShadowCanvas: HTMLCanvasElement | undefined;

function storePreparedCutout(key: string, value: PreparedCutout) {
  if (preparedCache.has(key)) preparedCache.delete(key);
  preparedCache.set(key, value);
  while (preparedCache.size > MAX_CACHED_CUTOUTS) {
    const oldestKey = preparedCache.keys().next().value;
    if (oldestKey === undefined) break;
    const evicted = preparedCache.get(oldestKey);
    preparedCache.delete(oldestKey);
    if (evicted) {
      for (const sprite of evicted.sprites) {
        sprite.canvas.width = 0;
        sprite.canvas.height = 0;
      }
    }
  }
}

/** Pre-renders one reusable radial-gradient shadow sprite so 60fps draws allocate zero gradients. */
function getShadowSprite(): HTMLCanvasElement | undefined {
  if (sharedShadowCanvas) return sharedShadowCanvas;
  if (typeof document === 'undefined') return undefined;
  const sw = 128;
  const sh = 64;
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.save();
  ctx.translate(sw / 2, sh / 2);
  ctx.scale(1, sh / sw);
  const grad = ctx.createRadialGradient(0, 0, sw * 0.06, 0, 0, sw * 0.48);
  grad.addColorStop(0, 'rgba(10, 6, 4, 0.92)');
  grad.addColorStop(0.55, 'rgba(10, 6, 4, 0.42)');
  grad.addColorStop(1, 'rgba(10, 6, 4, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, sw * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  sharedShadowCanvas = canvas;
  return canvas;
}

/** Ties what floats to the toppings it comes from. */
function preparePlate(sprites: LayerSprite[], spec: ExplodedPlate, sheet: HTMLImageElement): PreparedPlate {
  const middles = sprites.map(sprite => ({ x: sprite.dx + sprite.dw / 2, y: sprite.dy + sprite.dh / 2 }));
  const pile = pileOf(spec, middles).map((found, index) => sprites[index].spec.isBase ? -1 : found);
  const goals = spec.piles.map((_, index) => {
    const own = pile.flatMap((found, sprite) => found === index ? [sprite] : []);
    const mean = (pick: (sprite: number) => number) => own.reduce((sum, sprite) => sum + pick(sprite), 0) / Math.max(1, own.length);
    return { x: mean(sprite => middles[sprite].x), y: mean(sprite => middles[sprite].y), lead: own[0] ?? -1 };
  });
  return { spec, sheet, pile, goals };
}

function prepareCutout(img: HTMLImageElement, cacheKey: string, vessel?: ExplodedVessel, sheet?: HTMLImageElement): PreparedCutout {
  const cached = preparedCache.get(cacheKey);
  if (cached) return cached;

  const fullW = img.naturalWidth || 768;
  const fullH = img.naturalHeight || 1376;
  const aw = ANALYSIS_WIDTH;
  const ah = Math.max(1, Math.round((fullH / fullW) * aw));

  const analyze = document.createElement('canvas');
  analyze.width = aw;
  analyze.height = ah;
  const actx = analyze.getContext('2d', { willReadFrequently: true });
  if (!actx) {
    return { mode: 'layered', width: fullW, height: fullH, anchorTopY: 0.72, sprites: [], baseSprite: undefined };
  }
  actx.drawImage(img, 0, 0, aw, ah);
  const { data } = actx.getImageData(0, 0, aw, ah);
  const plateSpec = sheet && explodedPlate(cacheKey);
  const map = buildExplodedLayerMap(data, aw, ah, vessel, plateSpec && partsMap(plateSpec));

  const sx = fullW / aw;
  const sy = fullH / ah;
  const pad = 2;

  const sprites: LayerSprite[] = [];
  let baseSprite: LayerSprite | undefined;

  for (const spec of map.layers) {
    const x0 = Math.max(0, Math.floor((spec.minX - pad) * sx));
    const y0 = Math.max(0, Math.floor((spec.minY - pad) * sy));
    const x1 = Math.min(fullW, Math.ceil((spec.maxX + 1 + pad) * sx));
    const y1 = Math.min(fullH, Math.ceil((spec.maxY + 1 + pad) * sy));
    const dw = Math.max(1, x1 - x0);
    const dh = Math.max(1, y1 - y0);

    const mask = document.createElement('canvas');
    mask.width = Math.max(1, spec.maxX - spec.minX + 1 + pad * 2);
    mask.height = Math.max(1, spec.maxY - spec.minY + 1 + pad * 2);
    const mctx = mask.getContext('2d');
    if (mctx) {
      const mid = mctx.createImageData(mask.width, mask.height);
      const md = mid.data;
      for (let my = 0; my < mask.height; my++) {
        const gy = spec.minY - pad + my;
        if (gy < 0 || gy >= ah) continue;
        for (let mx = 0; mx < mask.width; mx++) {
          const gx = spec.minX - pad + mx;
          if (gx < 0 || gx >= aw) continue;
          if (map.labels[gy * aw + gx] === spec.id) {
            const p = (my * mask.width + mx) * 4;
            md[p] = 255;
            md[p + 1] = 255;
            md[p + 2] = 255;
            md[p + 3] = 255;
          }
        }
      }
      mctx.putImageData(mid, 0, 0);
    }

    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = dw;
    spriteCanvas.height = dh;
    const sctx = spriteCanvas.getContext('2d');
    if (sctx) {
      sctx.save();
      sctx.filter = 'blur(1.4px)';
      sctx.drawImage(mask, 0, 0, dw, dh);
      sctx.filter = 'none';
      sctx.drawImage(mask, 0, 0, dw, dh);
      sctx.globalCompositeOperation = 'source-in';
      sctx.drawImage(img, x0, y0, dw, dh, 0, 0, dw, dh);
      const rim = map.anchorTopY * fullH - y0;
      // The dish begins at its rim to the dot, not to the nearest step of the coarse map.
      if (vessel && spec.isBase && map.mode === 'layered' && rim > 0) sctx.clearRect(0, 0, dw, rim);
      if (spec.isRooted) {
        const foot = Math.min(dh, rim);
        const fade = sctx.createLinearGradient(0, foot - ROOT_FADE, 0, foot);
        fade.addColorStop(0, '#000');
        fade.addColorStop(1, 'transparent');
        sctx.globalCompositeOperation = 'destination-in';
        sctx.fillStyle = fade;
        sctx.fillRect(0, 0, dw, dh);
      }
      sctx.restore();
    }

    const sprite: LayerSprite = { spec, canvas: spriteCanvas, dx: x0, dy: y0, dw, dh };
    sprites.push(sprite);
    if (spec.isBase) baseSprite = sprite;
  }

  // Draw base behind floating ingredients; heavy items settle cleanly beneath lighter toppings.
  sprites.sort(
    (a, b) =>
      Number(b.spec.isBase) - Number(a.spec.isBase) ||
      Number(b.spec.weightClass === 'heavy') - Number(a.spec.weightClass === 'heavy') ||
      a.spec.order - b.spec.order,
  );

  const prepared: PreparedCutout = {
    mode: map.mode,
    width: fullW,
    height: fullH,
    anchorTopY: map.anchorTopY,
    sprites,
    baseSprite,
    plate: plateSpec && sheet && map.mode === 'layered' ? preparePlate(sprites, plateSpec, sheet) : undefined,
  };
  storePreparedCutout(cacheKey, prepared);
  return prepared;
}

interface PlateView {
  scale: number;
  offX: number;
  offY: number;
  anchorY: number;
  time: number;
  still: boolean;
  baseX: number;
  baseY: number;
  poses: Map<LayerSprite, { prog: number; bobY: number; microRot: number; paraX: number; paraY: number }>;
}

/**
 * A dish with both pictures: each topping leaves its own place on the plate, turns into what floats while it is still
 * low, and its place stays empty until it is back.
 */
function drawPlate(ctx: CanvasRenderingContext2D, prepared: PreparedCutout, plate: PreparedPlate, view: PlateView) {
  const { spec, sheet, pile, goals } = plate;
  const { scale, offX, offY } = view;
  const size = spec.scale * scale;
  const left = offX + spec.left * scale + view.baseX;
  const top = view.anchorY + view.baseY;
  const progress = prepared.sprites.map(sprite => Math.max(0, Math.min(1, view.poses.get(sprite)?.prog ?? 0)));
  const away = Math.max(0, ...progress);
  const dish = (row: number, alpha: number) => {
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sheet, 0, row, spec.width, spec.height, left, top, spec.width * size, spec.height * size);
  };
  ctx.save();
  // The emptied dish covers the whole one before that one goes, so the plate is never see-through.
  dish(0, 1 - soft((away - 0.07) / 0.07));
  dish(spec.emptyTop, soft(away / 0.07));
  ctx.restore();
  if (away <= 0) return;

  const homeOf = (index: number) => {
    const own = spec.piles[index];
    return own
      ? { x: left + (own.left + own.at[2] / 2) * size, y: top + (own.top + own.at[3] / 2) * size }
      : { x: left + spec.width * size / 2, y: top + spec.height * size * 0.4 };
  };
  // Where ingredients touch, they hover as one: no seam opens between them.
  const isJoined = Boolean(spec.parts);
  const sway = view.still || !isJoined ? 0 : Math.sin(view.time * 1.4) * 3 * scale;
  const paint = (x: number, y: number, turn: number, grow: number, alpha: number, draw: () => void) => {
    if (alpha <= 0.004) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(grow, grow);
    draw();
    ctx.restore();
  };

  prepared.sprites.forEach((sprite, index) => {
    const pose = view.poses.get(sprite);
    const share = progress[index];
    if (!pose) return;
    const home = homeOf(pile[index]);
    const x = offX + (sprite.dx + sprite.dw / 2) * scale;
    const y = offY + (sprite.dy + sprite.dh / 2) * scale;
    const goal = goals[pile[index]];
    const goalX = goal ? offX + goal.x * scale : x;
    const goalY = goal ? offY + goal.y * scale : y;
    const spread = 0.45 + 0.55 * share;
    paint(
      home.x + (goalX - home.x) * share + (x - goalX) * spread + pose.paraX,
      home.y + (goalY - home.y) * share + (y - goalY) * spread + (isJoined ? sway * share : pose.bobY) + pose.paraY,
      (isJoined ? 0 : pose.microRot) + (1 - share) * (index % 2 ? 0.08 : -0.08), goal ? 0.7 + 0.3 * share : 0.5 + 0.5 * share,
      // What has no place of its own on the plate shows only once it is clear of it.
      goal ? soft((share - 0.04) / 0.14) : soft((share - 0.2) / 0.35),
      () => ctx.drawImage(sprite.canvas, -sprite.dw * scale / 2, -sprite.dh * scale / 2, sprite.dw * scale, sprite.dh * scale),
    );
  });
  spec.piles.forEach(({ at: [sx, sy, w, h] }, index) => {
    const goal = goals[index];
    const home = homeOf(index);
    // A topping with nothing in the air to become fades where it lies.
    const share = goal.lead < 0 ? away : progress[goal.lead];
    const far = goal.lead < 0 ? 0 : share;
    paint(
      home.x + (offX + goal.x * scale - home.x) * far, home.y + (offY + goal.y * scale - home.y) * far,
      0, 1 - 0.15 * far, 1 - soft((share - 0.08) / 0.14),
      () => ctx.drawImage(sheet, sx, sy, w, h, -w * size / 2, -h * size / 2, w * size, h * size),
    );
  });
}

interface Moving {
  at: number;
  speed: number;
  /** Where it was when it was last sent somewhere. */
  from: number;
}

interface VerticalExplodedStageProps {
  src: string;
  vessel?: ExplodedVessel;
  exploded: boolean;
  onReady?: () => void;
  onError?: () => void;
}

/**
 * Seamless single-canvas exploded-view stage with distinct food ("staggered heavy settle")
 * and drink (continuous sine-wave pour that drains back into the cup before fading) physics,
 * plus 60fps dynamic radial drop shadows cast onto the plate/base surface for 3D depth.
 */
export function VerticalExplodedStage({ src, vessel, exploded, onReady, onError }: VerticalExplodedStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [prepared, setPrepared] = useState<PreparedCutout>();
  const readyRef = useRef(onReady);
  const errorRef = useRef(onError);
  const explodedRef = useRef(exploded);
  const vesselRef = useRef(vessel);
  const mountedRef = useRef(true);
  const pointerTarget = useRef({ x: 0, y: 0 });
  const pointerCurrent = useRef({ x: 0, y: 0 });
  const dragRef = useRef({ active: false, dragged: false, pointerId: -1, startX: 0, startY: 0 });
  const gyroTarget = useRef({ x: 0, y: 0 });
  const gyroCurrent = useRef({ x: 0, y: 0 });
  const gyroBaseline = useRef<{ beta: number; gamma: number } | undefined>(undefined);
  const gyroRequestedRef = useRef(false);
  const gyroCleanupRef = useRef<(() => void) | undefined>(undefined);
  const springsRef = useRef<Moving[]>([]);
  const camSpringRef = useRef({ at: exploded ? 1 : 0, speed: 0, from: exploded ? 1 : 0 });
  const clockRef = useRef({ heading: exploded, since: 0, liveTime: 0 });

  useEffect(() => { readyRef.current = onReady; }, [onReady]);
  useEffect(() => { errorRef.current = onError; }, [onError]);
  useEffect(() => { vesselRef.current = vessel; }, [vessel]);
  useEffect(() => {
    if (explodedRef.current !== exploded) {
      explodedRef.current = exploded;
      clockRef.current.heading = exploded;
      clockRef.current.since = 0;
      for (const part of [...springsRef.current, camSpringRef.current]) part.from = part.at;
    }
  }, [exploded]);

  const attachGyroListener = () => {
    if (gyroCleanupRef.current || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const { beta, gamma } = event;
      if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;

      if (!gyroBaseline.current) {
        gyroBaseline.current = { beta, gamma };
      } else {
        // Slowly adapt neutral posture so holding the phone naturally stays centered.
        gyroBaseline.current.beta += (beta - gyroBaseline.current.beta) * 0.008;
        gyroBaseline.current.gamma += (gamma - gyroBaseline.current.gamma) * 0.008;
      }

      const dx = (gamma - gyroBaseline.current.gamma) / GYRO_RANGE_DEG;
      const dy = (beta - gyroBaseline.current.beta) / GYRO_RANGE_DEG;
      gyroTarget.current.x = Math.max(-1, Math.min(1, dx));
      gyroTarget.current.y = Math.max(-1, Math.min(1, dy));
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    gyroCleanupRef.current = () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      gyroTarget.current.x = 0;
      gyroTarget.current.y = 0;
      gyroBaseline.current = undefined;
    };
  };

  useEffect(() => {
    mountedRef.current = true;
    if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
      const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationPermissionCtor;
      if (typeof ctor.requestPermission !== 'function') {
        attachGyroListener();
      }
    }

    return () => {
      mountedRef.current = false;
      gyroCleanupRef.current?.();
      gyroCleanupRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const url = getAssetUrl(src);
    const cached = preparedCache.get(url);
    if (cached) {
      // Refresh LRU recency on hit.
      preparedCache.delete(url);
      preparedCache.set(url, cached);
      setPrepared(cached);
      springsRef.current = cached.sprites.map(() => ({ at: explodedRef.current ? 1 : 0, speed: 0, from: explodedRef.current ? 1 : 0 }));
      camSpringRef.current = { at: explodedRef.current ? 1 : 0, speed: 0, from: explodedRef.current ? 1 : 0 };
      readyRef.current?.();
      return;
    }

    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    const start = (sheet?: HTMLImageElement) => {
      if (!active) return;
      try {
        const result = prepareCutout(img, url, vesselRef.current, sheet);
        // Always start collapsed so the initial auto-open visibly plays from plate -> exploded.
        springsRef.current = result.sprites.map(() => ({ at: 0, speed: 0, from: 0 }));
        camSpringRef.current = { at: 0, speed: 0, from: 0 };
        clockRef.current.heading = explodedRef.current;
        clockRef.current.since = 0;
        setPrepared(result);
        readyRef.current?.();
      } catch {
        errorRef.current?.();
      }
    };
    img.onload = () => {
      if (!active) return;
      if (!explodedPlate(src)) return start();
      const sheet = new Image();
      sheet.referrerPolicy = 'no-referrer';
      // Without the second picture the dish still opens, only its toppings stay on it.
      sheet.onload = () => start(sheet);
      sheet.onerror = () => start();
      sheet.src = getAssetUrl(explodedPlateImage(src));
    };
    img.onerror = () => {
      if (active) errorRef.current?.();
    };
    img.src = url;

    return () => {
      active = false;
    };
  }, [src]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host || !prepared) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const shadowSprite = getShadowSprite();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isPour = prepared.mode === 'pour';
    let raf = 0;
    let visible = true;
    let last = performance.now();
    let viewW = 0;
    let viewH = 0;

    const resize = () => {
      const rect = host.getBoundingClientRect();
      viewW = Math.max(1, rect.width);
      viewH = Math.max(1, rect.height);
      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    // A new size empties the canvas, so a dish at rest is drawn again.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); wake(); }) : undefined;
    observer?.observe(host);

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const clock = clockRef.current;
      const heading = explodedRef.current;
      clock.since += dt;
      clock.liveTime += dt;

      const pt = pointerTarget.current;
      const pc = pointerCurrent.current;
      const pRate = dragRef.current.active ? 7.8 : 5.2;
      const pEase = reducedMotion ? 1 : 1 - Math.exp(-pRate * dt);
      pc.x += (pt.x - pc.x) * pEase;
      pc.y += (pt.y - pc.y) * pEase;

      const gt = gyroTarget.current;
      const gc = gyroCurrent.current;
      const gEase = reducedMotion ? 1 : 1 - Math.exp(-4.6 * dt);
      gc.x += (gt.x - gc.x) * gEase;
      gc.y += (gt.y - gc.y) * gEase;

      const inputX = Math.max(-1, Math.min(1, pc.x + gc.x * 0.78));
      const inputY = Math.max(-1, Math.min(1, pc.y + gc.y * 0.78));

      const cam = camSpringRef.current;
      const goal = heading ? 1 : 0;
      let anyActive = false;
      const follow = (part: Moving, { stiffness, damping, delay }: LayerSpringPreset) => {
        if (reducedMotion || (part.from === goal && part.at === goal)) {
          part.at = goal;
          part.speed = 0;
          return;
        }
        const aim = part.from + (goal - part.from) * soft((clock.since - delay) / GLIDE);
        const steps = 4;
        const hdt = dt / steps;
        for (let s = 0; s < steps; s++) {
          part.speed += ((aim - part.at) * stiffness - part.speed * damping) * hdt;
          part.at += part.speed * hdt;
        }
        if (clock.since >= delay + GLIDE && Math.abs(goal - part.at) < 0.003 && Math.abs(part.speed) < 0.015) {
          part.at = goal;
          part.from = goal;
          part.speed = 0;
        } else {
          anyActive = true;
        }
      };
      follow(cam, heading ? CAMERA_OPEN : CAMERA_CLOSE);
      const camT = Math.max(0, Math.min(1.06, cam.at));
      const camClamped = Math.max(0, Math.min(1, camT));

      // Subtle 3D tilt following gyroscope (max ±4°) and pointer/touch drag (capped at ±5°).
      const tiltScale = 0.45 + camClamped * 0.55;
      const tiltX = reducedMotion
        ? 0
        : Math.max(-5, Math.min(5, (-gc.y * GYRO_MAX_TILT_DEG - pc.y * 4.2) * tiltScale));
      const tiltY = reducedMotion
        ? 0
        : Math.max(-5, Math.min(5, (gc.x * GYRO_MAX_TILT_DEG + pc.x * 4.5) * tiltScale));
      host.style.transform = `perspective(900px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;

      // Per-layer physics using each layer's food/drink preset.
      const springs = springsRef.current;
      let baseSpringAt = goal;

      for (let i = 0; i < prepared.sprites.length; i++) {
        const sp = springs[i] ?? (springs[i] = { at: goal, speed: 0, from: goal });
        const spec = prepared.sprites[i].spec;
        follow(sp, heading ? spec.springOpen : spec.springClose);
        if (spec.isBase) baseSpringAt = sp.at;
      }

      ctx.clearRect(0, 0, viewW, viewH);

      // Fit full 9:16 exploded composition cleanly inside host.
      const baseScale = Math.min(viewW / prepared.width, viewH / prepared.height) * FIT;
      const drawW = prepared.width * baseScale;
      const drawH = prepared.height * baseScale;
      const offX = (viewW - drawW) / 2;
      const offY = (viewH - drawH) / 2;
      const anchorY = offY + prepared.anchorTopY * drawH;
      const tLive = clock.liveTime;

      // Smoothly zoom camera onto the finished dish/glass when collapsed.
      const base = prepared.baseSprite;
      let focusX = viewW / 2;
      let focusY = offY + drawH * 0.80;
      let restZoom = 1.24;
      let baseDrawX = offX;
      let baseDrawY = offY + drawH * 0.72;
      let baseDrawW = drawW * 0.7;
      let baseDrawH = drawH * 0.22;

      if (base) {
        baseDrawX = offX + base.dx * baseScale;
        baseDrawY = offY + base.dy * baseScale;
        baseDrawW = base.dw * baseScale;
        baseDrawH = base.dh * baseScale;

        if (isPour) {
          const containerTop = offY + prepared.anchorTopY * drawH;
          const containerBottom = baseDrawY + baseDrawH;
          focusY = (containerTop + containerBottom) / 2;
          const containerH = Math.max(40, containerBottom - containerTop);
          restZoom = Math.min(1.7, Math.max(1.15, (viewH * 0.56) / containerH));
        } else {
          focusX = baseDrawX + baseDrawW / 2;
          focusY = baseDrawY + baseDrawH / 2;
          const dishW = Math.max(40, baseDrawW);
          restZoom = Math.min(2, Math.max(1.08, (viewW * 0.88) / dishW));
        }
      }

      const activeZoom = restZoom + (1 - restZoom) * camT;
      const activeFocusX = focusX + (viewW / 2 - focusX) * camT;
      const activeFocusY = focusY + (viewH / 2 - focusY) * camT;

      // Plate/base top surface reference plane for dynamic cast shadows.
      const surfaceCenterX = baseDrawX + baseDrawW / 2;
      const surfaceCenterY = isPour ? anchorY + 6 : baseDrawY + baseDrawH * 0.42;
      const surfaceHalfW = isPour ? baseDrawW * 0.42 : baseDrawW * 0.46;
      const heightNormDenom = Math.max(80, drawH * 0.68);

      // Compute per-sprite live transforms once so dynamic shadows & sprites stay perfectly synced.
      interface LivePose {
        sprite: LayerSprite;
        prog: number;
        clamped: number;
        destX: number;
        destY: number;
        destW: number;
        destH: number;
        liveCX: number;
        liveCY: number;
        bobY: number;
        microRot: number;
        burstSpin: number;
        spriteScale: number;
        paraX: number;
        paraY: number;
        heightRatio: number;
      }

      const floatingPoses: LivePose[] = [];
      let basePose: LivePose | undefined;

      for (let i = 0; i < prepared.sprites.length; i++) {
        const sprite = prepared.sprites[i];
        const sp = springs[i];
        const { spec } = sprite;
        const prog = Math.max(0, Math.min(1.24, sp.at));
        const clamped = Math.max(0, Math.min(1, prog));

        const destX = offX + sprite.dx * baseScale;
        const destY = offY + sprite.dy * baseScale;
        const destW = sprite.dw * baseScale;
        const destH = sprite.dh * baseScale;

        const isHeavy = spec.weightClass === 'heavy';
        const floatAmp = reducedMotion
          ? 0
          : spec.isBase
            ? 1.2 * camClamped
            : (isHeavy ? 1.8 + spec.depth * 2.2 : 3.2 + spec.depth * 4.8) * clamped;
        const floatFreq = isHeavy ? 1.2 : 1.62;
        const bobY = Math.sin(tLive * floatFreq + spec.phase) * floatAmp;
        const driftX = Math.cos(tLive * (isHeavy ? 0.92 : 1.22) + spec.phase * 1.3) * floatAmp * 0.42;
        const microRot = reducedMotion || spec.isBase
          ? 0
          : Math.sin(tLive * (isHeavy ? 1.05 : 1.45) + spec.phase) * (isHeavy ? 0.012 : 0.028) * clamped;

        const paraX = inputX * spec.depth * PARALLAX_MAX_X * (spec.isBase ? 0.35 : clamped);
        const paraY = inputY * spec.depth * PARALLAX_MAX_Y * (spec.isBase ? 0.35 : clamped);

        const cx = destX + destW / 2;
        const cy = destY + destH / 2;

        // Light food toppings lift subtly higher above their resting spot for lively hierarchy.
        const liftExtraY = !spec.isBase && !isPour ? Math.min(0, Math.max(-(spec.liftBoost - 1) * (anchorY - cy) * prog, TOP_ROOM - destY)) : 0;
        const originOffsetY = spec.isBase ? 0 : (anchorY - cy) * (1 - prog) * 0.96 + liftExtraY;
        const originOffsetX = spec.isBase ? 0 : (surfaceCenterX - cx) * (1 - prog) * (isPour ? 0.38 : 0.22);

        const liveCX = cx + originOffsetX + driftX + paraX;
        const liveCY = cy + originOffsetY + bobY + paraY;
        const spriteScale = spec.isBase
          ? 1
          : isPour
            ? 0.56 + prog * 0.44
            : (isHeavy ? 0.80 + prog * 0.20 : 0.66 + prog * 0.34);
        const burstSpin = spec.isBase
          ? 0
          : (1 - clamped) * ((i % 2 ? 1 : -1) * (isHeavy ? 0.03 : 0.08));

        const heightRatio = Math.max(0, Math.min(1.35, (surfaceCenterY - liveCY) / heightNormDenom));

        const pose: LivePose = {
          sprite,
          prog,
          clamped,
          destX,
          destY,
          destW,
          destH,
          liveCX,
          liveCY,
          bobY,
          microRot,
          burstSpin,
          spriteScale,
          paraX,
          paraY,
          heightRatio,
        };

        if (spec.isBase) {
          basePose = pose;
        } else {
          floatingPoses.push(pose);
        }
      }

      const finish = () => {
        host.dataset.dish = anyActive ? 'moving' : heading ? 'apart' : 'packed';
        // A dish that is whole lies still, and one out of sight draws nothing.
        raf = visible && (anyActive || (heading && !reducedMotion)) ? requestAnimationFrame(draw) : 0;
      };

      ctx.save();
      ctx.translate(viewW / 2, viewH / 2);
      ctx.scale(activeZoom, activeZoom);
      ctx.translate(-activeFocusX, -activeFocusY);

      // 1. Subtle grounded contact shadow beneath the base plate/glass.
      if (shadowSprite && base) {
        const contactAlpha = isPour ? 0.24 : 0.28;
        ctx.save();
        ctx.globalAlpha = contactAlpha;
        const cw = baseDrawW * (isPour ? 0.86 : 0.92);
        const ch = Math.max(14, baseDrawH * (isPour ? 0.09 : 0.34));
        ctx.drawImage(
          shadowSprite,
          surfaceCenterX - cw / 2 + (basePose?.paraX ?? 0) * 0.4,
          baseDrawY + baseDrawH - ch * 0.62,
          cw,
          ch,
        );
        ctx.restore();
      }

      if (prepared.plate && basePose) {
        drawPlate(ctx, prepared, prepared.plate, {
          scale: baseScale, offX, offY, anchorY, time: tLive, still: reducedMotion, baseX: basePose.paraX * 0.25, baseY: basePose.bobY * 0.42 + basePose.paraY * 0.25,
          poses: new Map(floatingPoses.map(pose => [pose.sprite, pose])),
        });
        ctx.restore();
        finish();
        return;
      }

      // 2. Floating ingredients and droplets come up from behind the dish, and never show below it.
      ctx.save();
      ctx.beginPath();
      ctx.rect(offX - viewW, offY - viewH, viewW * 3, baseDrawY + baseDrawH * (isPour ? 1 : 0.6) - offY + viewH);
      ctx.clip();
      for (let i = 0; i < floatingPoses.length; i++) {
        const p = floatingPoses[i];
        if (p.clamped <= 0.012) continue;

        // Drinks retract droplets solidly into the cup mouth before fading out at the very end.
        const alpha = isPour
          ? heading
            ? Math.min(1, p.clamped * 2.2)
            : Math.min(1, p.clamped / 0.18)
          : Math.min(1, p.clamped * 1.9);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.liveCX, p.liveCY);
        ctx.rotate(p.microRot + p.burstSpin);
        ctx.scale(p.spriteScale, p.spriteScale);
        ctx.drawImage(p.sprite.canvas, -p.destW / 2, -p.destH / 2, p.destW, p.destH);
        ctx.restore();
      }
      ctx.restore();

      // 3. Draw base plate / container (and drink pour stream).
      if (basePose) {
        const { sprite, destX, destY, destW, destH, bobY, paraX, paraY } = basePose;
        const pourT = Math.max(0, Math.min(1.06, baseSpringAt));
        const pourClamped = Math.max(0, Math.min(1, pourT));

        ctx.save();
        ctx.globalAlpha = 1;

        if (isPour) {
          const solidStartPx = Math.max(0, Math.floor(prepared.anchorTopY * prepared.height - sprite.dy));
          const srcH = sprite.canvas.height;
          const revealY = anchorY - (anchorY - offY) * pourT;

          // Solid bottom container (always 100% opaque, grounded).
          ctx.drawImage(
            sprite.canvas,
            0, solidStartPx, sprite.canvas.width, srcH - solidStartPx,
            destX + paraX * 0.14, destY + solidStartPx * baseScale + bobY * 0.25,
            destW, (srcH - solidStartPx) * baseScale,
          );

          // Upper pouring stream & splash: continuous sine wave while open; drains fully back into cup BEFORE fading.
          if (pourClamped > 0.01 && solidStartPx > POUR_SLICE_PX) {
            const streamAlpha = heading ? 1 : Math.min(1, pourClamped / 0.14);
            ctx.save();
            ctx.globalAlpha = streamAlpha;
            ctx.beginPath();
            ctx.rect(offX - viewW, revealY - 12 * pourT, viewW * 3, anchorY - revealY + 6 + 12 * pourT);
            ctx.clip();

            for (let sy = 0; sy < solidStartPx; sy += POUR_SLICE_PX) {
              const sh = Math.min(POUR_SLICE_PX, solidStartPx - sy);
              const norm = 1 - sy / solidStartPx;
              const taper = norm * norm;
              // Continuous gentle dual-harmonic liquid wave while open.
              const waveX = reducedMotion
                ? 0
                : (Math.sin(tLive * 2.25 + sy * 0.013) * 3.4 + Math.sin(tLive * 1.15 - sy * 0.008) * 1.4) *
                  taper *
                  pourClamped;
              const px = destX + waveX + paraX * taper * 0.72;
              const py = destY + sy * baseScale + bobY * taper * 0.36;
              // The head of the stream thins out, never a straight edge.
              const head = STREAM_HEAD * baseScale * (1 - 0.9 * pourClamped ** 8);
              const seen = soft((destY + sy * baseScale - revealY) / head);
              if (seen <= 0) continue;
              ctx.globalAlpha = streamAlpha * seen;
              ctx.drawImage(
                sprite.canvas,
                0, sy, sprite.canvas.width, sh,
                px, py, destW, sh * baseScale + (seen < 1 ? 0 : 0.6),
              );
            }
            ctx.restore();
          }
        } else {
          // Food base dish stays 100% opaque and solid with gentle heavy breathing.
          const cx = destX + destW / 2;
          const cy = destY + destH / 2;
          const subtleBreath = reducedMotion ? 1 : 1 + Math.sin(tLive * 1.25) * 0.006 * camClamped;
          ctx.translate(cx + paraX * 0.25, cy + bobY * 0.42 + paraY * 0.25);
          ctx.scale(subtleBreath, subtleBreath);
          ctx.drawImage(sprite.canvas, -destW / 2, -destH / 2, destW, destH);
        }

        ctx.restore();
      }

      // 4. Dynamic drop shadows cast onto the plate/tapak surface by each lifted layer.
      if (shadowSprite && base && !isPour) {
        ctx.save();
        for (let i = 0; i < floatingPoses.length; i++) {
          const p = floatingPoses[i];
          if (p.clamped <= 0.02) continue;

          // Shrink slightly and fade proportionally as the layer lifts higher.
          const shrink = 1 - Math.min(0.46, p.heightRatio * 0.38);
          const heightFade = 1 - Math.min(0.78, p.heightRatio * 0.68);
          const baseOpacity = p.sprite.spec.weightClass === 'heavy' ? 0.30 : 0.22;
          const shadowAlpha = p.clamped * baseOpacity * heightFade;
          if (shadowAlpha <= 0.008) continue;

          const maxOffsetX = surfaceHalfW * 0.72;
          const rawDx = p.liveCX - surfaceCenterX;
          const clampedDx = Math.max(-maxOffsetX, Math.min(maxOffsetX, rawDx * 0.68 + p.paraX * 0.35));
          const sx = surfaceCenterX + clampedDx;
          // Higher layers cast slightly offset deeper across the dish plane for convincing 3D separation.
          const depthY = (p.sprite.spec.cy - 0.5) * baseDrawH * 0.12;
          const sy = surfaceCenterY + depthY + p.paraY * 0.35;

          const sw = Math.max(12, Math.min(baseDrawW * 0.62, p.destW * 0.88)) * shrink;
          const sh = Math.max(6, sw * 0.32);

          ctx.globalAlpha = shadowAlpha;
          ctx.drawImage(shadowSprite, sx - sw / 2, sy - sh / 2, sw, sh);
        }
        ctx.restore();
      }

      ctx.restore();

      finish();
    };

    const wake = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(draw);
    };
    const sight = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); })
      : undefined;
    sight?.observe(host);
    wake();

    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      sight?.disconnect();
    };
  }, [prepared, exploded]);

  const maybeRequestGyroPermission = () => {
    if (gyroRequestedRef.current || gyroCleanupRef.current) return;
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationPermissionCtor;
    if (typeof ctor.requestPermission !== 'function') return;

    gyroRequestedRef.current = true;
    try {
      void ctor.requestPermission()
        .then(state => {
          if (state === 'granted' && mountedRef.current) {
            attachGyroListener();
          }
        })
        .catch(() => {
          // Silently fall back to pointer/touch drag parallax.
        });
    } catch {
      // Silently fall back to pointer/touch drag parallax.
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    maybeRequestGyroPermission();
    dragRef.current = {
      active: true,
      dragged: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.active && e.pointerId === drag.pointerId) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.dragged && Math.hypot(dx, dy) > POINTER_DRAG_THRESHOLD_PX) {
        drag.dragged = true;
      }
      pointerTarget.current.x = Math.max(-1, Math.min(1, dx / POINTER_DRAG_RANGE_PX));
      pointerTarget.current.y = Math.max(-1, Math.min(1, dy / POINTER_DRAG_RANGE_PX));
      return;
    }

    if (e.pointerType === 'mouse') {
      const rect = hostRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      pointerTarget.current.x = Math.max(-1, Math.min(1, nx * 0.5));
      pointerTarget.current.y = Math.max(-1, Math.min(1, ny * 0.5));
    }
  };

  const endDrag = () => {
    dragRef.current.active = false;
    pointerTarget.current.x = 0;
    pointerTarget.current.y = 0;
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.dragged) return;
    dragRef.current.dragged = false;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      ref={hostRef}
      className="lc-dish-exploded"
      data-dish="packed"
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={endDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClickCapture={handleClickCapture}
    >
      <canvas ref={canvasRef} />
    </div>
  );
}
