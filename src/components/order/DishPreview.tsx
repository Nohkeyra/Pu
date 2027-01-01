import { useEffect, useRef, useState } from 'react';
import { readUploadedPicture } from '@/lib/uploadedPicture';
import { translate } from '@/context/LanguageContext';
import { dishRiseLayout, PART_NAMES } from './dishRiseLayout';
import { DishStage } from './DishStage';
import { dishIngredients, getVerticalExplodedImage } from './verticalExplodedImage';

/** Long enough to see the plate whole before it opens. */
const ARRIVAL_MS = 700;

interface DishPreviewProps {
  bm: boolean;
  image: string;
  exploded: boolean;
  onChange: (exploded: boolean) => void;
  onToggle: () => void;
}

/**
 * One dish, large, on a plain surface. It opens by itself once it has arrived, as PakHub's does;
 * a tap puts it together or takes it apart.
 */
export function DishPreview({ bm, image, exploded, onChange, onToggle }: DishPreviewProps) {
  const [loaded, setLoaded] = useState<string>();
  const touched = useRef<string | undefined>(undefined);
  const change = useRef(onChange);
  const language = bm ? 'bm' : 'en';
  // An uploaded photo has no parts to take out, so it offers no tap.
  const tall = Boolean(getVerticalExplodedImage(image));
  const hasParts = tall || Boolean(dishRiseLayout(image));
  const contains = dishIngredients(image);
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
      <div className="lc-dish-stage" data-exploded={hasParts && exploded} data-tall={tall}
        {...(hasParts && { role: 'button', tabIndex: 0, 'aria-label': action, onClick: toggle })}
        onKeyDown={!hasParts ? undefined : event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          if (!event.repeat) toggle();
        }}>
        <DishStage image={image} exploded={exploded} language={language} onReady={() => setLoaded(image)} />
      </div>
      {hasParts && <p className="lc-dish-hint" aria-hidden="true">{action}</p>}
      {/* A guest with an allergy must find it here: the picture carries no names. */}
      {contains.length > 0 && <p className="lc-dish-hint">{translate(readUploadedPicture(image) ? 'order_preview_allergens' : 'order_preview_contains', language)}: {contains.map(part => PART_NAMES[part][language]).join(', ')}</p>}
    </section>
  );
}
