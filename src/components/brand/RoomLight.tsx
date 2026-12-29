import { useEffect, useState, type RefObject } from 'react';
import { ROOM_LIGHT_LAYERS, roomLightGradient } from '@/lib/roomLight';

/**
 * Draws the light where the sign stands. It sits outside the sign's own box so
 * it can reach the whole wall, so it follows the sign when the layout moves it.
 * The screen's stylesheet decides when it shows (night, after ignition).
 */
export default function RoomLight({ sign, className }: { sign: RefObject<HTMLElement | null>; className: string }) {
  const [place, setPlace] = useState({ x: 0, y: 0, width: 0 });

  // Not a layout effect: the sign comes later in the tree, so its ref is not set yet then.
  useEffect(() => {
    const element = sign.current;
    if (!element) return;
    const measure = () => {
      const box = element.getBoundingClientRect();
      // The plate's centre sits a little below the middle of its square.
      const next = { x: box.left + box.width / 2, y: box.top + box.height * .55, width: box.width };
      setPlace(old => (old.x === next.x && old.y === next.y && old.width === next.width ? old : next));
    };
    measure();
    // Capture: the welcome screen scrolls inside its own container.
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    // A change in the words below (fonts, language) moves the centred sign too.
    for (const node of [element, ...Array.from(element.parentElement?.children ?? [])]) observer?.observe(node);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [sign]);

  if (place.width <= 0) return null;
  return (
    <>
      {ROOM_LIGHT_LAYERS.map(layer => (
        <div
          key={layer.name}
          className={`${className} ${className}--${layer.name}`}
          style={{ background: roomLightGradient(layer, place.x, place.y, place.width) }}
          aria-hidden="true"
        />
      ))}
    </>
  );
}
