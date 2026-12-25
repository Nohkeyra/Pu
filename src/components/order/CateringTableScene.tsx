import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import {
  BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, MathUtils,
  PerspectiveCamera, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3,
} from 'three';
import { HERITAGE_BATIK_PATTERN_URL } from '@/lib/utils';
import { cateringTableLayout, type CateringPreviewItem } from './cateringTableLayout';

const TARGET: [number, number, number] = [0, .7, -.44];
const DRAPE = 0.38;
const CLOTH_X = 16;
const CLOTH_Z = 40;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function walnutTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const data = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const wave = Math.sin(x * .018 + Math.sin(y * .024) * .8);
      const grain = Math.sin(y * .42 + wave * 1.6) * 8 + Math.sin(y * 1.9 + wave * 3) * 3;
      const bands = Math.sin(y * .085 + wave * .55) * 11;
      const noise = ((Math.imul(x + 17, y + 29) * 13) % 19) - 9;
      const tone = grain + bands + noise * .35;
      const i = (y * canvas.width + x) * 4;
      data.data.set([104 + tone, 65 + tone * .78, 41 + tone * .55, 255], i);
    }
  }
  ctx.putImageData(data, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 16;
  return texture;
}

function useBatikTexture() {
  const texture = useMemo(() => {
    const fallback = document.createElement('canvas');
    fallback.width = fallback.height = 1;
    const context = fallback.getContext('2d');
    if (context) { context.fillStyle = '#9d7958'; context.fillRect(0, 0, 1, 1); }
    const map = new CanvasTexture(fallback);
    map.colorSpace = SRGBColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.anisotropy = 16;
    return map;
  }, []);
  const invalidate = useThree(s => s.invalidate);
  useEffect(() => {
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      texture.image = image;
      texture.needsUpdate = true;
      invalidate();
    };
    image.src = HERITAGE_BATIK_PATTERN_URL;
    return () => { active = false; texture.dispose(); };
  }, [texture, invalidate]);
  return texture;
}

function makeCloth() {
  const geometry = new BufferGeometry();
  const count = (CLOTH_X + 1) * (CLOTH_Z + 1);
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(count * 2), 2));
  const indices: number[] = [];
  for (let z = 0; z < CLOTH_Z; z++) for (let x = 0; x < CLOTH_X; x++) {
    const a = z * (CLOTH_X + 1) + x;
    const b = a + CLOTH_X + 1;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  geometry.setIndex(indices);
  return geometry;
}

function shapeCloth(geometry: BufferGeometry, width: number, depth: number) {
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const half = depth / 2;
  for (let row = 0; row <= CLOTH_Z; row++) {
    const t = row / CLOTH_Z;
    // Reserve four mesh rows at each end for the rounded, hanging fabric.
    const middle = MathUtils.clamp((row - 4) / (CLOTH_Z - 8), 0, 1);
    const end = row < 4 ? (4 - row) / 4 : row > CLOTH_Z - 4 ? (row - CLOTH_Z + 4) / 4 : 0;
    const side = row < 4 ? -1 : 1;
    for (let col = 0; col <= CLOTH_X; col++) {
      const u = col / CLOTH_X;
      const x = (u - .5) * width;
      const wave = Math.sin(u * Math.PI * 7 + .4) * .025;
      const z = (middle - .5) * depth + side * (.075 * Math.sin(end * Math.PI / 2) + wave * end);
      const y = .022 - DRAPE * end ** 1.65 + wave * end + .007 * Math.sin(u * Math.PI * 4) * (1 - end);
      const i = row * (CLOTH_X + 1) + col;
      position.setXYZ(i, x, y, z);
      uv.setXY(i, u * width / 1.6, t * (2 * half + 2 * DRAPE) / 1.6);
    }
  }
  position.needsUpdate = true;
  uv.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

function Table({ width, depth, runnerWidth }: { width: number; depth: number; runnerWidth: number }) {
  const slab = useRef<Group>(null);
  const cloth = useMemo(() => makeCloth(), []);
  const wood = useMemo(() => walnutTexture(), []);
  const batik = useBatikTexture();
  const current = useRef({ width, depth, runnerWidth });
  const lastShape = useRef('');
  const invalidate = useThree(s => s.invalidate);
  useEffect(() => () => { wood?.dispose(); cloth.dispose(); }, [wood, cloth]);
  useEffect(() => { invalidate(); }, [width, depth, runnerWidth, invalidate]);
  useFrame((_, delta) => {
    const c = current.current;
    const immediate = reduceMotion();
    const d = Math.min(delta, .05);
    const next = (a: number, b: number) => immediate || Math.abs(a - b) < .005 ? b : MathUtils.damp(a, b, 8, d);
    c.width = next(c.width, width);
    c.depth = next(c.depth, depth);
    c.runnerWidth = next(c.runnerWidth, runnerWidth);
    slab.current?.scale.set(c.width, 1, c.depth);
    wood?.repeat.set(c.width / 3.5, c.depth / 1.6);
    const shapeKey = [c.runnerWidth, c.depth].join(':');
    if (lastShape.current !== shapeKey) {
      shapeCloth(cloth, c.runnerWidth, c.depth);
      lastShape.current = shapeKey;
    }
    if (c.width !== width || c.depth !== depth || c.runnerWidth !== runnerWidth) invalidate();
  });
  return <>
    <group ref={slab} scale={[width, 1, depth]}>
      <mesh position={[0, -.13, 0]} receiveShadow>
        <boxGeometry args={[1, .26, 1]} />
        <meshStandardMaterial map={wood} color={wood ? '#ffffff' : '#684129'} roughness={.83} />
      </mesh>
    </group>
    <mesh geometry={cloth} receiveShadow>
      <meshStandardMaterial map={batik} color="#e0c9a7" side={DoubleSide} roughness={0.92} />
    </mesh>
    <ContactShadows position={[0, .038, 0]} scale={[width, depth]} opacity={.62}
      blur={1.8} far={2.2} resolution={256} smooth={false} />
    {/* Ground the whole tray on the buffet table behind the canvas: a soft shadow under
        the slab, in the scene so it follows the camera when the customer orbits. */}
    <ContactShadows position={[0, -.259, 0]} scale={[width * 1.5, depth * 1.9]} opacity={.5}
      blur={2.6} far={.6} resolution={256} smooth={false} />
  </>;
}

function Drink({ image }: { image?: string }) {
  const group = useRef<Group>(null);
  const fallback = useRef<import('three').Mesh>(null);
  const imagePlane = useRef<import('three').Mesh>(null);
  const world = useMemo(() => new Vector3(), []);
  const material = useRef<import('three').MeshBasicMaterial>(null);
  const invalidate = useThree(s => s.invalidate);
  useEffect(() => {
    if (fallback.current) fallback.current.visible = true;
    if (imagePlane.current) imagePlane.current.visible = false;
    if (!image) return;
    let active = true;
    const map = new TextureLoader().load(image, loaded => {
      if (!active) { loaded.dispose(); return; }
      loaded.colorSpace = SRGBColorSpace;
      loaded.anisotropy = 16;
      if (fallback.current) fallback.current.visible = false;
      if (imagePlane.current) imagePlane.current.visible = true;
      if (material.current) {
        material.current.map = loaded;
        material.current.needsUpdate = true;
        material.current.color.set('#ffffff');
        material.current.opacity = 1;
      }
      invalidate();
    }, undefined, () => { invalidate(); });
    return () => { active = false; map.dispose(); };
  }, [image, invalidate]);
  useFrame(({ camera }) => {
    if (!group.current) return;
    group.current.getWorldPosition(world);
    group.current.rotation.y = Math.atan2(camera.position.x - world.x, camera.position.z - world.z);
  });
  // Upright photographic cutout; a neutral cup remains behind only until the image loads.
  return <group ref={group}>
    <mesh ref={fallback} position={[0, .51, 0]} castShadow>
      <cylinderGeometry args={[.32, .25, 1.02, 20]} />
      <meshStandardMaterial color="#b89b75" roughness={.8} />
    </mesh>
    {image && <mesh ref={imagePlane} position={[0, .79, 0]} castShadow>
      <planeGeometry args={[1.48, 1.58]} />
      <meshBasicMaterial ref={material} transparent opacity={0} alphaTest={.04} depthWrite={false} />
    </mesh>}
  </group>;
}

function Positioned({ position, children }: { position: [number, number, number]; children: ReactNode }) {
  const group = useRef<Group>(null);
  const invalidate = useThree(s => s.invalidate);
  const target = useMemo(() => new Vector3(...position), [position]);
  useEffect(() => { invalidate(); }, [target, invalidate]);
  useFrame((_, delta) => {
    if (!group.current) return;
    const p = group.current.position;
    if (p.equals(target)) return;
    if (reduceMotion() || p.distanceTo(target) < .005) p.copy(target);
    else p.lerp(target, 1 - Math.exp(-9 * Math.min(delta, .05)));
    // One more frame after the last step: what hangs in front of the viewer is placed before the table moves.
    invalidate();
  });
  const [initial] = useState(() => position);
  return <group ref={group} position={initial}>{children}</group>;
}

function CameraFit({ width, depth, positions }: {
  width: number;
  depth: number;
  positions: [number, number, number][];
}) {
  const { camera, size, invalidate } = useThree();
  const radius = Math.hypot(width / 2, depth / 2, 1.8);
  const pending = useRef(false);
  const desired = useRef(0);
  const initialized = useRef(false);
  const target = useMemo(() => new Vector3(...TARGET), []);

  useEffect(() => {
    const direction = camera.position.clone().sub(target).normalize();
    const right = new Vector3().crossVectors(camera.up, direction).normalize();
    const up = new Vector3().crossVectors(direction, right);
    const halfFov = MathUtils.degToRad(camera instanceof PerspectiveCamera ? camera.fov / 2 : 18);
    const vertical = Math.tan(halfFov);
    const horizontal = vertical * Math.max(.1, size.width / Math.max(1, size.height));
    const point = new Vector3();
    let distance = 3.4;

    // Fit the envelopes of the containers, leaving tabletop edges free to fall outside the shot.
    for (const [x, y, z] of positions) {
      for (const dx of [-1.61, 1.61]) for (const dy of [0, 2.1]) for (const dz of [-2.12, 1.84]) {
        point.set(x + dx, y + dy, z + dz).sub(target);
        const framing = Math.max(Math.abs(point.dot(right)) / horizontal, Math.abs(point.dot(up)) / vertical);
        distance = Math.max(distance, point.dot(direction) + framing * 1.12);
      }
    }

    desired.current = distance;
    pending.current = true;
    invalidate();
  }, [camera, positions, target, size.width, size.height, invalidate]);

  useFrame((_, delta) => {
    if (!pending.current) return;
    const direction = camera.position.clone().sub(target);
    const distance = direction.length();
    const goal = desired.current;
    const next = !initialized.current || reduceMotion() || Math.abs(distance - goal) < .025
      ? goal : MathUtils.damp(distance, goal, 7, Math.min(delta, .05));
    initialized.current = true;
    camera.position.copy(target).add(direction.normalize().multiplyScalar(next));
    camera.lookAt(target);
    pending.current = next !== goal;
    if (pending.current) invalidate();
  });
  return <OrbitControls target={TARGET} enableDamping enablePan={false}
    minDistance={Math.max(2.8, radius * .65)} maxDistance={radius * 5}
    minPolarAngle={.18} maxPolarAngle={Math.PI / 2 - .06} />;
}

export function CateringTableScene({ items, focusedId, exploded = false, renderFood, onReady, onUnavailable }: {
  items: readonly CateringPreviewItem[];
  focusedId?: string;
  exploded?: boolean;
  renderFood: (item: CateringPreviewItem, index: number) => ReactNode;
  onReady: () => void;
  onUnavailable: () => void;
}) {
  const entries: readonly CateringPreviewItem[] = items.length ? items : [{ id: 'empty-carton', drink: false }];
  const layout = useMemo(() => cateringTableLayout(entries.length), [entries.length]);
  // The table sinks a little while a dish is apart, so its container stays in sight below.
  const base = useMemo((): [number, number, number] => [0, exploded ? -0.42 * layout.depth : 0, 0], [exploded, layout.depth]);
  const canvas = useThree(s => s.gl.domElement);
  const ready = useRef(false);
  useEffect(() => {
    canvas.addEventListener('webglcontextlost', onUnavailable);
    return () => canvas.removeEventListener('webglcontextlost', onUnavailable);
  }, [canvas, onUnavailable]);
  useFrame(() => {
    if (!ready.current) { ready.current = true; onReady(); }
  });
  return <>
    <Positioned position={base}>
    <Table width={layout.width} depth={layout.depth} runnerWidth={layout.runnerWidth} />
    {entries.map((item, i) => <Positioned key={item.id} position={layout.positions[i]}>
      {item.drink ? <Drink image={item.image} /> : renderFood(item, i)}
      {focusedId === item.id && <mesh position={[0, .008, 1.16]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.12, .085]} />
        <meshBasicMaterial color="#ffe1a3" />
      </mesh>}
    </Positioned>)}
    </Positioned>
    <CameraFit width={layout.width} depth={layout.depth} positions={layout.positions} />
  </>;
}
