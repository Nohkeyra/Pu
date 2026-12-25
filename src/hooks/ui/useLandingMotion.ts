import { useEffect, useState, type PointerEvent, type RefObject } from 'react';

const REVEAL_TARGETS = 'main > section:not(.landing-hero) > .content-container > *';
const canMove = () => window.matchMedia('(prefers-reduced-motion: no-preference)').matches;

/** Each part of the landing below the first screen rises in once, the first time it is reached. */
export function useSectionReveal(page: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = page.current;
    // Nothing is hidden unless this code can also show it again.
    if (!root || typeof IntersectionObserver === 'undefined' || !canMove()) return;
    const waiting = [...root.querySelectorAll<HTMLElement>(REVEAL_TARGETS)].filter(
      (part) => part.getBoundingClientRect().top > window.innerHeight
    );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          (target as HTMLElement).dataset.reveal = 'shown';
          observer.unobserve(target);
        }
      },
      // Everything above the screen counts as reached, so a jump past a part (End key, a link to a
      // later section) shows it too.
      { rootMargin: '1000000px 0px -8% 0px' }
    );
    for (const part of waiting) {
      part.dataset.reveal = 'waiting';
      observer.observe(part);
    }
    return () => {
      observer.disconnect();
      for (const part of waiting) delete part.dataset.reveal;
    };
  }, [page]);
}

/** Marks the page once it has left the top, so its header can take less room. */
export function useScrolledMark(page: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const mark = () => {
      const root = page.current;
      // Two limits, so a finger resting on the edge does not make the header flicker.
      root?.toggleAttribute('data-scrolled', window.scrollY > (root.hasAttribute('data-scrolled') ? 8 : 40));
    };
    mark();
    window.addEventListener('scroll', mark, { passive: true });
    return () => window.removeEventListener('scroll', mark);
  }, [page]);
}

/** The section crossing the upper part of the screen, or null above the first one. */
export function useCurrentSection(ids: readonly string[]) {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const crossing = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (isIntersecting) crossing.add(target.id);
          else crossing.delete(target.id);
        }
        // Two sections meet on the line for a moment: the later one is the one being read.
        setCurrent(ids.filter((id) => crossing.has(id)).pop() ?? null);
      },
      // A thin line one third down the screen, under the header and the section links.
      { rootMargin: '-33% 0px -66% 0px' }
    );
    for (const id of ids) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [ids]);
  return current;
}

const MOST_DEGREES = 5;

/** Tilts a card towards a mouse. Touch never tilts: a finger covers the card it would move. */
export const cardTilt = {
  onPointerMove(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || !canMove()) return;
    const card = event.currentTarget;
    const box = card.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    // The large featured card moves less, so its edge travels about as far as a small one's.
    const most = MOST_DEGREES * Math.min(1, 380 / box.width);
    card.style.setProperty('--tilt-x', `${((0.5 - y) * 2 * most).toFixed(2)}deg`);
    card.style.setProperty('--tilt-y', `${((x - 0.5) * 2 * most).toFixed(2)}deg`);
    card.style.setProperty('--glare-x', `${(x * 100).toFixed(1)}%`);
    card.style.setProperty('--glare-y', `${(y * 100).toFixed(1)}%`);
    card.dataset.tilting = '';
  },
  onPointerLeave(event: PointerEvent<HTMLElement>) {
    const card = event.currentTarget;
    card.style.removeProperty('--tilt-x');
    card.style.removeProperty('--tilt-y');
    delete card.dataset.tilting;
  },
};
