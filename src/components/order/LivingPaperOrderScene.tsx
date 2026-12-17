import type { ReactNode } from 'react';
import { ArrowDown } from 'lucide-react';
import { KraftLunchboxArtwork } from '@/components/brand/KraftLunchboxArtwork';

interface LivingPaperOrderSceneProps {
  step: number;
  /** Same step name as the progress card (Event, Menu, Details, Review). */
  stepName?: string;
  language: 'bm' | 'en';
  selectedNames: string[];
  guests: number;
  preparationType: 'meal_box' | 'buffet';
  previewClosed: boolean;
  isDemo: boolean;
  carton?: ReactNode;
}

/**
 * Living Paper V3 scene adapted from the owner's standalone interactive reference.
 * The visual reads the existing order wizard state; it never modifies or submits an order.
 * Only the confirmed stage receives a sent stamp.
 */
export function LivingPaperOrderScene({ step, stepName, language, selectedNames, guests, preparationType, previewClosed, isDemo, carton }: LivingPaperOrderSceneProps) {
  const count = selectedNames.length;
  const confirmed = step === 5 && !isDemo;
  const stage = confirmed ? 'packed' : step <= 1 ? 'home' : step === 2 ? 'menu' : 'box';
  const mode = previewClosed ? 'packed' : (stage === 'packed' ? 'box' : stage);
  const bm = language === 'bm';
  const isBox = preparationType === 'meal_box';
  // One naming system for the steps: the scene's tag reads like the progress card below it
  // ("STEP 3 / 4 · DETAILS"), not a separate 3-stage journey (UI review 2026-12-18, item 4).
  const stepTag = `${bm ? 'LANGKAH' : 'STEP'} ${Math.min(Math.max(step, 1), 4)} / 4${stepName ? ` · ${stepName.toUpperCase()}` : ''}`;
  const selectionLabel = bm ? 'pilihan hidangan' : count === 1 ? 'food selection' : 'food selections';

  const copy = confirmed
    ? { tag: 'WAWASAN · LIVING PAPER', title: bm ? 'Tempahan dihantar.' : 'Request sent.', text: bm ? 'Tempahan masih menunggu semakan. Sajian ini ialah ilustrasi contoh.' : 'Your request is awaiting review. Food artwork is illustrative.' }
    : step <= 1
      ? { tag: stepTag, title: bm ? 'Majlis anda, sentuhan kami.' : 'Your occasion, our touch.', text: bm ? 'Mulakan dengan butiran majlis anda.' : 'Start with your event details.' }
      : step === 2
      ? { tag: stepTag, title: bm ? 'Pratonton hidangan' : 'Dish preview', text: bm ? 'Lihat hidangan pilihan anda.' : 'See the dishes you select.' }
        : { tag: stepTag, title: bm ? 'Disediakan dengan teliti.' : 'Made with care.', text: bm ? 'Semak butiran tempahan. Sajian ini ialah pratonton sahaja.' : 'Review your request. This is an interactive preview only.' };

  return (
    <section className="lc-paper-wrap" aria-label={bm ? 'Living Paper, pratonton tempahan interaktif' : 'Living Paper interactive order preview'}>
      <div className="lc-paper-scene" data-mode={mode} data-stage={stage}>
        <span className="jawi-calligraphy" aria-hidden="true" />
        <div className="lc-paper-copy">
          <span className="lc-paper-tag">{copy.tag}</span>
          <h2>{copy.title}</h2>
          <p>{copy.text}</p>
        </div>
        <div className="lc-paper-art" data-carton={Boolean(carton)} aria-hidden="true">
          {carton || <KraftLunchboxArtwork closed={previewClosed} servingStyle={preparationType} />}
        </div>
        <div className="lc-paper-sprinkle" aria-hidden="true">✳</div>
        <span className="lc-paper-side" aria-hidden="true">FRESHLY CRAFTED · WAWASAN</span>
        {!confirmed && count === 0 && (
          <a className="lc-paper-action" href="#wawasan-order-wizard">
            <ArrowDown size={18} aria-hidden="true" />{bm ? 'Mulakan tempahan' : 'Start booking'}
          </a>
        )}
        <div className="lc-paper-footer" aria-live="polite" aria-atomic="true">
          <span className="lc-paper-pips" aria-hidden="true">{[1, 2, 3, 4].map(pip => <i key={pip} className={step >= pip ? 'on' : ''} />)}</span>
          <span>{guests} pax · {count} {selectionLabel} · {isBox ? (bm ? 'Set Box' : 'Pre-Pack') : (bm ? 'Bufet' : 'Buffet')}{isDemo ? ' · DEMO' : ''}</span>
        </div>
        {count > 0 && !confirmed && (
          <div className="lc-paper-slips" aria-hidden="true" key={`${step}-${selectedNames.join('|')}`}>
            {selectedNames.slice(0, 3).map((name, index) => <span key={`${name}-${index}`} className="lc-paper-slip">{name}</span>)}
            {count > 3 && <span className="lc-paper-slip">+{count - 3}</span>}
          </div>
        )}
        {confirmed && <div className="lc-paper-stamp" aria-label={bm ? 'Permintaan dihantar' : 'Request sent'}>{bm ? 'DIHANTAR' : 'SENT'}</div>}
      </div>
    </section>
  );
}

