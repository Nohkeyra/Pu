import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Group, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { getAssetUrl } from '@/lib/utils';
import { translate } from '@/context/LanguageContext';
import { DISH_SOURCE_SIZE, explodedDishParts } from './explodedDishLayout';

const SECONDS = 1.05;
/** Layout units per source pixel once the dish is apart, and the units that fill the view. */
const APART_SCALE = 0.00182;
const VIEW = { width: 3.55, height: 3 };
/** The pieces hang this far along the line of sight, in front of everything on the table. */
const VIEW_DEPTH = 0.45;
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
  /** How far apart the dish is (0-1). The container reads it, so it never closes on the pieces. */
  apartRef: RefObject<number>;
  /** False while the container is still closed. */
  isOpen: () => boolean;
  language?: 'bm' | 'en';
  name?: string;
}

/** A dish that rises out of its container and comes apart in front of the viewer, then goes back. */
export function ExplodedDish({ image, exploded, fillHeight, fillWidth, foodRef, apartRef, isOpen, language, name }: ExplodedDishProps) {
  const parts = useMemo(() => (image ? explodedDishParts(image) : []), [image]);
  const root = useRef<Group>(null);
  const meshes = useRef<Array<Mesh | null>>([]);
  const labels = useRef<Array<HTMLSpanElement | undefined>>([]);
  const canvas = useThree(state => state.gl.domElement);
  const loaded = useRef(0);
  const invalidate = useThree(state => state.invalidate);
  const scratch = useMemo(() => ({
    facing: new Quaternion(), parent: new Quaternion(), turn: new Quaternion(), pose: new Quaternion(),
    from: new Vector3(), to: new Vector3(), view: new Vector3(), anchor: new Vector3(), scale: new Vector3(),
  }), []);

  useEffect(() => {
    let active = true;
    loaded.current = 0;
    const loader = new TextureLoader();
    const textures = parts.map((part, index) => loader.load(getAssetUrl(part.image), texture => {
      if (!active) return;
      const material = meshes.current[index]?.material as MeshBasicMaterial | undefined;
      if (material) {
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 16;
        material.map = texture;
        material.needsUpdate = true;
      }
      loaded.current++;
      invalidate();
    }));
    return () => {
      active = false;
      textures.forEach(texture => texture.dispose());
    };
  }, [parts, invalidate]);

  // Plain elements over the canvas: the names keep one readable size at any camera distance.
  useEffect(() => {
    const host = canvas.parentElement;
    if (!host || !language) return;
    labels.current = parts.map(part => {
      const text = part.label ? translate(part.label, language) : parts.length === 1 ? name : undefined;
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
  }, [canvas, parts, language, name, invalidate]);

  useEffect(() => { invalidate(); }, [exploded, parts, invalidate]);
  useEffect(() => () => {
    apartRef.current = 0;
    if (foodRef.current) foodRef.current.visible = true;
  }, [foodRef, apartRef, parts]);

  useFrame(({ camera, size: viewport }, delta) => {
    if (!root.current) return;
    // Wait for the pictures and the lid, so nothing appears empty or passes through the box.
    const ready = parts.length > 0 && loaded.current === parts.length && (apartRef.current > 0 || isOpen());
    const target = exploded && ready ? 1 : 0;
    const previous = apartRef.current;
    const step = Math.min(delta, 0.05) / SECONDS;
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const progress = instant ? target : previous + MathUtils.clamp(target - previous, -step, step);
    apartRef.current = progress;
    if (foodRef.current) foodRef.current.visible = progress === 0;
    root.current.visible = progress > 0;
    if (progress !== previous || progress !== target) invalidate();

    if (progress === 0 && previous === 0) return;

    const { facing, parent, turn, pose, from, to, view, anchor, scale: parentScale } = scratch;
    root.current.getWorldQuaternion(parent).invert();
    facing.copy(parent).multiply(camera.quaternion);
    root.current.getWorldScale(parentScale);
    const flatScale = fillWidth / DISH_SOURCE_SIZE;
    // Fit the layout to the view at the depth where it hangs.
    const depth = root.current.getWorldPosition(view).distanceTo(camera.position) * VIEW_DEPTH;
    const lens = camera as PerspectiveCamera;
    const viewHeight = 2 * Math.tan(MathUtils.degToRad(lens.fov) / 2) * depth / lens.zoom;
    const unit = Math.min(viewHeight / VIEW.height, viewHeight * viewport.width / viewport.height / VIEW.width);
    const shown = MathUtils.smoothstep(progress, 0.8, 1);
    parts.forEach(({ size, plated, apart: [x, y, scale, angle] }, index) => {
      const mesh = meshes.current[index];
      if (!mesh) return;
      const t = MathUtils.smootherstep(progress, (index % 5) * 0.04, 0.84 + (index % 5) * 0.04);
      from.set((plated[0] - DISH_SOURCE_SIZE / 2) * flatScale, fillHeight + 0.03, (plated[1] - DISH_SOURCE_SIZE / 2) * flatScale);
      to.set(x * unit, y * unit, -depth).applyQuaternion(camera.quaternion).add(camera.position);
      root.current!.worldToLocal(to);
      mesh.position.lerpVectors(from, to, t);
      turn.setFromAxisAngle(TURN_AXIS, -angle);
      pose.copy(facing).multiply(turn);
      mesh.quaternion.slerpQuaternions(FLAT, pose, t);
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
      {parts.map((part, index) => (
        <mesh key={`${part.image}-${index}`} ref={mesh => { meshes.current[index] = mesh; }} renderOrder={10 + index}>
          <planeGeometry />
          <meshBasicMaterial transparent alphaTest={0.02} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
