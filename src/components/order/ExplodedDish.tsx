import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Group, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, SRGBColorSpace, TextureLoader, Vector3,
} from 'three';
import { getAssetUrl } from '@/lib/utils';
import { translate } from '@/context/LanguageContext';
import { dishRiseLayout } from './dishRiseLayout';
import { DISH_SOURCE_SIZE, explodedDishLayout } from './explodedDishLayout';
import { RisingDish } from './RisingDish';

/** Layout units per source pixel once the dish is apart, and the units that fill the view. */
const APART_SCALE = 0.00455;
const VIEW = { width: 3.55, height: 3 };
/** The pieces hang this far along the line of sight, in front of everything on the table. */
const VIEW_DEPTH = 0.45;
// Out: a loose spring that passes its mark once. Back: stiffer, without overshoot.
const BURST = { stiffness: 95, damping: 14.5, stagger: 0.035 };
const RETURN = { stiffness: 210, damping: 29, stagger: 0.012 };
const SPIN = 1.5;
const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const TURN_AXIS = new Vector3(0, 0, 1);

export interface ExplodedDishProps {
  image?: string;
  exploded: boolean;
  /** Height of the food in its container, and the width the whole illustration covers there. */
  fillHeight: number;
  fillWidth: number;
  /** The food lying in the container; the pieces take its place while the dish is apart. */
  foodRef: RefObject<Group | null>;
  /** How far apart the dish is; 0 is back in place. The container never closes on the pieces. */
  apartRef: RefObject<number>;
  /** False while the container is still closed. */
  isOpen: () => boolean;
  language?: 'bm' | 'en';
  name?: string;
}

/** A dish taken apart in front of the viewer: its ingredients rise from it where it has that art, else it bursts into pieces. */
export function ExplodedDish(props: ExplodedDishProps) {
  const rise = useMemo(() => (props.image ? dishRiseLayout(props.image) : undefined), [props.image]);
  return rise ? <RisingDish {...props} dish={rise} /> : <BurstDish {...props} />;
}

/** A dish that bursts out of its container into pieces, then goes back. */
function BurstDish({ image, exploded, fillHeight, fillWidth, foodRef, apartRef, isOpen, language, name }: ExplodedDishProps) {
  const layout = useMemo(() => (image ? explodedDishLayout(image) : undefined), [image]);
  const root = useRef<Group>(null);
  const meshes = useRef<Array<Mesh | null>>([]);
  const labels = useRef<Array<HTMLSpanElement | undefined>>([]);
  const springs = useRef<Array<{ at: number; speed: number }>>([]);
  const clock = useRef({ heading: false, since: 0 });
  const loaded = useRef(false);
  const canvas = useThree(state => state.gl.domElement);
  const invalidate = useThree(state => state.invalidate);
  const scratch = useMemo(() => ({
    facing: new Quaternion(), parent: new Quaternion(), turn: new Quaternion(), pose: new Quaternion(),
    from: new Vector3(), to: new Vector3(), over: new Vector3(), view: new Vector3(), anchor: new Vector3(), scale: new Vector3(),
  }), []);

  // One picture per dish: every piece is a window on it.
  const material = useMemo(() => new MeshBasicMaterial({ transparent: true, alphaTest: 0.02, depthWrite: false, toneMapped: false }), []);
  useEffect(() => () => material.dispose(), [material]);
  const geometries = useMemo(() => (layout?.parts ?? []).map(({ uv: [left, top, right, bottom] }) => {
    const plane = new PlaneGeometry();
    plane.getAttribute('uv').array.set([left, 1 - top, right, 1 - top, left, 1 - bottom, right, 1 - bottom]);
    return plane;
  }), [layout]);
  useEffect(() => () => geometries.forEach(geometry => geometry.dispose()), [geometries]);

  useEffect(() => {
    loaded.current = false;
    springs.current = geometries.map(() => ({ at: 0, speed: 0 }));
    if (!layout) return;
    let active = true;
    const food = foodRef.current;
    const texture = new TextureLoader().load(getAssetUrl(layout.image), picture => {
      if (!active) return;
      picture.colorSpace = SRGBColorSpace;
      picture.anisotropy = 16;
      material.setValues({ map: picture });
      material.needsUpdate = true;
      loaded.current = true;
      invalidate();
    });
    return () => {
      active = false;
      texture.dispose();
      apartRef.current = 0;
      if (food) food.visible = true;
    };
  }, [layout, geometries, material, apartRef, foodRef, invalidate]);

  // Plain elements over the canvas: the names keep one readable size at any camera distance.
  useEffect(() => {
    const host = canvas.parentElement;
    if (!host || !language || !layout) return;
    labels.current = layout.parts.map(part => {
      const text = part.label ? translate(part.label, language) : layout.whole ? name : undefined;
      if (!text) return undefined;
      const label = document.createElement('span');
      label.className = 'lc-dish-part-label';
      label.textContent = text;
      host.append(label);
      return label;
    });
    invalidate();
    return () => {
      labels.current.forEach(label => label?.remove());
      labels.current = [];
    };
  }, [canvas, layout, language, name, invalidate]);

  useEffect(() => { invalidate(); }, [exploded, layout, invalidate]);

  useFrame(({ camera, size: viewport }, delta) => {
    if (!root.current || !layout) return;
    // Wait for the picture and the lid, so nothing appears empty or passes through the box.
    const heading = exploded && loaded.current && (apartRef.current > 0 || isOpen());
    if (!heading && apartRef.current === 0) {
      root.current.visible = false;
      return;
    }
    const time = clock.current;
    if (time.heading !== heading) {
      time.heading = heading;
      time.since = 0;
    }
    // The demand clock includes idle time in its first frame after a tap.
    const seconds = Math.min(delta, 0.05);
    time.since += seconds;
    const goal = heading ? 1 : 0;
    const { stiffness, damping, stagger } = heading ? BURST : RETURN;
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let moving = false;
    let furthest = 0;
    let least = 1;
    springs.current.forEach((spring, index) => {
      if (instant) {
        spring.at = goal;
        spring.speed = 0;
      } else if (time.since >= index * stagger) {
        for (let step = 0; step < 6; step++) {
          spring.speed += ((goal - spring.at) * stiffness - spring.speed * damping) * seconds / 6;
          spring.at += spring.speed * seconds / 6;
        }
        if (Math.abs(goal - spring.at) < 0.002 && Math.abs(spring.speed) < 0.02) {
          spring.at = goal;
          spring.speed = 0;
        }
      }
      moving ||= spring.at !== goal;
      furthest = Math.max(furthest, spring.at);
      least = Math.min(least, spring.at);
    });
    // Never exactly 0 before every piece is home.
    apartRef.current = moving ? Math.max(furthest, 0.001) : goal;
    if (foodRef.current) foodRef.current.visible = apartRef.current === 0;
    root.current.visible = apartRef.current > 0;
    // One more frame once home, so the container sees it may close.
    if (moving || !heading) invalidate();
    canvas.parentElement?.setAttribute('data-dish', moving ? 'moving' : heading ? 'apart' : 'packed');

    const { facing, parent, turn, pose, from, to, over, view, anchor, scale: parentScale } = scratch;
    root.current.getWorldQuaternion(parent).invert();
    facing.copy(parent).multiply(camera.quaternion);
    root.current.getWorldScale(parentScale);
    const flatScale = fillWidth / DISH_SOURCE_SIZE;
    // Fit the layout to the view at the depth where it hangs.
    const depth = root.current.getWorldPosition(view).distanceTo(camera.position) * VIEW_DEPTH;
    const lens = camera as PerspectiveCamera;
    const viewHeight = 2 * Math.tan(MathUtils.degToRad(lens.fov) / 2) * depth / lens.zoom;
    const unit = Math.min(viewHeight / VIEW.height, viewHeight * viewport.width / viewport.height / VIEW.width);
    const shown = MathUtils.smoothstep(least, 0.82, 0.98);
    layout.parts.forEach(({ size, plated, apart: [x, y, scale, angle] }, index) => {
      const mesh = meshes.current[index];
      if (!mesh) return;
      const t = springs.current[index].at;
      const inner = 1 - t;
      from.set((plated[0] - DISH_SOURCE_SIZE / 2) * flatScale, fillHeight + 0.03, (plated[1] - DISH_SOURCE_SIZE / 2) * flatScale);
      to.set(x * unit, y * unit, -depth).applyQuaternion(camera.quaternion).add(camera.position);
      root.current!.worldToLocal(to);
      // Up out of the box first, then outwards.
      over.set(from.x * 0.6, fillHeight + 1.15, from.z * 0.6);
      mesh.position.copy(from).multiplyScalar(inner * inner).addScaledVector(over, 2 * inner * t).addScaledVector(to, t * t);
      turn.setFromAxisAngle(TURN_AXIS, -angle + (index % 2 ? SPIN : -SPIN) * (index ? 1 : 0.25) * t * inner);
      pose.copy(facing).multiply(turn);
      mesh.quaternion.slerpQuaternions(FLAT, pose, MathUtils.clamp(t * 1.4, 0, 1));
      const pixel = MathUtils.lerp(flatScale, APART_SCALE * scale * unit / parentScale.x, t);
      mesh.scale.set(size[0] * pixel, size[1] * pixel, 1);
      const label = labels.current[index];
      if (!label) return;
      label.style.opacity = String(shown);
      anchor.set(x * unit, (y - size[1] * APART_SCALE * scale / 2) * unit, -depth)
        .applyQuaternion(camera.quaternion).add(camera.position).project(camera);
      label.style.transform = `translate(${(anchor.x + 1) / 2 * viewport.width}px, ${(1 - anchor.y) / 2 * viewport.height}px) translate(-50%, -50%)`;
    });
  });

  return (
    <group ref={root} visible={false}>
      {geometries.map((geometry, index) => (
        <mesh key={geometry.uuid} ref={mesh => { meshes.current[index] = mesh; }} geometry={geometry} material={material} renderOrder={10 + index} />
      ))}
    </group>
  );
}
