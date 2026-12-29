import { useEffect, useMemo, useRef, useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { translate } from '@/context/LanguageContext';
import { getAssetUrl } from '@/lib/utils';
import { dishRiseLayout } from './dishRiseLayout';
import { explodedDishLayout } from './explodedDishLayout';
import { burstScene, riseScene } from './dishScene';

interface DishStageProps {
  image: string;
  /** The dish is taken apart. */
  exploded: boolean;
  /** Set where there is room to name the pieces. */
  language?: 'bm' | 'en';
  name?: string;
  onReady?: () => void;
}

/** The dish itself, drawn as large as its place allows; its parts come out of it on request. */
export function DishStage({ image, exploded, language, name, onReady }: DishStageProps) {
  const rising = useMemo(() => dishRiseLayout(image), [image]);
  const bursting = useMemo(() => (rising ? undefined : explodedDishLayout(image)), [image, rising]);
  // A new scene for a new picture: each one keeps its own movement.
  const scene = useMemo(() => (rising ? riseScene(rising) : burstScene(bursting!)), [rising, bursting]);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const names = useRef<Array<HTMLSpanElement | null>>([]);
  const wanted = useRef(exploded);
  const wake = useRef(() => {});
  const ready = useRef(onReady);
  const [failed, setFailed] = useState<string>();

  const labels = useMemo(() => (language ? (bursting?.parts ?? []).map(part => (
    part.label ? translate(part.label, language) : bursting?.whole ? name : undefined)) : []), [bursting, language, name]);

  useEffect(() => { ready.current = onReady; }, [onReady]);

  useEffect(() => {
    const surface = canvas.current;
    const box = host.current;
    const context = surface?.getContext('2d');
    if (!surface || !box || !context) return;
    const picture = new Image();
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
      scene.paint(context, picture, width, height, ratio, getComputedStyle(box).color).forEach((label, index) => {
        const element = names.current[index];
        if (!element) return;
        element.style.opacity = String(label.opacity);
        element.style.transform = `translate(${label.x}px, ${label.y}px) translate(-50%, -50%)`;
      });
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
    picture.decoding = 'async';
    picture.onload = () => {
      loaded = true;
      draw(false);
      wake.current();
      ready.current?.();
    };
    picture.onerror = () => setFailed(image);
    picture.src = getAssetUrl(scene.image);
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw(frame !== 0)) : undefined;
    resize?.observe(surface);
    return () => {
      picture.onload = picture.onerror = null;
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
    <div ref={host} className="lc-dish-canvas" data-dish="packed" aria-hidden="true">
      <canvas ref={canvas} />
      {labels.map((label, index) => (label
        ? <span key={`${image}:${index}`} ref={element => { names.current[index] = element; }} className="lc-dish-part-label">{label}</span>
        : null))}
    </div>
  );
}
