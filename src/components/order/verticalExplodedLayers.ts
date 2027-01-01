/** Pure connected-component segmentation for animating transparent 9:16 exploded-view cutouts. */

export type ExplodedMotionMode = 'layered' | 'pour';
export type ExplodedWeightClass = 'base' | 'heavy' | 'light';

export interface LayerSpringPreset {
  stiffness: number;
  damping: number;
  delay: number;
}

export interface ExplodedLayerSpec {
  id: number;
  /** Bounds in analysis-grid coordinates (0..width, 0..height). */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Normalized center (0..1). */
  cx: number;
  cy: number;
  /** Pixel count inside the analysis mask. */
  area: number;
  /** True for the anchored bottom dish/glass/bottle or continuous pour column. */
  isBase: boolean;
  /** Physical mass bucket driving staggered heavy-settle motion on food dishes. */
  weightClass: ExplodedWeightClass;
  /** Extra vertical peak multiplier during burst (light toppings rise slightly higher). */
  liftBoost: number;
  /** Preset spring physics when opening (false -> true). */
  springOpen: LayerSpringPreset;
  /** Preset spring physics when closing (true -> false). */
  springClose: LayerSpringPreset;
  /** Bottom-to-top stagger order (0 = lowest floating piece, 1 = highest). */
  order: number;
  /** Relative parallax/float depth multiplier (0.2..1). */
  depth: number;
  /** Cut loose from the dish it touches, so its lower edge must fade into it. */
  isRooted: boolean;
  /** Deterministic animation phase in radians. */
  phase: number;
}

export interface ExplodedLayerMap {
  width: number;
  height: number;
  mode: ExplodedMotionMode;
  /** For each pixel in width*height, layer index (0..layers.length-1) or -1 for transparent. */
  labels: Int32Array;
  layers: ExplodedLayerSpec[];
  /** Normalized vertical coordinate (0..1) where the solid bottom container/plate begins. */
  anchorTopY: number;
}

/** Where the plate, bowl or glass begins (0..1 down the picture), and whether something is poured into it. */
export interface ExplodedVessel {
  rim: number;
  pours: boolean;
}

interface RawComponent {
  id: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  sumX: number;
  sumY: number;
  area: number;
}

const ALPHA_THRESHOLD = 20;
const MIN_FLOATING_AREA = 10;

function seededPhase(index: number, cx: number, cy: number): number {
  const n = Math.sin(index * 12.9898 + cx * 78.233 + cy * 37.719) * 43758.5453;
  return (n - Math.floor(n)) * Math.PI * 2;
}

function buildSpringPresets(
  mode: ExplodedMotionMode,
  weightClass: ExplodedWeightClass,
  order: number,
): { open: LayerSpringPreset; close: LayerSpringPreset; liftBoost: number } {
  if (mode === 'pour') {
    if (weightClass === 'base') {
      // Continuous pour stream emerges smoothly from the glass and drains back in first on close.
      return {
        open: { stiffness: 96, damping: 16, delay: 0.04 },
        close: { stiffness: 126, damping: 20, delay: 0.0 },
        liftBoost: 1,
      };
    }
    // Flying droplets/ice/garnishes burst out and pull straight back into the cup BEFORE fading.
    return {
      open: { stiffness: 102, damping: 13.5, delay: 0.08 + order * 0.24 },
      close: { stiffness: 142, damping: 19.5, delay: (1 - order) * 0.14 },
      liftBoost: 1.05,
    };
  }

  // Food dishes: "staggered heavy settle".
  if (weightClass === 'base') {
    return {
      open: { stiffness: 118, damping: 22, delay: 0 },
      close: { stiffness: 112, damping: 22, delay: 0 },
      liftBoost: 1,
    };
  }

  if (weightClass === 'heavy') {
    // Heavy layers (rice, chicken/meat, main lauk): rise first with high damping and very subtle bounce.
    return {
      open: { stiffness: 112, damping: 20.5, delay: order * 0.16 },
      close: { stiffness: 106, damping: 20, delay: (1 - order) * 0.16 },
      liftBoost: 1,
    };
  }

  // Light layers (sambal, cucumber slices, fried shallots, keropok): rise slightly higher and land later.
  return {
    open: { stiffness: 86, damping: 11.2, delay: 0.15 + order * 0.34 },
    close: { stiffness: 84, damping: 14.2, delay: 0.12 + (1 - order) * 0.30 },
    liftBoost: 1.08 + (order * 0.06),
  };
}

/**
 * Segments a transparent RGBA buffer (typically downsampled ~128x230) into
 * clean non-cutting ingredient layers and detects whether the subject is a
 * continuous liquid pour (drinks) or discrete floating layers (dishes).
 */
export function buildExplodedLayerMap(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  vessel?: ExplodedVessel,
): ExplodedLayerMap {
  const total = width * height;
  const rawLabels = new Int32Array(total).fill(-1);
  const components: RawComponent[] = [];
  const queue = new Int32Array(total);

  for (let sy = 0; sy < height; sy++) {
    for (let sx = 0; sx < width; sx++) {
      const start = sy * width + sx;
      if (rawLabels[start] !== -1) continue;
      if (rgba[start * 4 + 3] <= ALPHA_THRESHOLD) continue;

      const id = components.length;
      rawLabels[start] = id;
      let qh = 0;
      let qt = 0;
      queue[qt++] = start;

      let minX = sx;
      let maxX = sx;
      let minY = sy;
      let maxY = sy;
      let sumX = 0;
      let sumY = 0;

      while (qh < qt) {
        const idx = queue[qh++];
        const x = idx % width;
        const y = (idx - x) / width;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        sumX += x;
        sumY += y;

        // 8-neighborhood keeps slightly thin stems/splashes together cleanly.
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const ni = ny * width + nx;
            if (rawLabels[ni] !== -1) continue;
            if (rgba[ni * 4 + 3] <= ALPHA_THRESHOLD) continue;
            rawLabels[ni] = id;
            queue[qt++] = ni;
          }
        }
      }

      components.push({ id, minX, minY, maxX, maxY, sumX, sumY, area: qt });
    }
  }

  if (components.length === 0) {
    return { width, height, mode: 'layered', labels: rawLabels, layers: [], anchorTopY: 0.72 };
  }

  // Pick the anchored base component: largest island occupying the lower portion.
  const bottomZone = height * 0.72;
  let baseComp = components[0];
  let bestScore = -1;
  for (const comp of components) {
    if (comp.maxY < bottomZone) continue;
    const score = comp.area * (0.6 + comp.maxY / height);
    if (score > bestScore) {
      bestScore = score;
      baseComp = comp;
    }
  }
  if (bestScore === -1) {
    baseComp = components.reduce((best, comp) => (comp.maxY > best.maxY ? comp : best), components[0]);
  }

  if (vessel) {
    // Known rim: the dish is what fills the picture below it, however large a cluster hangs above.
    const below = new Int32Array(components.length);
    for (let i = Math.floor(vessel.rim * height) * width; i < total; i++) if (rawLabels[i] !== -1) below[rawLabels[i]] += 1;
    baseComp = components.reduce((best, comp) => (below[comp.id] > below[best.id] ? comp : best), components[0]);
  }

  // Detect continuous pour (e.g. drinks where liquid connects top splash into mug/bottle).
  const spansTopToBottom = baseComp.minY < height * 0.36 && baseComp.maxY > height * 0.78;
  const mode: ExplodedMotionMode = spansTopToBottom && (vessel?.pours ?? true) ? 'pour' : 'layered';

  const rooted = new Set<number>();
  if (vessel && mode === 'layered') {
    const rimRow = Math.floor(vessel.rim * height);
    // Noodles, gravy or rice that touch the dish are let go of it at the rim, or they would stay behind as a stub.
    if (baseComp.minY < rimRow - 2) {
      const base = baseComp.id;
      const fresh = (id: number): RawComponent => ({ id, minX: width, minY: height, maxX: 0, maxY: 0, sumX: 0, sumY: 0, area: 0 });
      const add = (comp: RawComponent, x: number, y: number) => {
        comp.minX = Math.min(comp.minX, x);
        comp.maxX = Math.max(comp.maxX, x);
        comp.minY = Math.min(comp.minY, y);
        comp.maxY = Math.max(comp.maxY, y);
        comp.sumX += x;
        comp.sumY += y;
        comp.area += 1;
      };
      for (let start = 0; start < rimRow * width; start++) {
        if (rawLabels[start] !== base) continue;
        const part = fresh(components.length);
        components.push(part);
        rooted.add(part.id);
        let qh = 0;
        let qt = 0;
        rawLabels[start] = part.id;
        queue[qt++] = start;
        while (qh < qt) {
          const idx = queue[qh++];
          const x = idx % width;
          const y = (idx - x) / width;
          add(part, x, y);
          for (let ny = Math.max(0, y - 1); ny <= Math.min(rimRow - 1, y + 1); ny++) {
            for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
              const ni = ny * width + nx;
              if (rawLabels[ni] !== base) continue;
              rawLabels[ni] = part.id;
              queue[qt++] = ni;
            }
          }
        }
      }
      const rest = fresh(base);
      for (let i = rimRow * width; i < total; i++) if (rawLabels[i] === base) add(rest, i % width, Math.floor(i / width));
      components[base] = rest;
      baseComp = rest;
    }
    // Three packets side by side are one thing to stand on.
    for (const comp of components) {
      if (comp.id === baseComp.id || comp.minY < rimRow - 1 || comp.maxY < height * 0.8) continue;
      for (let i = comp.minY * width; i < (comp.maxY + 1) * width; i++) if (rawLabels[i] === comp.id) rawLabels[i] = baseComp.id;
      comp.area = 0;
    }
  }

  // Keep the base + meaningful floating pieces; attach tiny stray specks to nearest kept island.
  const kept = components.filter(comp => comp.id === baseComp.id || comp.area >= MIN_FLOATING_AREA);
  const rootedIdx = new Set(kept.flatMap((comp, idx) => rooted.has(comp.id) ? [idx] : []));
  const keptMap = new Map<number, number>();
  kept.forEach((comp, idx) => keptMap.set(comp.id, idx));

  const remap = new Int32Array(components.length);
  for (const comp of components) {
    if (!comp.area) continue;
    const direct = keptMap.get(comp.id);
    if (direct !== undefined) {
      remap[comp.id] = direct;
      continue;
    }
    const cx = comp.sumX / comp.area;
    const cy = comp.sumY / comp.area;
    let nearestIdx = keptMap.get(baseComp.id) ?? 0;
    let nearestDist = Infinity;
    for (let i = 0; i < kept.length; i++) {
      const target = kept[i];
      // A drop in the air goes with what flies, never with the dish.
      if (vessel && kept.length > 1 && target.id === baseComp.id && comp.maxY < vessel.rim * height) continue;
      const tx = target.sumX / target.area;
      const ty = target.sumY / target.area;
      const d = Math.hypot(cx - tx, cy - ty);
      if (d < nearestDist) {
        nearestDist = d;
        nearestIdx = i;
      }
    }
    remap[comp.id] = nearestIdx;
  }

  const labels = new Int32Array(total).fill(-1);
  const bounds = kept.map(() => ({ minX: width, minY: height, maxX: 0, maxY: 0, sumX: 0, sumY: 0, area: 0 }));

  for (let i = 0; i < total; i++) {
    const rawId = rawLabels[i];
    if (rawId === -1) continue;
    const newId = remap[rawId];
    labels[i] = newId;
    const x = i % width;
    const y = (i - x) / width;
    const b = bounds[newId];
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y > b.maxY) b.maxY = y;
    b.sumX += x;
    b.sumY += y;
    b.area++;
  }

  const baseIdx = keptMap.get(baseComp.id) ?? 0;
  const floatingIds = bounds
    .map((_, idx) => idx)
    .filter(idx => idx !== baseIdx)
    .sort((a, b) => bounds[b].sumY / bounds[b].area - bounds[a].sumY / bounds[a].area);

  const maxFloatingArea = floatingIds.reduce((max, idx) => Math.max(max, bounds[idx].area), 1);

  const orderByIdx = new Map<number, number>();
  floatingIds.forEach((idx, rank) => {
    orderByIdx.set(idx, floatingIds.length <= 1 ? 0.6 : rank / (floatingIds.length - 1));
  });

  const layers: ExplodedLayerSpec[] = bounds.map((b, idx) => {
    const cx = b.area ? b.sumX / b.area / width : 0.5;
    const cy = b.area ? b.sumY / b.area / height : 0.5;
    const isBase = idx === baseIdx;
    const order = isBase ? 0 : (orderByIdx.get(idx) ?? 0.5);
    const depth = isBase ? 0.14 : 0.34 + (1 - cy) * 0.66;

    let weightClass: ExplodedWeightClass = 'base';
    if (!isBase) {
      if (mode === 'pour') {
        weightClass = 'light';
      } else {
        const relArea = b.area / maxFloatingArea;
        const weightScore = Math.min(1, relArea * 0.72 + cy * 0.28);
        weightClass = weightScore >= 0.42 ? 'heavy' : 'light';
      }
    }

    const preset = buildSpringPresets(mode, weightClass, order);

    return {
      id: idx,
      minX: b.minX,
      minY: b.minY,
      maxX: b.maxX,
      maxY: b.maxY,
      cx,
      cy,
      area: b.area,
      isBase,
      weightClass,
      liftBoost: preset.liftBoost,
      springOpen: preset.open,
      springClose: preset.close,
      order,
      isRooted: rootedIdx.has(idx),
      depth: Math.max(0.12, Math.min(1, depth)),
      phase: seededPhase(idx + 1, cx, cy),
    };
  });

  // Without a known rim the container of a pour is taken to be roughly the bottom 25% of the frame.
  const anchorTopY = vessel ? vessel.rim : mode === 'pour'
    ? 0.72
    : Math.max(0.55, Math.min(0.86, bounds[baseIdx].minY / height));

  return { width, height, mode, labels, layers, anchorTopY };
}
