import { useEffect, useRef, useState } from 'react';
import { translate } from '@/context/LanguageContext';
import { DishStage } from './DishStage';

/** Long enough to see the plate whole before it opens. */
const ARRIVAL_MS = 450;

interface DishPreviewProps {
  bm: boolean;
  image: string;
  name?: string;
  exploded: boolean;
  onChange: (exploded: boolean) => void;
  onToggle: () => void;
}

/**
 * One dish, large, on a plain surface. It opens by itself once it has arrived, as PakHub's does;
 * a tap puts it together or takes it apart.
 */
export function DishPreview({ bm, image, name, exploded, onChange, onToggle }: DishPreviewProps) {
  const [loaded, setLoaded] = useState<string>();
  const touched = useRef<string | undefined>(undefined);
  const change = useRef(onChange);
  const language = bm ? 'bm' : 'en';
  const action = translate(exploded ? 'order_preview_together' : 'order_preview_apart', language);

  useEffect(() => { change.current = onChange; }, [onChange]);

  useEffect(() => {
    if (loaded !== image || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => { if (touched.current !== image) change.current(true); }, ARRIVAL_MS);
    return () => window.clearTimeout(timer);
  }, [loaded, image]);

  const toggle = () => {
    touched.current = image;
    onToggle();
  };

  return (
    <section className="lc-dish-preview" aria-label={bm ? 'Pratonton hidangan' : 'Dish preview'}>
      <div className="lc-dish-stage" data-exploded={exploded} role="button" tabIndex={0} aria-label={action}
        onClick={toggle}
        onKeyDown={event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          if (!event.repeat) toggle();
        }}>
        <DishStage image={image} name={name} exploded={exploded} language={language} onReady={() => setLoaded(image)} />
      </div>
      <p className="lc-dish-hint" aria-hidden="true">{action}</p>
    </section>
  );
}
