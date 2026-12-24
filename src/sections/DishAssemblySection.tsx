import { useEffect, useRef } from 'react';
import { useLanguage } from '@/context/LanguageContext';

/*
 * Nasi Lemak that comes apart and drops into a Wawasan box while the page scrolls (owner request
 * 2026-12-25, on trial). Every piece is cut from the app's own Nasi Lemak Biasa image. Positions
 * use a 400 x 600 frame that is scaled to the stage.
 */
type Pose = readonly [x: number, y: number, scale: number, turn: number];
interface Piece {
  file: string;
  size: readonly [width: number, height: number];
  plated: readonly [x: number, y: number];
  apart: Pose;
  boxed: Pose;
}

const FRAME = { width: 400, height: 600 };
/** Free space above and below the frame, so the top label clears the section links. */
const AIR = 12;
const BOX = { width: 400, height: 360, x: 200, y: 352 };

// Back to front.
const PIECES: readonly Piece[] = [
  { file: 'plate', size: [383, 318], plated: [200, 312], apart: [200, 960, 1, 0], boxed: [200, 960, 1, 0] },
  { file: 'leaf', size: [342, 283], plated: [201, 312], apart: [200, 480, 0.7, -7], boxed: [200, 354, 0.5, 0] },
  { file: 'cucumber', size: [78, 78], plated: [159, 214], apart: [338, 104, 0.8, 40], boxed: [152, 330, 0.56, 70] },
  { file: 'cucumber', size: [78, 78], plated: [127, 230], apart: [262, 128, 0.7, -30], boxed: [134, 344, 0.56, 35] },
  { file: 'cucumber', size: [78, 78], plated: [98, 248], apart: [285, 58, 1.08, 8], boxed: [116, 362, 0.56, 0] },
  { file: 'egg', size: [85, 92], plated: [74, 314], apart: [62, 144, 0.78, 28], boxed: [246, 338, 0.54, 20] },
  { file: 'rice', size: [167, 148], plated: [186, 298], apart: [204, 234, 1.08, 0], boxed: [188, 356, 0.66, 0] },
  { file: 'egg', size: [85, 92], plated: [105, 362], apart: [122, 78, 1.08, -8], boxed: [232, 364, 0.56, 8] },
  { file: 'sambal', size: [119, 108], plated: [290, 238], apart: [312, 358, 1.05, 5], boxed: [284, 358, 0.54, 0] },
  { file: 'anchovies', size: [121, 122], plated: [302, 351], apart: [214, 448, 0.86, -6], boxed: [262, 390, 0.5, 10] },
  { file: 'peanuts', size: [162, 93], plated: [206, 401], apart: [96, 374, 0.84, 4], boxed: [168, 392, 0.54, 0] },
  { file: 'peanut-1', size: [32, 30], plated: [159, 422], apart: [36, 248, 0.95, 50], boxed: [134, 394, 0.45, 0] },
  { file: 'peanut-2', size: [37, 24], plated: [232, 432], apart: [196, 348, 0.95, -40], boxed: [214, 396, 0.45, 0] },
  { file: 'peanut-3', size: [35, 23], plated: [193, 437], apart: [44, 450, 0.95, 24], boxed: [150, 400, 0.45, 0] },
];

// Text side, text baseline and the point the line leads to.
const LABELS = [
  { key: 'dish_part_egg', side: 'start', y: 32, to: [104, 54] },
  { key: 'dish_part_cucumber', side: 'end', y: 22, to: [310, 42] },
  { key: 'dish_part_rice', side: 'end', y: 200, to: [276, 218] },
  { key: 'dish_part_peanuts', side: 'start', y: 310, to: [84, 348] },
  { key: 'dish_part_sambal', side: 'end', y: 290, to: [334, 320] },
  { key: 'dish_part_anchovies', side: 'start', y: 514, to: [182, 460] },
  { key: 'dish_part_leaf', side: 'end', y: 574, to: [272, 532] },
] as const;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
/** 0 before `start`, 1 after `end`, with a soft start and stop. */
const phase = (value: number, start: number, end: number) => {
  const t = clamp((value - start) / (end - start));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const src = (file: string) => `/assets/dishes/nasi-lemak-parts/${file}.webp`;

/** Draws the scene for a scroll position from 0 (on the plate) to 1 (in the box). */
function createScene(stage: HTMLElement) {
  const frame = stage.querySelector<HTMLElement>('.dish-assembly-frame')!;
  const pieces = [...frame.querySelectorAll<HTMLElement>('.dish-assembly-piece')];
  const boxes = [...frame.querySelectorAll<HTMLElement>('.dish-assembly-box')];
  const labels = [...frame.querySelectorAll<HTMLElement>('.dish-assembly-label')];
  const leaders = [...frame.querySelectorAll<SVGGElement>('.dish-assembly-lines g')];
  let spread = 1;
  let widths: number[] = [];

  return {
    measure() {
      const { clientWidth: width, clientHeight: height } = stage;
      const scale = Math.min(width / FRAME.width, height / (FRAME.height + AIR * 2));
      // A wide stage has room at the sides, so the pieces and labels stand further apart.
      spread = Math.min(1.5, Math.max(1, width / scale / FRAME.width));
      frame.style.transform = `translate(${(width - FRAME.width * scale) / 2}px, ${(height - FRAME.height * scale) / 2}px) scale(${scale})`;
      // Label text keeps a readable size on a short screen.
      frame.style.setProperty('--dish-label-size', `${Math.max(14, 13 / scale)}px`);
      widths = labels.map((label) => label.offsetWidth);
    },
    draw(progress: number) {
      PIECES.forEach((piece, index) => {
        const delay = (index % 5) * 0.018;
        const apart = phase(progress, 0.08 + delay, 0.36 + delay);
        const boxed = phase(progress, 0.6 + delay * 0.8, 0.84 + delay * 0.8);
        const lift = index ? 26 : 0;
        let x = mix(piece.plated[0], 200 + (piece.apart[0] - 200) * mix(1, spread, 0.5), apart);
        let y = mix(piece.plated[1], piece.apart[1], apart) - Math.sin(apart * Math.PI) * lift;
        let scale = mix(1, piece.apart[2], apart);
        let turn = mix(0, piece.apart[3], apart);
        x = mix(x, piece.boxed[0], boxed);
        y = mix(y, piece.boxed[1], boxed) - Math.sin(boxed * Math.PI) * lift * 1.6;
        scale = mix(scale, piece.boxed[2], boxed);
        turn = mix(turn, piece.boxed[3], boxed);
        const [width, height] = piece.size;
        pieces[index].style.transform = `translate3d(${x - width / 2}px, ${y - height / 2}px, 0) rotate(${turn}deg) scale(${scale})`;
      });
      pieces[0].style.visibility = progress > 0.42 ? 'hidden' : 'visible';

      const boxY = mix(860, BOX.y, phase(progress, 0.6, 0.86));
      for (const box of boxes) {
        box.style.transform = `translate3d(${BOX.x - BOX.width / 2}px, ${boxY - BOX.height / 2}px, 0)`;
        box.style.visibility = progress < 0.55 ? 'hidden' : 'visible';
      }

      const shown = phase(progress, 0.32, 0.44) * (1 - phase(progress, 0.55, 0.62));
      LABELS.forEach(({ side, y, to }, index) => {
        const amount = clamp(shown * 2.2 - index * 0.17);
        const edge = side === 'start' ? 200 - 188 * spread : 200 + 188 * spread;
        const near = side === 'start' ? edge + widths[index] : edge - widths[index];
        const targetX = 200 + (to[0] - 200) * mix(1, spread, 0.5);
        labels[index].style.opacity = String(amount);
        labels[index].style.transform = `translate(${side === 'start' ? edge : near}px, ${y - 22}px)`;
        leaders[index].style.opacity = String(amount);
        const [line, dot] = leaders[index].children;
        const endX = String(mix(near, targetX, amount));
        const endY = String(mix(y, to[1], amount));
        line.setAttribute('x1', String(near));
        line.setAttribute('y1', String(y));
        line.setAttribute('x2', endX);
        line.setAttribute('y2', endY);
        dot.setAttribute('cx', endX);
        dot.setAttribute('cy', endY);
      });
    },
  };
}

export default function DishAssemblySection() {
  const { t, language } = useLanguage();
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const trackNode = track.current;
    const stageNode = stage.current;
    if (!trackNode || !stageNode) return;
    const scene = createScene(stageNode);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let target = 0;
    let current = 0;
    let request = 0;
    let last = 0;

    const read = () => {
      if (still.matches) return 0.5;
      const box = trackNode.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(stageNode).top) || 0;
      return clamp((top - box.top) / Math.max(1, box.height - stageNode.offsetHeight));
    };
    // Frames run only until the drawing has caught up with the scroll position.
    const step = (now: number) => {
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      current += (target - current) * (1 - Math.exp(-seconds * 10));
      if (Math.abs(target - current) < 0.0005) current = target;
      scene.draw(current);
      request = current === target ? 0 : requestAnimationFrame(step);
    };
    const onScroll = () => {
      target = read();
      if (request || target === current) return;
      last = performance.now();
      request = requestAnimationFrame(step);
    };
    const settle = () => {
      scene.measure();
      current = target = read();
      scene.draw(current);
    };
    settle();
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(settle);
    resize?.observe(stageNode);
    window.addEventListener('scroll', onScroll, { passive: true });
    still.addEventListener('change', settle);
    return () => {
      cancelAnimationFrame(request);
      resize?.disconnect();
      window.removeEventListener('scroll', onScroll);
      still.removeEventListener('change', settle);
    };
    // Label widths change with the language.
  }, [language]);

  return (
    <section className="dish-assembly" aria-labelledby="dish-assembly-title">
      <div className="content-container dish-assembly-heading">
        <h2 id="dish-assembly-title" className="landing-section-title">{t('dish_assembly_title')}</h2>
        <p className="landing-section-lede">{t('dish_assembly_lede')}</p>
      </div>
      <div ref={track} className="dish-assembly-track">
        <div ref={stage} className="dish-assembly-stage" role="img" aria-label={t('dish_assembly_alt')}>
          <div className="dish-assembly-frame" aria-hidden="true">
            <img className="dish-assembly-box" src={src('box')} alt="" width={BOX.width} height={BOX.height} loading="lazy" decoding="async" />
            {PIECES.map(({ file, size }, index) => (
              <img key={index} className="dish-assembly-piece" src={src(file)} alt="" width={size[0]} height={size[1]} loading="lazy" decoding="async" />
            ))}
            <img className="dish-assembly-box" src={src('box-front')} alt="" width={BOX.width} height={BOX.height} loading="lazy" decoding="async" />
            <svg className="dish-assembly-lines" width="1" height="1">
              {LABELS.map(({ key }) => <g key={key}><line /><circle r="2.6" /></g>)}
            </svg>
            {LABELS.map(({ key }) => <span key={key} className="dish-assembly-label">{t(key)}</span>)}
          </div>
        </div>
      </div>
    </section>
  );
}
