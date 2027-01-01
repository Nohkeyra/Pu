import { describe, expect, it } from 'vitest';
import { buildExplodedLayerMap } from './verticalExplodedLayers';

function makeBuffer(w: number, h: number) {
  return new Uint8ClampedArray(w * h * 4);
}

function paintRect(buf: Uint8ClampedArray, w: number, x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      buf[(y * w + x) * 4 + 3] = 255;
    }
  }
}

describe('buildExplodedLayerMap', () => {
  it('segments discrete floating dish ingredients and anchors the bottom plate', () => {
    const w = 64;
    const h = 100;
    const buf = makeBuffer(w, h);
    // Bottom plate
    paintRect(buf, w, 10, 82, 54, 95);
    // Floating middle layer
    paintRect(buf, w, 20, 48, 42, 58);
    // Floating top layer
    paintRect(buf, w, 22, 16, 40, 26);
    // Tiny stray rice speck near the top layer (must attach, not drop)
    paintRect(buf, w, 20, 24, 20, 24);

    const result = buildExplodedLayerMap(buf, w, h);
    expect(result.mode).toBe('layered');
    expect(result.layers).toHaveLength(3);
    const base = result.layers.find(l => l.isBase);
    expect(base).toBeDefined();
    expect(base!.minY).toBe(82);
    // Every opaque pixel including the stray speck must be mapped to a valid layer.
    const speckIdx = 24 * w + 20;
    expect(result.labels[speckIdx]).toBeGreaterThanOrEqual(0);
    // Top floating layer should have higher order than middle floating layer.
    const floating = result.layers.filter(l => !l.isBase).sort((a, b) => a.order - b.order);
    expect(floating[0].cy).toBeGreaterThan(floating[1].cy);
  });

  it('detects continuous liquid pour mode for drinks while keeping stray droplets independent', () => {
    const w = 64;
    const h = 100;
    const buf = makeBuffer(w, h);
    // Continuous stream + mug spanning top to bottom
    paintRect(buf, w, 26, 8, 38, 95);
    // Separate floating droplet island
    paintRect(buf, w, 8, 36, 14, 42);

    const result = buildExplodedLayerMap(buf, w, h);
    expect(result.mode).toBe('pour');
    expect(result.layers).toHaveLength(2);
    expect(result.layers.filter(l => l.isBase)).toHaveLength(1);
    expect(result.layers.filter(l => !l.isBase)).toHaveLength(1);
  });

  it('lets go of noodles that touch the bowl at its rim, and keeps the bowl whole', () => {
    const [w, h] = [64, 100];
    const buf = makeBuffer(w, h);
    paintRect(buf, w, 10, 80, 54, 95);
    // Noodles from high above down into the bowl.
    paintRect(buf, w, 28, 20, 36, 85);
    const rim = 0.8;
    const { mode, layers, labels, anchorTopY } = buildExplodedLayerMap(buf, w, h, { rim, pours: false });
    expect(mode).toBe('layered');
    expect(anchorTopY).toBe(rim);
    const [bowl, noodles] = [layers.find(layer => layer.isBase)!, layers.find(layer => layer.isRooted)!];
    expect([bowl.minY, bowl.maxY]).toEqual([80, 95]);
    expect([noodles.minY, noodles.maxY]).toEqual([20, 79]);
    expect(labels[50 * w + 30]).toBe(noodles.id);
    // The same column over a glass is poured, and stays one stream.
    const drink = buildExplodedLayerMap(buf, w, h, { rim, pours: true });
    expect(drink.mode).toBe('pour');
    expect(drink.layers).toHaveLength(1);
  });

  it('stands three packets on the table as one', () => {
    const [w, h] = [64, 100];
    const buf = makeBuffer(w, h);
    for (const x of [6, 26, 46]) paintRect(buf, w, x, 78, x + 12, 94);
    paintRect(buf, w, 24, 20, 40, 60);
    const { layers } = buildExplodedLayerMap(buf, w, h, { rim: 0.78, pours: true });
    expect(layers).toHaveLength(2);
    expect(layers.find(layer => layer.isBase)).toMatchObject({ minX: 6, maxX: 58 });
  });

  it('never takes a large cluster above the plate for the plate', () => {
    const [w, h] = [64, 100];
    const buf = makeBuffer(w, h);
    paintRect(buf, w, 20, 84, 44, 92);
    paintRect(buf, w, 4, 20, 60, 76);
    const { layers } = buildExplodedLayerMap(buf, w, h, { rim: 0.84, pours: false });
    expect(layers.find(layer => layer.isBase)).toMatchObject({ minY: 84, maxY: 92 });
  });
});
