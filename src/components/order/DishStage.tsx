import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { getAssetUrl } from '@/lib/utils';
import { drawLeaders, fitName, placeLabels } from './dishLabels';
import { dishRiseLayout, PART_NAMES } from './dishRiseLayout';
import { dishBurst } from './dishBurst';
import { burstScene, riseScene, wholeScene } from './dishScene';

interface DishStageProps {
  image: string;
  /** The dish is taken apart. */
  exploded: boolean;
  /** Set where there is room to name the pieces. */
  language?: 'bm' | 'en';
  onReady?: () => void;
}

/** The dish itself, drawn as large as its place allows; its parts rise out of it on request. */
export function DishStage({ image, exploded, language, onReady }: DishStageProps) {
  // A new scene for a new picture: each one keeps its own movement.
  const scene = useMemo(() => {
    const bursting = dishBurst(image);
    if (bursting) return burstScene(bursting);
    const rising = dishRiseLayout(image);
    return rising ? riseScene(rising) : wholeScene(image);
  }, [image]);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const names = useRef<Array<HTMLSpanElement | null>>([]);
  const wanted = useRef(exploded);
  const wake = useRef(() => {});
  const ready = useRef(onReady);
  const [failed, setFailed] = useState<string>();

  const labels = language ? scene.labels : [];

  useEffect(() => { ready.current = onReady; }, [onReady]);

  useEffect(() => {
    const surface = canvas.current;
    const box = host.current;
    const context = surface?.getContext('2d');
    if (!surface || !box || !context) return;
    const pictures = new Map<string, HTMLImageElement>();
    let frame = 0;
    let last = 0;
    let loaded = false;
    const draw = (moving: boolean) => {
      const { clientWidth: width, clientHeight: height } = surface;
      if (!loaded || !width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      if (surface.width !== Math.round(width * ratio) || surface.height !== Math.round(height * ratio)) {
        surface.width = Math.round(width * ratio);
        surface.height = Math.round(height * ratio);
      }
      const anchors = scene.paint(context, pictures, width, height, ratio, getComputedStyle(box).color);
      const elements = names.current.slice(0, anchors.length);
      // A stage without names (the small one above the form) has none to place.
      if (anchors.length && elements.length === anchors.length && elements.every(Boolean)) {
        // The names share the sides; a long one wraps rather than reach the dish. An upright picture leaves them less room.
        const room = scene.ground ? 0.145 : 0.25;
        const sizes = elements.map(element => fitName(element!, Math.round(width * room)));
        const places = placeLabels(anchors, sizes, width, height);
        places.forEach(({ left, top, side }, index) => {
          const element = elements[index]!;
          element.style.opacity = String(anchors[index].opacity);
          element.style.textAlign = side < 0 ? 'left' : 'right';
          element.style.transform = `translate(${left}px, ${top}px)`;
        });
        drawLeaders(context, places, getComputedStyle(elements[0]!).color, anchors.map(({ opacity }) => opacity), ratio);
      }
      box.dataset.dish = moving ? 'moving' : scene.isWhole() ? 'packed' : 'apart';
    };
    const tick = (now: number) => {
      frame = 0;
      // The first frame after a tap must not count the time the dish stood still.
      const seconds = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
      const moving = scene.advance(seconds, wanted.current, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      last = moving ? now : 0;
      draw(moving);
      if (moving) frame = requestAnimationFrame(tick);
    };
    wake.current = () => { if (loaded && !frame) frame = requestAnimationFrame(tick); };
    // Draw only once every picture is here, so no layer is ever missing from a frame.
    let waiting = scene.images.length;
    for (const src of scene.images) {
      const picture = new Image();
      picture.decoding = 'async';
      picture.onload = () => {
        if (--waiting) return;
        loaded = true;
        draw(false);
        wake.current();
        ready.current?.();
      };
      picture.onerror = () => setFailed(image);
      pictures.set(src, picture);
      picture.src = getAssetUrl(src);
    }
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw(frame !== 0)) : undefined;
    resize?.observe(surface);
    return () => {
      pictures.forEach(picture => { picture.onload = picture.onerror = null; });
      resize?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      wake.current = () => {};
    };
  }, [scene, image]);

  useEffect(() => {
    wanted.current = exploded;
    wake.current();
  }, [exploded]);

  if (failed === image) {
    return <div className="lc-dish-canvas" data-dish="missing"><UtensilsCrossed className="lc-dish-missing" aria-hidden="true" /></div>;
  }
  return (
    <div ref={host} className="lc-dish-canvas" data-dish="packed" aria-hidden="true"
      {...(scene.ground && { 'data-ground': 'dark', style: { '--dish-ground': scene.ground } as CSSProperties })}>
      <canvas ref={canvas} />
      {labels.map((name, index) => (
        <span key={`${image}:${index}`} ref={element => { names.current[index] = element; }} className="lc-dish-part-label">
          {PART_NAMES[name][language!]}
        </span>
      ))}
    </div>
  );
}
