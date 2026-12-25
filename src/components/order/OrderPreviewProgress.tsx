import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { ChevronUp, Coffee, MoreHorizontal, UtensilsCrossed } from 'lucide-react';
import type { MenuItem } from '@/constants/menu';
import { getMenuCutoutImage } from '@/constants/menuImages';
import { repairDishImage } from '@/lib/imageRepair';
import { getAssetUrl } from '@/lib/utils';
import { KraftLunchboxArtwork } from '@/components/brand/KraftLunchboxArtwork';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { usesPaperBowl } from './cateringTableLayout';
import { KraftBoxViewport, KraftFoldPreview } from './KraftFoldPreview';
import { triggerLightImpact } from '@/lib/haptics';
import { translate } from '@/context/LanguageContext';
import { LivingPaperOrderScene } from './LivingPaperOrderScene';

interface OrderPreviewProgressProps {
  step: number;
  stepName?: string;
  language: 'bm' | 'en';
  dishes: MenuItem[];
  customMenu: string;
  guests: number;
  preparationType: 'meal_box' | 'buffet';
  isDemo: boolean;
  isKeyboardVisible: boolean;
  children: ReactNode;
}

interface PreviewDish {
  id: string;
  name: string;
  image?: string;
  drink?: boolean;
  bowl?: boolean;
}

function PreviewDishImage({ dish, bm, showMissing = false }: {
  dish: PreviewDish;
  bm: boolean;
  showMissing?: boolean;
}) {
  const [failedImage, setFailedImage] = useState<string>();
  if (dish.image && dish.image !== failedImage) {
    return (
      <img src={getAssetUrl(dish.image)} alt="" decoding="async" referrerPolicy="no-referrer"
        onError={() => setFailedImage(dish.image)} />
    );
  }

  const Icon = dish.drink ? Coffee : UtensilsCrossed;
  return (
    <span className="lc-preview-dish-placeholder">
      <Icon aria-hidden="true" />
      {showMissing && <small className="sr-only">{bm ? 'Gambar belum tersedia' : 'Image unavailable'}</small>}
    </span>
  );
}

/** The large scene, sticky progress and sheet all read the same order/preview state. */
export function OrderPreviewProgress({ children, isKeyboardVisible, ...props }: OrderPreviewProgressProps) {
  const { step, stepName, language, dishes, customMenu, preparationType, guests, isDemo } = props;
  const bm = language === 'bm';
  // The APK uses a stable compact progress bar rather than a tall preview
  // followed by a scroll-triggered resize. This avoids visual jumping and
  // exposing a sliver of the large scene beneath the fixed native header.
  // The full Living Paper preview remains available from the progress button.
  const nativeCompact = Capacitor.isNativePlatform();
  const anchor = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLElement>(null);
  const fullHeight = useRef(0);
  const contentId = useId();
  const [docked, setDocked] = useState(false);
  // The scene is hidden on phone form steps and never exists in the APK; the bar then draws its own box.
  const [sceneShown, setSceneShown] = useState(!nativeCompact);
  const miniPicture = useRef<HTMLCanvasElement>(null);
  /** Copies the scene's box into the bar, so docking needs no second 3D canvas and never shows a gap. */
  const copyBox = useCallback((source: HTMLCanvasElement) => {
    const picture = miniPicture.current;
    const context = picture?.getContext('2d');
    if (!picture || !context || !source.width || !source.height) return;
    const { width, height } = picture;
    const scale = Math.max(width / source.width, height / source.height);
    context.clearRect(0, 0, width, height);
    context.drawImage(source, (width - source.width * scale) / 2, (height - source.height * scale) / 2,
      source.width * scale, source.height * scale);
  }, []);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sheetDishChoice, setSheetDishChoice] = useState<{ id: string; play: number }>();
  const [openedStep, setOpenedStep] = useState<number>();
  const [exploded, setExploded] = useState(false);
  const selectedDishes = new Map<string, PreviewDish>();
  for (const item of Array.isArray(dishes) ? dishes : []) {
    if (!item) continue;
    const name = bm ? item.nameBm || item.nameEn : item.nameEn || item.nameBm;
    if (!name) continue;
    const id = item.id || name;
    const image = repairDishImage(item, { useProxyForExternal: true, noFallback: true })
      || getMenuCutoutImage(item);
    const drink = String(item.category || '').toLowerCase() === 'drinks';
    selectedDishes.set(id, { id, name, image, drink, bowl: !drink && usesPaperBowl(item) });
  }
  const selections = [...selectedDishes.values()];
  if (typeof customMenu === 'string' && customMenu.trim()) {
    selections.push({ id: 'custom-menu', name: customMenu.trim() });
  }
  const representative = selections.find(dish => dish.image) ?? selections[0];
  const foodDishes = selections.filter(dish => dish.image && !dish.drink);
  const packedDish = foodDishes[0];
  const sheetDish = foodDishes.find(dish => dish.id === sheetDishChoice?.id) ?? packedDish;
  const menuDish = step === 2 ? foodDishes.at(-1) : packedDish;
  const isBox = preparationType === 'meal_box';
  // Same names Step 1 shows for the choice (Set Box / Bufet in BM)
  const servingStyle = isBox ? (bm ? 'Set Box' : 'Pre-Pack') : (bm ? 'Bufet' : 'Buffet');
  const mini = nativeCompact || docked || isKeyboardVisible;
  const folded = step >= 4 && openedStep !== step;
  const carton = {
    step,
    folded,
    exploded,
    foodImage: menuDish?.image && getAssetUrl(menuDish.image),
    bowl: (menuDish ?? selections.find(dish => !dish.drink))?.bowl,
    selectionKey: selections.map(dish => dish.id).join('|'),
  };
  const toggleExploded = () => {
    void triggerLightImpact();
    setExploded(value => !value);
  };
  const showDish = (id: string) => {
    setSheetDishChoice(choice => ({ id, play: (choice?.play ?? 0) + 1 }));
    setOpenedStep(step);
  };
  const sceneProps = { step, language, selectedNames: selections.map(dish => dish.name), guests,
    preparationType, isDemo, previewClosed: isBox && step === 5 && !isDemo };

  useEffect(() => { setOpenedStep(undefined); setExploded(false); }, [step]);
  useEffect(() => { if (isKeyboardVisible) setActionsOpen(false); }, [isKeyboardVisible]);

  useEffect(() => {
    const target = anchor.current;
    if (!target) return;
    const header = target.closest('.customer-page')?.querySelector('.customer-page-header');
    // IntersectionObserver alone can miss a fast jump across the viewport
    // (both endpoints may be non-intersecting), and layout changes can shift
    // the anchor without crossing the observer's threshold.
    let frame: number | undefined;
    const update = () => {
      const rawTop = (header?.getBoundingClientRect().bottom || 0) + 6;
      const top = Number.isFinite(rawTop) ? Math.max(0, rawTop) : 0;
      // Let go later than it takes hold: while a phone browser hides its address bar the header and
      // the scene report positions up to 40px apart, and one shared limit flips the bar back and forth.
      const scene = target.getBoundingClientRect();
      const below = scene.bottom - top;
      setSceneShown(scene.height > 0);
      setDocked(held => below <= 0 || (held && below < 64));
    };
    const schedule = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        update();
      });
    };
    update();
    const intersection = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(schedule)
      : undefined;
    intersection?.observe(target);
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : undefined;
    resize?.observe(target);
    if (header) resize?.observe(header);
    // Coalesce rapid scroll events to one geometry read per animation frame.
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      intersection?.disconnect();
      resize?.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [step]);

  // The docked bar is lower than the full card. Keep the room it gives up, or the whole form
  // jumps under the finger at the moment it docks and a tap lands beside its target.
  useLayoutEffect(() => {
    const nav = progress.current;
    if (!nav) return;
    const height = nav.getBoundingClientRect().height;
    if (!mini) fullHeight.current = height;
    // Where the scene is not shown (APK, phone form steps) the bar is docked from the start.
    const scene = anchor.current?.getBoundingClientRect().height ?? 0;
    const room = docked && scene > 0 ? Math.max(0, fullHeight.current - height) : 0;
    nav.style.marginBottom = room ? `${room}px` : '';
  }, [step, mini, docked, actionsOpen, isKeyboardVisible]);

  useEffect(() => {
    const nav = progress.current;
    const form = nav?.closest<HTMLElement>('.customer-order-form');
    if (!nav || !form) return;
    const measure = () => form.style.setProperty('--order-preview-height', `${nav.getBoundingClientRect().height}px`);
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined;
    observer?.observe(nav);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); form.style.removeProperty('--order-preview-height'); };
  }, [step, mini, actionsOpen, isKeyboardVisible]);


  return (
    <>
      {!nativeCompact && (
        <div ref={anchor} className="customer-order-preview-anchor">
          <LivingPaperOrderScene {...sceneProps} carton={isBox && step <= 4 && (
            <KraftBoxViewport {...carton} active={sceneShown && !previewOpen} onFrame={copyBox} onToggle={menuDish?.image ? toggleExploded : undefined} />
          )} />
        </div>
      )}
      {step <= 4 && (
        <Dialog open={previewOpen} onOpenChange={open => {
          setPreviewOpen(open);
          setExploded(false);
          if (!open) setSheetDishChoice(undefined);
        }}>
          <nav ref={progress} id="wawasan-order-wizard" className="customer-order-progress batik-header" aria-label={bm ? 'Kemajuan tempahan' : 'Order progress'} data-preview-docked={mini} data-actions-open={actionsOpen} data-keyboard-visible={isKeyboardVisible}>
            <span className="jawi-calligraphy" aria-hidden="true" />
            <div className="lc-preview-mini-row">
              <div className="lc-preview-mini-art" aria-hidden="true">
                {isBox ? sceneShown ? (
                  <div className="lc-kraft-viewport"><canvas ref={miniPicture} className="lc-preview-mini-picture" width={162} height={144} /></div>
                ) : (
                  <KraftBoxViewport {...carton} active={mini && !previewOpen && !isKeyboardVisible} miniature />
                ) : representative ? <PreviewDishImage key={representative.id} dish={representative} bm={bm} />
                  : <KraftLunchboxArtwork servingStyle={preparationType} />}
              </div>
              <DialogTrigger asChild>
                <button type="button" className="lc-preview-trigger">
                  {/* WCAG 2.5.3: the visible step and count stay in the name, after the action. */}
                  <span className="sr-only">{translate('order_preview_open_prefix', language)}</span>
                  <span className="lc-preview-mini-copy">
                    <strong>{bm ? 'Langkah' : 'Step'} {step}/4 <span>· {stepName || servingStyle}</span></strong>
                    <span key={`${guests}-${selections.length}`} className="lc-preview-live-count">
                      {/* Audit O2: each part stays whole, so a narrow card breaks only between parts. */}
                      {[`${guests} pax`, `${selections.length} ${bm ? 'pilihan' : selections.length === 1 ? 'selection' : 'selections'}`, stepName ? servingStyle : '', isDemo ? 'DEMO' : '']
                        .filter(Boolean)
                        .flatMap((part, index) => [index ? ' ' : '', <span key={part} className="whitespace-nowrap">{index ? '· ' : ''}{part}</span>])}
                    </span>
                  </span>
                  <ChevronUp aria-hidden="true" />
                </button>
              </DialogTrigger>
              <button type="button" className="lc-preview-more" aria-label={bm ? 'Tindakan kemajuan tempahan' : 'Order progress actions'} aria-expanded={actionsOpen} aria-controls={contentId} onClick={() => setActionsOpen(value => !value)}><MoreHorizontal aria-hidden="true" /></button>
            </div>
            <div id={contentId} className="lc-preview-progress-content">{children}</div>
          </nav>
          <DialogContent className="lc-preview-sheet">
            <DialogHeader>
              <DialogTitle>{bm ? 'Pratonton tempahan' : 'Order preview'}</DialogTitle>
              <DialogDescription>{guests} {bm ? 'orang' : 'pax'} · {servingStyle}</DialogDescription>
            </DialogHeader>
            {selections.length ? (
              <ul className="lc-preview-selected">
                {selections.map(dish => (
                  <li key={dish.id}>
                    {isBox && dish.image && !dish.drink ? (
                      <button type="button" aria-pressed={sheetDish?.id === dish.id} onClick={() => showDish(dish.id)}>
                        <span className="lc-preview-dish-art"><PreviewDishImage dish={dish} bm={bm} showMissing /></span>
                        <strong>{dish.name}</strong>
                      </button>
                    ) : (
                      <>
                        <div className="lc-preview-dish-art"><PreviewDishImage dish={dish} bm={bm} showMissing /></div>
                        <strong>{dish.name}</strong>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="lc-preview-empty">{bm ? 'Pilih hidangan untuk melihatnya di sini.' : 'Choose dishes to see them here.'}</p>
            )}
            {isBox && (
              <KraftFoldPreview
                bm={bm}
                {...carton}
                foodImage={sheetDish?.image && getAssetUrl(sheetDish.image)}
                tableItems={selections.map(dish => ({ id: dish.id, name: dish.name, drink: Boolean(dish.drink), bowl: dish.bowl, image: dish.image && getAssetUrl(dish.image) }))}
                focusedId={sheetDish?.id}
                selectionKey={`${sheetDish?.id ?? ''}:${sheetDishChoice?.play ?? 0}`}
                onToggle={toggleExploded}
              />
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
