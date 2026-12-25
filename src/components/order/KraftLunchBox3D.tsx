import { useEffect, useMemo, useRef, type ComponentProps, type ReactNode } from 'react';
import { addAfterEffect, Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import {
  BufferGeometry, CanvasTexture, CircleGeometry, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, MathUtils,
  Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import { triggerLightImpact } from '../../lib/haptics';
import { CateringTableScene } from './CateringTableScene';
import { ExplodedDish } from './ExplodedDish';
import type { CateringPreviewItem } from './cateringTableLayout';
import { dressPlateAsLiner, findPlateEllipse } from './cartonFoodLiner';

type Point = [number, number, number];
type PaperMaterials = [MeshStandardMaterial, MeshStandardMaterial, MeshStandardMaterial];

const THICKNESS = 0.008;
const GUSSET_OFFSET = 0.006;
// Large four-flap carton: 160 x 115 mm base, 195 x 140 mm opening, 62.5 mm tall.
const MM = 1.3 / 97.5;
const HEIGHT = 62.5 * MM;
const BASE_X = 80 * MM;
const BASE_Z = 57.5 * MM;
const RIM_X = 97.5 * MM;
const RIM_Z = 70 * MM;
const TAPER_X = RIM_X - BASE_X;
const TAPER_Z = RIM_Z - BASE_Z;
const WALL_ANGLE_X = Math.atan(TAPER_X / HEIGHT);
const WALL_ANGLE_Z = Math.atan(TAPER_Z / HEIGHT);
const CREASE = '#9e784d';

interface PreviewProps {
  folded: boolean;
  /** The dish is taken apart above its open container. */
  exploded?: boolean;
  /** Set where there is room to name the pieces. */
  labelLanguage?: 'bm' | 'en';
  dishName?: string;
  step: number;
  selectionKey: string;
  miniature?: boolean;
  tableItems?: readonly CateringPreviewItem[];
  focusedId?: string;
  onToggle?: () => void;
  foodImage?: string;
  bowl?: boolean;
  onFrame?: (canvas: HTMLCanvasElement) => void;
  onReady: () => void;
  onSettled?: (folded: boolean) => void;
  onUnavailable: () => void;
}

function buildPanel(points: Point[]) {
  const vertices = points.map(point => new Vector3(...point));
  const axis = vertices[1].clone().sub(vertices[0]).normalize();
  const normal = axis.clone().cross(vertices[2].clone().sub(vertices[0])).normalize();
  const across = normal.clone().cross(axis);
  const positions: number[] = [];
  const uvs: number[] = [];
  const geometry = new BufferGeometry();
  const depth = THICKNESS / 2;

  function triangle(a: Vector3, b: Vector3, c: Vector3) {
    for (const vertex of [a, b, c]) {
      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(vertex.dot(axis) * 0.84, vertex.dot(across) * 0.84);
    }
  }

  const outside = vertices.map(vertex => vertex.clone().addScaledVector(normal, depth));
  const inside = vertices.map(vertex => vertex.clone().addScaledVector(normal, -depth));
  for (let i = 1; i < vertices.length - 1; i++) triangle(outside[0], outside[i], outside[i + 1]);
  geometry.addGroup(0, positions.length / 3, 0);
  const insideStart = positions.length / 3;
  for (let i = 1; i < vertices.length - 1; i++) triangle(inside[0], inside[i + 1], inside[i]);
  geometry.addGroup(insideStart, positions.length / 3 - insideStart, 1);
  const edgeStart = positions.length / 3;
  for (let i = 0; i < vertices.length; i++) {
    const next = (i + 1) % vertices.length;
    triangle(outside[i], inside[i], inside[next]);
    triangle(outside[i], inside[next], outside[next]);
  }
  geometry.addGroup(edgeStart, positions.length / 3 - edgeStart, 2);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function PaperPanel({ points, materials }: { points: Point[]; materials: PaperMaterials }) {
  const geometry = useMemo(() => buildPanel(points), [points]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={materials} castShadow receiveShadow />;
}

function bakeKraftTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return undefined;

  // Bake tooth and two fibre directions once, with a fixed seed.
  let seed = 7429;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pixels = context.createImageData(256, 256);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const tone = 237 + random() * 18;
    pixels.data.set([tone, tone, tone, 255], index);
  }
  context.putImageData(pixels, 0, 0);
  for (let index = 0; index < 3300; index++) {
    const x = random() * 256;
    const y = random() * 256;
    const direction = (index % 3 ? 0.36 : 1.40) + (random() - 0.5) * 1.2;
    const length = 1 + random() * 8;
    context.strokeStyle = index % 4 ? 'rgba(53, 29, 10, .17)' : 'rgba(255, 250, 237, .45)';
    context.lineWidth = 0.25 + random() * 0.68;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + Math.cos(direction) * length, y + Math.sin(direction) * length);
    context.stroke();
  }

  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function useKraftMaterials() {
  const paper = useMemo(() => {
    const texture = bakeKraftTexture();
    const surface = { color: '#c29b6e', map: texture, bumpMap: texture, bumpScale: 0.0034, metalness: 0.02 };
    const materials: PaperMaterials = [
      new MeshStandardMaterial({ ...surface, roughness: 0.9 }),
      new MeshStandardMaterial({ ...surface, roughness: 0.45 }),
      new MeshStandardMaterial({ color: CREASE, roughness: 0.9, metalness: 0.02 }),
    ];
    return { materials, texture };
  }, []);
  useEffect(() => () => {
    paper.texture?.dispose();
    paper.materials.forEach(material => material.dispose());
  }, [paper]);
  return paper.materials;
}

const BASE: Point[] = [
  [-BASE_X, 0, BASE_Z], [-BASE_X, 0, -BASE_Z], [BASE_X, 0, -BASE_Z], [BASE_X, 0, BASE_Z],
];

const WALLS: Point[][] = [
  [[-BASE_X, 0, BASE_Z], [BASE_X, 0, BASE_Z], [RIM_X, HEIGHT, RIM_Z], [-RIM_X, HEIGHT, RIM_Z]],
  [[BASE_X, 0, -BASE_Z], [-BASE_X, 0, -BASE_Z], [-RIM_X, HEIGHT, -RIM_Z], [RIM_X, HEIGHT, -RIM_Z]],
  [[-BASE_X, 0, -BASE_Z], [-BASE_X, 0, BASE_Z], [-RIM_X, HEIGHT, RIM_Z], [-RIM_X, HEIGHT, -RIM_Z]],
  [[BASE_X, 0, BASE_Z], [BASE_X, 0, -BASE_Z], [RIM_X, HEIGHT, -RIM_Z], [RIM_X, HEIGHT, RIM_Z]],
];

const GUSSETS = [-1, 1].flatMap(side => [-1, 1].map(end => {
  const foot: Point = [side * BASE_X, 0, end * BASE_Z];
  const corner: Point = [side * RIM_X, HEIGHT, end * RIM_Z];
  const fold: Point = [side * (RIM_X - 0.063 * TAPER_X / HEIGHT), HEIGHT - 0.063, end * (RIM_Z - 0.42)];
  const web = [foot, corner, fold];
  if (side * end < 0) web.reverse();
  // Both halves are pinched inward and lie flat against the inside of the short side wall.
  const offset = ([x, y, z]: Point, distance: number): Point => [
    x - side * Math.cos(WALL_ANGLE_X) * distance,
    y + Math.sin(WALL_ANGLE_X) * distance,
    z,
  ];
  const first = web.map(point => offset(point, GUSSET_OFFSET));
  const second = web.map(point => offset(point, 2 * GUSSET_OFFSET));
  const crease = [foot, fold].map(point => offset(point, 2 * GUSSET_OFFSET + 0.004));
  const origin = new Vector3(...crease[0]);
  const axis = new Vector3(...crease[1]).sub(origin).normalize();
  return { key: `${side}:${end}`, first, second, crease, origin, axis, side };
}));

function Crease({ points }: { points: Point[] }) {
  const [start, end] = points.map(point => new Vector3(...point));
  const direction = end.clone().sub(start);
  const center = start.clone().add(end).multiplyScalar(0.5);
  const axis = new Vector3(0, 1, 0).cross(direction).normalize();
  const angle = new Vector3(0, 1, 0).angleTo(direction);
  // A scored line sits on the outer face instead of merging both webs into one polygon.
  return (
    <mesh position={center} onUpdate={mesh => mesh.setRotationFromAxisAngle(axis, angle)}>
      <cylinderGeometry args={[0.004, 0.004, direction.length(), 5]} />
      <meshStandardMaterial color={CREASE} roughness={0.9} />
    </mesh>
  );
}

// Four flaps hinge on the rim: the two plain side flaps fold in first, then the
// two wide locking flaps meet in the middle, where the back tab locks into the
// front flap's slot.
const FLAP_INSET = 0.03;
const FLAP_CHAMFER = 0.14;
const SIDE_FLAP_LENGTH = 0.42;
const SIDE_HALF = RIM_Z - FLAP_INSET;
const SIDE_FLAP: Point[] = [
  [0, 0, -SIDE_HALF], [0, SIDE_FLAP_LENGTH, -SIDE_HALF + SIDE_FLAP_LENGTH],
  [0, SIDE_FLAP_LENGTH, SIDE_HALF - SIDE_FLAP_LENGTH], [0, 0, SIDE_HALF],
];
const LEFT_SIDE_FLAP = [...SIDE_FLAP].reverse();
const LOCK_FLAP_LENGTH = RIM_Z - 0.012;
const TAB_NECK = 0.08;
// The back flap rides one board thickness higher so its tab neck clears the front flap.
const BACK_FLAP_LIFT = 0.009;
const SLOT_Y = LOCK_FLAP_LENGTH - (TAB_NECK - 0.024);

function longFlap(length: number): Point[] {
  const half = RIM_X - FLAP_INSET;
  return [
    [-half, 0, 0], [half, 0, 0], [half, length - FLAP_CHAMFER, 0],
    [half - FLAP_CHAMFER, length, 0], [-half + FLAP_CHAMFER, length, 0], [-half, length - FLAP_CHAMFER, 0],
  ];
}
const FRONT_FLAP = longFlap(LOCK_FLAP_LENGTH);
const BACK_FLAP = longFlap(LOCK_FLAP_LENGTH).reverse();
const TAB_NECK_PANEL: Point[] = ([
  [-0.09, 0, 0], [0.09, 0, 0], [0.09, TAB_NECK, 0], [-0.09, TAB_NECK, 0],
] as Point[]).reverse();
const TAB_HEAD: Point[] = ([
  [-0.17, 0, 0], [0.17, 0, 0], [0.2, 0.05, 0], [0.14, 0.12, 0], [-0.14, 0.12, 0], [-0.2, 0.05, 0],
] as Point[]).reverse();

// The carton is filled to about 80% of its height.
const FOOD_FILL = 0.8;
const FOOD_HEIGHT = HEIGHT * FOOD_FILL;
const FOOD_CROP = 1.22;
const FOOD_WIDTH = 2 * (BASE_X + TAPER_X * FOOD_FILL - 0.03);
const FOOD_DEPTH = 2 * (BASE_Z + TAPER_Z * FOOD_FILL - 0.012);
const FOOD_ASPECT = FOOD_WIDTH / FOOD_DEPTH;
const FOOD_TEXTURE_WIDTH = 768;
const FOOD_TEXTURE_HEIGHT = Math.round(FOOD_TEXTURE_WIDTH / FOOD_ASPECT);
const FRONT_PRINT_ASPECT = 1.12 / 0.40;

function buildFoodSurface() {
  const surface = new PlaneGeometry(FOOD_WIDTH, FOOD_DEPTH, 64, 44);
  surface.rotateX(-Math.PI / 2);
  const points = surface.getAttribute('position');
  const uv = surface.getAttribute('uv');
  const colors: number[] = [];
  for (let index = 0; index < points.count; index++) {
    const x = uv.getX(index) * 2 - 1;
    const y = uv.getY(index) * 2 - 1;
    points.setY(index, 0.055 * (1 - x * x) * (1 - y * y));

    // Map the rectangular carton to the center of the circular dish cutout.
    const cropX = x * Math.sqrt(1 - y * y / 2) / FOOD_CROP;
    const cropY = y * Math.sqrt(1 - x * x / 2) / FOOD_CROP;
    uv.setXY(index, 0.5 + 0.5 * cropX, 0.5 + 0.5 * cropY);
    const shade = 1 - 0.42 * MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(y)), 0.68, 1);
    colors.push(shade, shade, shade);
  }
  surface.setAttribute('color', new Float32BufferAttribute(colors, 3));
  surface.computeVertexNormals();
  return surface;
}

function textureCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

const BOWL_FOOD_HEIGHT = .61;
const BOWL_HEIGHT = .76;
const OPEN_LID_HEIGHT = .99;
const OPEN_LID_DEPTH = -1.6;
const OPEN_LID_ANGLE = 1.1;

function buildBowlFoodSurface() {
  const surface = new CircleGeometry(.966, 48).rotateX(-Math.PI / 2);
  const uv = surface.getAttribute('uv');
  const colors = [1, 1, 1];
  for (let index = 0; index < uv.count; index++) {
    uv.setXY(index, .5 + (uv.getX(index) - .5) / FOOD_CROP, .5 + (uv.getY(index) - .5) / FOOD_CROP);
    if (index > 0) colors.push(.82, .82, .82);
  }
  surface.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return surface;
}

// A soft mound under the food, so it does not sit flat like a sticker.
const FOOD_RELIEF = 0.06;
const RELIEF_SCALE = 8;
const PLATE_SAMPLE = 128;

function markForUpload(texture?: CanvasTexture) {
  if (texture) texture.needsUpdate = true;
}

/** Turns the plate ring of a cropped dish illustration into liner and draws the food mound. */
function dressCartonFood(
  photo: HTMLCanvasElement, relief: HTMLCanvasElement, image: HTMLImageElement,
  crop: { x: number; y: number; width: number; height: number },
) {
  const photoContext = photo.getContext('2d');
  const reliefContext = relief.getContext('2d');
  const sample = textureCanvas(PLATE_SAMPLE, PLATE_SAMPLE);
  const sampleContext = sample.getContext('2d', { willReadFrequently: true });
  if (!photoContext || !reliefContext || !sampleContext) return;
  reliefContext.clearRect(0, 0, relief.width, relief.height);
  try {
    // Fit the plate on the whole illustration: the carton crop can clip its top and bottom.
    sampleContext.drawImage(image, 0, 0, PLATE_SAMPLE, PLATE_SAMPLE);
    const fitted = findPlateEllipse(sampleContext.getImageData(0, 0, PLATE_SAMPLE, PLATE_SAMPLE).data, PLATE_SAMPLE, PLATE_SAMPLE);
    if (!fitted) return;
    const scaleX = image.naturalWidth / PLATE_SAMPLE * photo.width / crop.width;
    const scaleY = image.naturalHeight / PLATE_SAMPLE * photo.height / crop.height;
    const plate = {
      cx: fitted.cx * scaleX - crop.x * photo.width / crop.width,
      cy: fitted.cy * scaleY - crop.y * photo.height / crop.height,
      rx: fitted.rx * scaleX,
      ry: fitted.ry * scaleY,
    };
    const pixels = photoContext.getImageData(0, 0, photo.width, photo.height);
    const mound = dressPlateAsLiner(pixels.data, photo.width, photo.height, plate);
    photoContext.putImageData(pixels, 0, 0);

    const moundPixels = new ImageData(photo.width, photo.height);
    mound.forEach((height, index) => {
      const value = Math.round(height * 255);
      moundPixels.data.set([value, value, value, 255], index * 4);
    });
    const full = textureCanvas(photo.width, photo.height);
    full.getContext('2d')?.putImageData(moundPixels, 0, 0);
    // Scaling down, then sampling up on the GPU, gives the mound soft edges.
    reliefContext.imageSmoothingEnabled = true;
    reliefContext.imageSmoothingQuality = 'high';
    reliefContext.drawImage(full, 0, 0, relief.width, relief.height);
  } catch (error) {
    // A cross-origin image cannot be read back; show it unchanged rather than fail.
    console.debug('Carton liner styling unavailable:', error);
    reliefContext.clearRect(0, 0, relief.width, relief.height);
  }
}

function FoodInBox({ url, selectionKey, bowl = false }: { url?: string; selectionKey: string; bowl?: boolean }) {
  const fillHeight = bowl ? BOWL_FOOD_HEIGHT : FOOD_HEIGHT;
  const aspect = bowl ? 1 : FOOD_ASPECT;
  const mesh = useRef<Mesh>(null);
  const material = useRef<MeshStandardMaterial>(null);
  const progress = useRef(1);
  const nextImage = useRef<HTMLImageElement | null>(null);
  const invalidate = useThree(state => state.invalidate);
  const resources = useMemo(() => {
    const canvas = textureCanvas(FOOD_TEXTURE_WIDTH, bowl ? FOOD_TEXTURE_WIDTH : FOOD_TEXTURE_HEIGHT);
    const previous = textureCanvas(canvas.width, canvas.height);
    const incoming = textureCanvas(canvas.width, canvas.height);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 16;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    const relief = textureCanvas(canvas.width / RELIEF_SCALE, canvas.height / RELIEF_SCALE);
    const reliefTexture = bowl ? undefined : new CanvasTexture(relief);
    return { canvas, previous, incoming, texture, relief, reliefTexture, geometry: bowl ? buildBowlFoodSurface() : buildFoodSurface() };
  }, [bowl]);

  useEffect(() => () => {
    resources.texture.dispose();
    resources.reliefTexture?.dispose();
    resources.geometry.dispose();
  }, [resources]);

  useEffect(() => {
    let active = true;
    const start = (image: HTMLImageElement | null) => {
      if (!active) return;
      const context = resources.previous.getContext('2d');
      context?.clearRect(0, 0, resources.canvas.width, resources.canvas.height);
      context?.drawImage(resources.canvas, 0, 0);
      if (image) {
        // Resample and apply a subtle contrast adjustment once per dish, not per animation frame.
        const incoming = resources.incoming.getContext('2d');
        if (incoming) {
          const { width, height } = resources.incoming;
          const { naturalWidth, naturalHeight } = image;
          const cropWidth = Math.min(naturalWidth, naturalHeight * aspect);
          const cropHeight = cropWidth / aspect;
          incoming.clearRect(0, 0, width, height);
          incoming.save();
          incoming.imageSmoothingEnabled = true;
          incoming.imageSmoothingQuality = 'high';
          if ('filter' in incoming) incoming.filter = 'contrast(1.06)';
          incoming.drawImage(image, (naturalWidth - cropWidth) / 2, (naturalHeight - cropHeight) / 2,
            cropWidth, cropHeight, 0, 0, width, height);
          incoming.restore();
          if (!bowl) {
            dressCartonFood(resources.incoming, resources.relief, image, {
              x: (naturalWidth - cropWidth) / 2, y: (naturalHeight - cropHeight) / 2, width: cropWidth, height: cropHeight,
            });
          }
        }
      } else {
        resources.relief.getContext('2d')?.clearRect(0, 0, resources.relief.width, resources.relief.height);
      }
      markForUpload(resources.reliefTexture);
      nextImage.current = image;
      progress.current = 0;
      invalidate();
    };
    if (url) {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => start(image);
      image.onerror = () => start(null);
      image.src = url;
    } else {
      start(null);
    }
    return () => { active = false; };
  }, [url, selectionKey, resources, aspect, bowl, invalidate]);

  useFrame((_, delta) => {
    if (progress.current === 1) return;
    const context = resources.canvas.getContext('2d');
    if (!context || !mesh.current) return;
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = instant ? 1 : Math.min(1, progress.current + Math.min(delta, 0.06) / 0.42);
    progress.current = t;
    const fade = MathUtils.smoothstep(t, 0, 0.81);
    const { width, height } = resources.canvas;
    context.clearRect(0, 0, width, height);
    const image = nextImage.current;
    context.globalAlpha = image ? 1 : 1 - fade;
    context.drawImage(resources.previous, 0, 0);
    if (image) {
      context.globalAlpha = fade;
      context.drawImage(resources.incoming, 0, 0);
    }
    context.globalAlpha = 1;
    if (material.current?.map) material.current.map.needsUpdate = true;
    const drop = (1 - MathUtils.smoothstep(t, 0, 0.65)) * (bowl ? .05 : .12);
    mesh.current.position.y = fillHeight + (image ? drop : 0);
    if (t < 1) invalidate();
  });

  return (
    <mesh ref={mesh} geometry={resources.geometry} position-y={fillHeight} receiveShadow>
      <meshStandardMaterial
        ref={material}
        map={resources.texture}
        bumpMap={resources.texture}
        bumpScale={0.025}
        displacementMap={resources.reliefTexture}
        displacementScale={FOOD_RELIEF}
        roughness={0.58}
        envMapIntensity={0.5}
        vertexColors
        transparent
        alphaTest={0.06}
      />
    </mesh>
  );
}

function drawTrackedText(
  context: CanvasRenderingContext2D, text: string, center: number, y: number, spacing: number,
) {
  const letters = Array.from(text);
  const widths = letters.map(letter => context.measureText(letter).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + spacing * (letters.length - 1);
  let x = center - total / 2;
  context.textAlign = 'left';
  letters.forEach((letter, index) => {
    context.fillText(letter, x, y);
    x += widths[index] + spacing;
  });
}

function useCartonPrint(sticker: boolean) {
  const texture = useMemo(() => {
    const canvas = textureCanvas(2048, 512);
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    if (sticker) {
      // Retain the original sticker proportions on the existing lid plane.
      context.scale(canvas.width / 384, canvas.height / 144);
      context.fillStyle = '#fff9ee';
      context.beginPath();
      context.roundRect(3, 3, 378, 138, 10);
      context.fill();
    }
    context.textBaseline = 'middle';
    if (sticker) {
      context.fillStyle = '#3e2a1b';
      context.font = '800 55px sans-serif';
      drawTrackedText(context, 'WAWASAN', 192, 75, 5);
    } else {
      // Compensate for the decal's aspect so the higher-resolution stamp retains its shape.
      const artworkWidth = 256 * FRONT_PRINT_ASPECT;
      context.scale(canvas.width / artworkWidth, canvas.height / 256);
      context.fillStyle = '#3c281b';
      context.font = '800 89px sans-serif';
      drawTrackedText(context, 'WAWASAN', artworkWidth / 2, 91, 7);
      context.font = '700 31px sans-serif';
      drawTrackedText(context, 'PAK USOP CATERING', artworkWidth / 2, 187, 3);
    }
    const print = new CanvasTexture(canvas);
    print.colorSpace = SRGBColorSpace;
    print.magFilter = LinearFilter;
    print.minFilter = LinearFilter;
    print.generateMipmaps = false;
    print.anisotropy = 16;
    return print;
  }, [sticker]);
  useEffect(() => () => texture?.dispose(), [texture]);
  return texture;
}

function CartonPrint({ sticker = false, texture }: { sticker?: boolean; texture?: CanvasTexture }) {
  if (!texture) return null;
  return (
    <mesh
      position={sticker ? [0, LOCK_FLAP_LENGTH - 0.24, -0.006] : [0, HEIGHT / 2, BASE_Z + TAPER_Z / 2 + 0.007]}
      rotation={sticker ? [0, Math.PI, Math.PI] : [WALL_ANGLE_Z, 0, 0]}
    >
      <planeGeometry args={sticker ? [0.68, 0.26] : [1.12, 0.40]} />
      <meshStandardMaterial map={texture} alphaTest={0.15} roughness={0.91} />
    </mesh>
  );
}

function foldSegment(progress: number, start: number, end: number) {
  return MathUtils.smootherstep(progress, start, end);
}

function useCartonResources() {
  const materials = useKraftMaterials();
  const front = useCartonPrint(false);
  const sticker = useCartonPrint(true);
  return { materials, front, sticker };
}

function Carton({ folded, exploded = false, labelLanguage, dishName, miniature, foodImage, step, selectionKey, onToggle, onReady, onSettled, onUnavailable, resources, manageContext = true }: PreviewProps & {
  resources: ReturnType<typeof useCartonResources>;
  manageContext?: boolean;
}) {
  const { materials, front, sticker } = resources;
  const carton = useRef<Group>(null);
  const webs = useRef<Array<Group | null>>([]);
  const stepStarted = useRef(0);
  const lastStep = useRef(step);
  const lastSelection = useRef(selectionKey);
  const bounceStarted = useRef(-1000);
  const leftFlap = useRef<Group>(null);
  const rightFlap = useRef<Group>(null);
  const frontFlap = useRef<Group>(null);
  const backFlap = useRef<Group>(null);
  const backTab = useRef<Group>(null);
  const progress = useRef(0);
  const food = useRef<Group>(null);
  const apart = useRef(0);
  const wasOut = useRef(false);
  const lastTarget = useRef(folded);
  const invalidate = useThree(state => state.invalidate);
  const canvas = useThree(state => state.gl.domElement);

  useEffect(() => {
    if (!manageContext) return;
    canvas.addEventListener('webglcontextlost', onUnavailable);
    return () => canvas.removeEventListener('webglcontextlost', onUnavailable);
  }, [canvas, onUnavailable, manageContext]);

  useEffect(() => {
    invalidate();
  }, [folded, exploded, selectionKey, step, invalidate]);

  const rendered = useRef(false);
  useFrame((_, delta) => {
    const now = performance.now();
    if (!rendered.current) {
      rendered.current = true;
      stepStarted.current = now;
      onReady();
    }
    if (lastStep.current !== step) {
      lastStep.current = step;
      stepStarted.current = now;
    }
    // The box gives a small kick as the food bursts out.
    const out = apart.current > 0;
    if (out && !wasOut.current) bounceStarted.current = now;
    wasOut.current = out;
    if (lastSelection.current !== selectionKey) {
      lastSelection.current = selectionKey;
      bounceStarted.current = now;
    }
    const closing = folded && !exploded && apart.current === 0;
    const target = closing ? 1 : 0;
    const previous = progress.current;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The demand clock includes idle time in its first frame after a button press.
    const elapsed = lastTarget.current === closing ? delta : 0;
    lastTarget.current = closing;
    const distance = Math.min(Math.abs(target - previous), elapsed / 1.28);
    progress.current = reduceMotion ? target : previous + Math.sign(target - previous) * distance;
    const t = progress.current;
    // Close in carton order: sides, front, then the back flap with its tab.
    const sides = MathUtils.lerp(-0.85, Math.PI / 2, foldSegment(t, 0, 0.38));
    leftFlap.current!.rotation.z = -sides;
    rightFlap.current!.rotation.z = sides;
    frontFlap.current!.rotation.x = MathUtils.lerp(1.4, -(Math.PI / 2 - 0.012), foldSegment(t, 0.26, 0.62));
    backFlap.current!.rotation.x = MathUtils.lerp(-0.5, Math.PI / 2 - 0.012, foldSegment(t, 0.5, 0.9));
    backTab.current!.rotation.x = 1.25 * foldSegment(t, 0.84, 1);
    if (t === target && t !== previous) {
      if (closing && !reduceMotion) {
        bounceStarted.current = now;
        if (manageContext) void triggerLightImpact();
      }
      onSettled?.(closing);
    }

    const intro = reduceMotion || step !== 1 ? 1 : Math.min(1, (now - stepStarted.current) / 1850);
    const bounce = reduceMotion ? 1 : Math.min(1, (now - bounceStarted.current) / 425);
    const pose = carton.current!;
    const offset = step === 3 ? 0.25 : 0;
    pose.position.x = reduceMotion ? offset : MathUtils.damp(pose.position.x, offset, 8, delta);
    const angle = step === 3 ? 0.16 : 0;
    pose.rotation.y = step === 1 ? -(1 - MathUtils.smoothstep(intro, 0, 1)) * 0.55
      : reduceMotion ? angle : MathUtils.damp(pose.rotation.y, angle, 8, delta);
    pose.position.y = Math.sin(Math.PI * 3 * bounce) * (1 - bounce) ** 2 * 0.058;
    webs.current.forEach((web, index) => {
      const { axis, side } = GUSSETS[index];
      const settled = MathUtils.smoothstep(intro, index * 0.08, 0.58 + index * 0.09);
      web?.quaternion.setFromAxisAngle(axis, -side * (1 - settled) * 0.62);
    });
    if (t !== target || intro < 1 || bounce < 1 || Math.abs(pose.position.x - offset) > 0.002 || Math.abs(pose.rotation.y - angle) > 0.002) invalidate();
  });

  return (
    <group ref={carton} onClick={onToggle ? event => {
      if (event.delta <= 5) onToggle();
    } : undefined}>
      <PaperPanel points={BASE} materials={materials} />
      {WALLS.map((wall, index) => <PaperPanel key={index} points={wall} materials={materials} />)}
      {GUSSETS.map(({ key, first, second, crease, origin }, index) => (
        <group key={key}>
          <PaperPanel points={first} materials={materials} />
          <group position={origin} ref={web => { webs.current[index] = web; }}>
            <group position={[-origin.x, -origin.y, -origin.z]}>
              <PaperPanel points={second} materials={materials} />
              <Crease points={crease} />
            </group>
          </group>
        </group>
      ))}
      <CartonPrint texture={front} />
      <group ref={food}><FoodInBox url={foodImage} selectionKey={selectionKey} /></group>
      {!miniature && <ExplodedDish image={foodImage} exploded={exploded} foodRef={food} apartRef={apart}
        fillHeight={FOOD_HEIGHT} fillWidth={FOOD_WIDTH * FOOD_CROP} isOpen={() => progress.current < 0.12}
        language={labelLanguage} name={dishName} />}
      <group ref={leftFlap} position={[-RIM_X, HEIGHT - 0.012, 0]}>
        <PaperPanel points={LEFT_SIDE_FLAP} materials={materials} />
      </group>
      <group ref={rightFlap} position={[RIM_X, HEIGHT - 0.012, 0]}>
        <PaperPanel points={SIDE_FLAP} materials={materials} />
      </group>
      <group ref={frontFlap} position={[0, HEIGHT, RIM_Z]}>
        <PaperPanel points={FRONT_FLAP} materials={materials} />
        <mesh position={[0, SLOT_Y, THICKNESS / 2 + 0.001]}>
          <planeGeometry args={[0.36, 0.018]} />
          <meshStandardMaterial color="#3a2414" roughness={0.95} />
        </mesh>
      </group>
      <group ref={backFlap} position={[0, HEIGHT + BACK_FLAP_LIFT, -RIM_Z]}>
        <PaperPanel points={BACK_FLAP} materials={materials} />
        <CartonPrint sticker texture={sticker} />
        <group position={[0, LOCK_FLAP_LENGTH, 0]}>
          <PaperPanel points={TAB_NECK_PANEL} materials={materials} />
        </group>
        <group ref={backTab} position={[0, LOCK_FLAP_LENGTH + TAB_NECK, 0]}>
          <PaperPanel points={TAB_HEAD} materials={materials} />
        </group>
      </group>
    </group>
  );
}

// Profiles run from the base to the rolled rim, then back down the inside.
const BOWL_PROFILE = [
  [0, .02], [.71, .02], [.74, .046], [1.02, .727], [1.052, .737],
  [1.055, .758], [1.035, BOWL_HEIGHT], [1.013, .742], [.726, .063], [0, .063],
].map(([radius, height]) => new Vector2(radius, height));
const LID_PROFILE = [
  [0, .092], [.84, .092], [.88, .078], [1.04, .078], [1.075, .047],
  [1.075, -.025], [1.059, -.032], [1.046, .039], [0, .041],
].reverse().map(([radius, height]) => new Vector2(radius, height));

function PaperBowl({
  folded, exploded = false, labelLanguage, dishName, miniature, foodImage, selectionKey, onToggle, onReady, onSettled, onUnavailable,
  resources, manageContext = true,
}: PreviewProps & {
  resources: ReturnType<typeof useCartonResources>;
  manageContext?: boolean;
}) {
  const lid = useRef<Group>(null);
  const current = useRef(0);
  const food = useRef<Group>(null);
  const apart = useRef(0);
  const previousTarget = useRef(folded);
  const ready = useRef(false);
  const canvas = useThree(state => state.gl.domElement);
  const invalidate = useThree(state => state.invalidate);

  useEffect(() => {
    if (!manageContext) return;
    canvas.addEventListener('webglcontextlost', onUnavailable);
    return () => canvas.removeEventListener('webglcontextlost', onUnavailable);
  }, [canvas, manageContext, onUnavailable]);
  useEffect(() => { invalidate(); }, [folded, exploded, invalidate]);

  useFrame((_, delta) => {
    if (!lid.current) return;
    if (!ready.current) {
      ready.current = true;
      onReady();
    }
    const closing = folded && !exploded && apart.current === 0;
    const target = closing ? 1 : 0;
    const previous = current.current;
    const elapsed = previousTarget.current === closing ? delta : 0;
    previousTarget.current = closing;
    const distance = Math.min(Math.abs(target - previous), elapsed / .9);
    current.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? target : previous + Math.sign(target - previous) * distance;

    // Lift the lid clear of the bowl, slide it over the rim, then lower it.
    const lift = MathUtils.smootherstep(current.current, 0, .22);
    const align = MathUtils.smootherstep(current.current, .22, .82);
    const seated = MathUtils.smootherstep(current.current, .82, 1);
    const travel = 1 - align;
    const height = MathUtils.lerp(OPEN_LID_HEIGHT + .74 * lift, BOWL_HEIGHT + .31 * (1 - seated), align);
    lid.current.position.set(.1 * travel, height, OPEN_LID_DEPTH * travel);
    lid.current.rotation.x = OPEN_LID_ANGLE * travel;
    if (current.current !== target) invalidate();
    else if (previous !== target) onSettled?.(closing);
  });

  return <group onClick={onToggle ? event => {
    if (event.delta <= 5) onToggle();
  } : undefined}>
    <mesh material={resources.materials[0]} castShadow receiveShadow>
      <latheGeometry args={[BOWL_PROFILE, 48]} />
    </mesh>
    <group ref={food}><FoodInBox bowl url={foodImage} selectionKey={selectionKey} /></group>
    {!miniature && <ExplodedDish image={foodImage} exploded={exploded} foodRef={food} apartRef={apart}
      fillHeight={BOWL_FOOD_HEIGHT} fillWidth={2 * FOOD_CROP * 0.966} isOpen={() => current.current < 0.05}
      language={labelLanguage} name={dishName} />}
    <group ref={lid} position={[.1, OPEN_LID_HEIGHT, OPEN_LID_DEPTH]} rotation={[OPEN_LID_ANGLE, 0, 0]}>
      <mesh castShadow receiveShadow>
        <latheGeometry args={[LID_PROFILE, 48]} />
        <meshStandardMaterial color="#f3e5cc" bumpMap={resources.materials[0].bumpMap} bumpScale={.0018} roughness={.88} />
      </mesh>
      <mesh position-y={.094} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[.65, .2]} />
        <meshStandardMaterial map={resources.sticker} alphaTest={.15} roughness={.91} />
      </mesh>
    </group>
  </group>;
}

const NOOP = () => {};

/** The inline scene is small: the box steps back and down while its dish is apart. */
function InlineRoom({ exploded, children }: { exploded: boolean; children: ReactNode }) {
  const room = useRef<Group>(null);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => { invalidate(); }, [exploded, invalidate]);
  useFrame((_, delta) => {
    if (!room.current) return;
    const goal = exploded ? 0.7 : 1;
    const scale = room.current.scale.x;
    if (scale === goal) return;
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(scale - goal) < 0.004;
    const next = instant ? goal : MathUtils.damp(scale, goal, 6, Math.min(delta, 0.05));
    room.current.scale.setScalar(next);
    room.current.position.y = -(1 - next) * 3;
    invalidate();
  });
  return <group ref={room}>{children}</group>;
}

function FrameTap({ onFrame }: { onFrame: (canvas: HTMLCanvasElement) => void }) {
  const canvas = useThree(state => state.gl.domElement);
  const drawn = useRef(false);
  useFrame(() => { drawn.current = true; });
  useEffect(() => addAfterEffect(() => {
    if (!drawn.current) return;
    drawn.current = false;
    onFrame(canvas);
  }), [canvas, onFrame]);
  return null;
}

function PreviewObjects(props: PreviewProps) {
  const resources = useCartonResources();
  if (!props.tableItems) {
    const Container = props.bowl ? PaperBowl : Carton;
    return <InlineRoom exploded={Boolean(props.exploded)}><Container {...props} resources={resources} /></InlineRoom>;
  }
  // Only the dish in focus comes apart; the others wait in their containers.
  const withImage = props.tableItems.filter(item => !item.drink && item.image);
  const explodedId = props.exploded ? (withImage.find(item => item.id === props.focusedId) ?? withImage[0])?.id : undefined;
  const firstFood = props.tableItems.find(item => !item.drink)?.id ?? 'empty-carton';
  return <CateringTableScene items={props.tableItems} focusedId={props.focusedId} exploded={explodedId !== undefined}
    onReady={props.onReady} onUnavailable={props.onUnavailable}
    renderFood={item => {
      const Container = item.bowl ? PaperBowl : Carton;
      return <Container {...props} resources={resources} manageContext={false}
        exploded={item.id === explodedId}
        foodImage={item.image} dishName={item.name} selectionKey={item.id} onReady={NOOP}
        onSettled={item.id === firstFood ? props.onSettled : undefined}
        onUnavailable={NOOP} />;
    }} />;
}

const TABLE_CAMERA: ComponentProps<typeof Canvas>['camera'] = { position: [4.5, 6, 8], fov: 40, near: .1, far: 150 };

const CAMERA: ComponentProps<typeof Canvas>['camera'] = { position: [3.45, 3.25, 4.95], fov: 36, zoom: 0.95, near: 0.1, far: 25 };

export default function KraftLunchBox3D(props: PreviewProps) {
  return (
    <Canvas
      style={{ position: 'absolute', inset: 0 }}
      camera={props.tableItems ? TABLE_CAMERA : CAMERA}
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      shadows={props.miniature ? false : "percentage"}
    >
      <hemisphereLight args={['#fff1dd', '#aa7957', 1.25]} />
      <directionalLight
        position={[-2.8, 5, 3]}
        color="#ffedd9"
        intensity={2.05}
        castShadow
        shadow-mapSize={[512, 512]}
        shadow-bias={-0.00035}
      />
      {!props.miniature && <Environment resolution={64} frames={1}>
        <Lightformer intensity={2} color="#fff8ed" position={[0, 3.5, 1]} rotation={[Math.PI / 2, 0, 0]} scale={[5, 3, 1]} />
        <Lightformer intensity={0.8} color="#f1f5ff" position={[3, 1.8, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[3, 2, 1]} />
      </Environment>}
      <PreviewObjects {...props} />
      {props.onFrame && <FrameTap onFrame={props.onFrame} />}
      {!props.miniature && !props.tableItems && <ContactShadows position={[0, -0.012, 0]} scale={5.5} opacity={0.55} blur={2.6} far={1.6} resolution={96} smooth={false} />}
      {!props.miniature && !props.tableItems && <OrbitControls
        target={[-0.14, 0.5, -0.12]}
        enableDamping
        enablePan={false}
        minDistance={4.2}
        maxDistance={8}
        minPolarAngle={0.25}
        maxPolarAngle={Math.PI / 2 - 0.05}
      />}
    </Canvas>
  );
}
