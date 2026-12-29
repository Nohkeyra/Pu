import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Group, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, SRGBColorSpace, TextureLoader, Vector3,
} from 'three';
import { getAssetUrl } from '@/lib/utils';
import type { DishRise, Rect, RisePiece } from './dishRiseLayout';
import type { ExplodedDishProps } from './ExplodedDish';

/** The plate hangs this far along the line of sight, in front of everything on the table. */
const VIEW_DEPTH = 0.45;
/** Seconds for the plate to leave the box and tip from the top view to the angled one. */
const LIFT = 0.6;
const RETURN_SPEED = 1.25;
const SPARKS = Array.from({ length: 16 }, (_, index) => {
  const random = (salt: number) => Math.abs((Math.sin(index * 91.7 + salt * 17.3) * 43758.5453) % 1);
  return { x: 260 + random(1) * 700, y: -60 + random(2) * 380, size: 10 + random(3) * 16, at: 1.35 + random(4) * 0.55, climb: 20 + random(5) * 45 };
});
const SPARK_SECONDS = 0.6;
const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

const clamp01 = (value: number) => MathUtils.clamp(value, 0, 1);
const smooth = (value: number) => MathUtils.smoothstep(value, 0, 1);
/** Fast out, then one soft overshoot. */
const rise = (value: number) => {
  const rest = clamp01(value) - 1;
  return 1 + 2.1 * rest ** 3 + 1.1 * rest ** 2;
};

interface Layer {
  rect: Rect;
  piece?: RisePiece;
  kind: 'ground' | 'top' | 'plate' | 'shadow' | 'piece' | 'front' | 'spark';
  index: number;
}

/** Back to front. */
function layers(dish: DishRise): Layer[] {
  const of = (kind: Layer['kind'], rect: Rect, index = 0, piece?: RisePiece): Layer => ({ kind, rect, index, piece });
  const pieces = dish.pieces.map((piece, index) => of('piece', piece.rect, index, piece));
  return [
    of('ground', dish.rects.shade),
    of('top', dish.rects.top),
    of('plate', dish.rects.plate),
    ...dish.pieces.flatMap((piece, index) => (piece.group === 'pickle' ? [] : [of('shadow', dish.rects.shade, index, piece)])),
    ...pieces.filter(({ piece }) => piece!.group === 'pickle'),
    of('front', dish.rects.front),
    ...pieces.filter(({ piece }) => piece!.group !== 'pickle'),
    ...SPARKS.map((_, index) => of('spark', dish.rects.spark, index)),
  ];
}

/**
 * The plate comes up out of the box and tips towards the viewer, then its own ingredients
 * rise out of the rice and the pickle bowl. Putting it away runs the same moves backwards.
 */
export function RisingDish({ dish, exploded, fillHeight, fillWidth, foodRef, apartRef, isOpen }: ExplodedDishProps & { dish: DishRise }) {
  const root = useRef<Group>(null);
  const table = useRef<Group>(null);
  const meshes = useRef<Array<Mesh | null>>([]);
  const time = useRef(0);
  const loaded = useRef(false);
  const canvas = useThree(state => state.gl.domElement);
  const invalidate = useThree(state => state.invalidate);
  const scratch = useMemo(() => ({
    facing: new Quaternion(), parent: new Quaternion(), from: new Vector3(), to: new Vector3(), over: new Vector3(),
    view: new Vector3(), scale: new Vector3(),
  }), []);
  const end = useMemo(() => Math.max(
    ...dish.pieces.map(piece => piece.start + piece.seconds),
    ...SPARKS.map(spark => spark.at + SPARK_SECONDS),
  ), [dish]);

  // One sheet for the whole dish: every layer is a window on it, with its own fade.
  const parts = useMemo(() => layers(dish).map(layer => {
    const [left, top, width, height] = layer.rect;
    const [sheetWidth, sheetHeight] = dish.sheet;
    const geometry = new PlaneGeometry();
    const u0 = left / sheetWidth, u1 = (left + width) / sheetWidth;
    const v0 = 1 - top / sheetHeight, v1 = 1 - (top + height) / sheetHeight;
    geometry.getAttribute('uv').array.set([u0, v0, u1, v0, u0, v1, u1, v1]);
    const material = new MeshBasicMaterial({ transparent: true, alphaTest: 0.004, depthWrite: false, toneMapped: false });
    return { ...layer, geometry, material };
  }), [dish]);
  useEffect(() => () => parts.forEach(({ geometry, material }) => {
    geometry.dispose();
    material.dispose();
  }), [parts]);

  useEffect(() => {
    loaded.current = false;
    time.current = 0;
    let active = true;
    const food = foodRef.current;
    const texture = new TextureLoader().load(getAssetUrl(dish.image), picture => {
      if (!active) return;
      picture.colorSpace = SRGBColorSpace;
      picture.anisotropy = 16;
      parts.forEach(({ material }) => {
        material.map = picture;
        material.needsUpdate = true;
      });
      loaded.current = true;
      invalidate();
    });
    return () => {
      active = false;
      texture.dispose();
      apartRef.current = 0;
      if (food) food.visible = true;
    };
  }, [dish, parts, apartRef, foodRef, invalidate]);

  useEffect(() => { invalidate(); }, [exploded, invalidate]);

  useFrame(({ camera, size: viewport }, delta) => {
    if (!root.current || !table.current) return;
    // Wait for the picture and the lid, so nothing appears empty or passes through the box.
    const heading = exploded && loaded.current && (time.current > 0 || isOpen());
    if (!heading && time.current === 0) {
      root.current.visible = false;
      return;
    }
    // The demand clock includes idle time in its first frame after a tap.
    const seconds = Math.min(delta, 0.05);
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    time.current = instant ? (heading ? end : 0)
      : MathUtils.clamp(time.current + (heading ? seconds : -seconds * RETURN_SPEED), 0, end);
    const now = time.current;
    const moving = heading ? now < end : now > 0;
    apartRef.current = now / end;
    if (foodRef.current) foodRef.current.visible = now === 0;
    root.current.visible = now > 0;
    // One more frame once home, so the container sees it may close.
    if (moving || !heading) invalidate();
    canvas.parentElement?.setAttribute('data-dish', moving ? 'moving' : heading ? 'apart' : 'packed');

    const { facing, parent, from, to, over, view, scale: parentScale } = scratch;
    root.current.getWorldQuaternion(parent).invert();
    facing.copy(parent).multiply(camera.quaternion);
    root.current.getWorldScale(parentScale);
    const depth = root.current.getWorldPosition(view).distanceTo(camera.position) * VIEW_DEPTH;
    const lens = camera as PerspectiveCamera;
    const viewHeight = 2 * Math.tan(MathUtils.degToRad(lens.fov) / 2) * depth / lens.zoom;
    const [frameX, frameY, frameWidth, frameHeight] = dish.frame;
    const [centreX, centreY] = dish.centre;
    const unit = Math.min(viewHeight / frameHeight, viewHeight * viewport.width / viewport.height / frameWidth);

    // The whole table moves as one: from lying in the box to standing in front of the viewer.
    const lift = clamp01(now / LIFT);
    const up = smooth(lift);
    from.set(0, fillHeight + 0.03, 0);
    to.set((centreX - frameX) * unit, (frameY - centreY) * unit, -depth).applyQuaternion(camera.quaternion).add(camera.position);
    root.current.worldToLocal(to);
    over.set(0, fillHeight + 1.15, 0);
    table.current.position.copy(from).multiplyScalar((1 - up) ** 2).addScaledVector(over, 2 * (1 - up) * up).addScaledVector(to, up * up);
    table.current.quaternion.slerpQuaternions(FLAT, facing, clamp01(lift * 1.3));
    const inBox = fillWidth / dish.rects.top[2] * dish.top.width / dish.plateWidth;
    table.current.scale.setScalar(MathUtils.lerp(inBox, unit / parentScale.x, up));

    // Seen from above the plate is nearly round; tipping it shortens it into the angled picture.
    const shown = MathUtils.smoothstep(lift, 0.35, 0.7);
    const stretch = MathUtils.lerp(1.5, 1, up);
    const place = (mesh: Mesh, x: number, y: number, width: number, height: number) => {
      mesh.position.set(x - centreX, (centreY - y) * stretch, 0);
      mesh.scale.set(width, height, 1);
    };

    parts.forEach(({ kind, rect: [, , width, height], index, piece, material }, order) => {
      const mesh = meshes.current[order];
      if (!mesh) return;
      let alpha = shown;
      if (kind === 'top') {
        const grow = dish.plateWidth / dish.top.width;
        const squash = MathUtils.lerp(1, 0.6, up);
        mesh.position.set((width / 2 - dish.top.centre[0]) * grow, (dish.top.centre[1] - height / 2) * grow * squash, 0);
        mesh.scale.set(width * grow, height * grow * squash, 1);
        alpha = 1 - MathUtils.smoothstep(lift, 0.5, 0.85);
      } else if (kind === 'plate') {
        place(mesh, centreX, centreY, width, height * stretch);
      } else if (kind === 'front') {
        place(mesh, dish.front[0], dish.front[1], width, height * stretch);
      } else if (kind === 'ground') {
        place(mesh, centreX + 20, centreY + 215, dish.plateWidth * 1.12, 190);
        alpha = shown * up * 0.55;
      } else if (kind === 'spark') {
        const spark = SPARKS[index];
        const age = clamp01((now - spark.at) / SPARK_SECONDS);
        place(mesh, spark.x, spark.y - spark.climb * age, spark.size, spark.size);
        alpha = Math.sin(Math.PI * age) * 0.9;
      } else if (piece) {
        const progress = clamp01((now - piece.start) / piece.seconds);
        const risen = progress === 0 ? 0 : rise(progress);
        const [restX, restY] = piece.rest;
        // A swirl on the way up, so the pieces do not climb on straight lines.
        const swirl = Math.sin(Math.PI * clamp01(risen)) * (index % 2 ? 34 : -34);
        const x = restX + (piece.apart[0] - restX) * smooth(clamp01(risen)) + swirl;
        const y = restY + (piece.apart[1] - restY) * risen;
        if (kind === 'shadow') {
          const [, , pieceWidth, pieceHeight] = piece.rect;
          place(mesh, restX + 10 + (x - restX) * 0.35, restY + 12, pieceWidth * 0.95, pieceHeight * 0.5);
          alpha = shown * clamp01(risen * 3) * (1 - 0.55 * clamp01(risen)) * 0.55;
        } else {
          // Spices lie on the rice all along; the rest comes up from inside it or from the bowl.
          const grown = piece.group === 'spice' ? 1 : 0.55 + 0.45 * clamp01(risen * 1.6);
          place(mesh, x, y, width * grown, height * grown);
          mesh.rotation.z = -piece.turn * (1 - clamp01(risen));
          if (piece.group === 'veg') alpha = shown * clamp01(risen * 4);
          if (piece.group === 'pickle') alpha = shown * clamp01(risen * 6);
        }
      }
      material.opacity = alpha;
      mesh.visible = alpha > 0.004;
    });
  });

  return (
    <group ref={root} visible={false}>
      <group ref={table}>
        {parts.map(({ geometry, material }, order) => (
          <mesh key={geometry.uuid} ref={mesh => { meshes.current[order] = mesh; }} geometry={geometry} material={material} renderOrder={10 + order} />
        ))}
      </group>
    </group>
  );
}
