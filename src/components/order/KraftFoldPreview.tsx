import { Component, lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Package } from 'lucide-react';
import { KraftLunchboxArtwork } from '@/components/brand/KraftLunchboxArtwork';
import { Button } from '@/components/ui/button';
import { cateringTablePages, type CateringPreviewItem } from './cateringTableLayout';

const KraftLunchBox3D = lazy(() => import('./KraftLunchBox3D'));

/*
 * The 3D carton (three.js, about 900 KB) loads only after the customer opens the
 * order preview. Until then each viewport shows the flat carton artwork, so the
 * order page becomes usable without downloading or compiling the 3D scene.
 * Once requested, every viewport switches to 3D for the rest of the session.
 */
let kraft3DRequested = false;
const kraft3DListeners = new Set<() => void>();

function requestKraft3D() {
  if (kraft3DRequested) return;
  kraft3DRequested = true;
  kraft3DListeners.forEach(listener => listener());
}

function subscribeKraft3D(listener: () => void) {
  kraft3DListeners.add(listener);
  return () => { kraft3DListeners.delete(listener); };
}

function useKraft3DRequested() {
  return useSyncExternalStore(subscribeKraft3D, () => kraft3DRequested, () => false);
}

class FoldSceneBoundary extends Component<{ onUnavailable: () => void; children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onUnavailable();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface CartonViewProps {
  step: number;
  folded: boolean;
  foodImage?: string;
  bowl?: boolean;
  selectionKey: string;
  onToggle?: () => void;
  tableItems?: readonly CateringPreviewItem[];
  focusedId?: string;
}

interface ViewportProps extends CartonViewProps {
  active?: boolean;
  miniature?: boolean;
  onReady?: () => void;
  onSettled?: (folded: boolean) => void;
  onUnavailable?: () => void;
}

export function KraftBoxViewport({
  active = true, miniature, onReady, onUnavailable, ...view
}: ViewportProps) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const requested = useKraft3DRequested();
  const handleUnavailable = () => {
    setFailed(true);
    onUnavailable?.();
  };

  if (!requested) {
    return (
      <div className="lc-kraft-viewport" aria-hidden="true" data-kraft-still="true">
        <KraftLunchboxArtwork className="lc-kraft-still" closed={view.folded} servingStyle="meal_box" />
      </div>
    );
  }

  return (
    <div className="lc-kraft-viewport" aria-hidden="true">
      {(!active || !ready || failed) && <Package className="lc-fold-placeholder" />}
      {active && !failed && (
        <FoldSceneBoundary onUnavailable={handleUnavailable}>
          <Suspense fallback={null}>
            <KraftLunchBox3D
              {...view}
              miniature={miniature}
              onReady={() => { setReady(true); onReady?.(); }}
              onUnavailable={handleUnavailable}
            />
          </Suspense>
        </FoldSceneBoundary>
      )}
    </div>
  );
}

export function KraftFoldPreview({
  bm, onToggle, ...view
}: CartonViewProps & { bm: boolean; onToggle: () => void }) {
  const [settled, setSettled] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  // Opening the preview is the customer's request to see the 3D carton.
  useEffect(() => { requestKraft3D(); }, []);
  const [pageChoice, setPageChoice] = useState<{ selectionKey: string; page: number }>();
  const tap = useRef<{ id: number; x: number; y: number } | null>(null);
  const pages = cateringTablePages(view.tableItems ?? []);
  const focusedPage = Math.max(0, pages.findIndex(items => items.some(item => item.id === view.focusedId)));
  const page = Math.min(pages.length - 1, pageChoice?.selectionKey === view.selectionKey ? pageChoice.page : focusedPage);
  const visibleItems = pages[page];
  const foodItems = visibleItems.filter(item => !item.drink);
  const bowlCount = view.tableItems ? foodItems.filter(item => item.bowl).length : Number(Boolean(view.bowl));
  const cartonCount = view.tableItems ? foodItems.length - bowlCount : Number(!view.bowl);
  const canToggleByTap = (foodItems.length > 0 || !visibleItems.length) && ready && !unavailable;
  const closeLabel = bowlCount
    ? (bm ? (cartonCount ? 'Tutup bekas' : 'Tutup mangkuk') : (cartonCount ? 'Close containers' : 'Close bowls'))
    : (bm ? 'Lihat lipatan kotak' : 'Close preview');
  const openLabel = bowlCount
    ? (bm ? (cartonCount ? 'Buka semula bekas' : 'Buka semula mangkuk') : (cartonCount ? 'Reopen containers' : 'Reopen bowls'))
    : (bm ? 'Buka semula kotak' : 'Open preview');

  return (
    <section className="lc-fold-preview" aria-label={bm ? 'Kotak Pre-Pack' : 'Pre-Pack box'}>
      <div className="lc-fold-stage" data-folded={settled}
        data-table-preview={Boolean(view.tableItems)}
        data-food-count={foodItems.length}
        data-bowl-count={bowlCount}
        data-carton-count={cartonCount}
        data-drink-count={visibleItems.filter(item => item.drink).length}
        role={canToggleByTap ? 'button' : undefined}
        tabIndex={canToggleByTap ? 0 : undefined}
        aria-label={canToggleByTap ? (view.folded ? openLabel : closeLabel) : undefined}
        onPointerDownCapture={canToggleByTap ? event => {
          tap.current = event.isPrimary && event.button === 0
            ? { id: event.pointerId, x: event.clientX, y: event.clientY }
            : null;
        } : undefined}
        onPointerMoveCapture={canToggleByTap ? event => {
          const start = tap.current;
          if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
            tap.current = null;
          }
        } : undefined}
        onPointerUpCapture={canToggleByTap ? event => {
          const start = tap.current;
          tap.current = null;
          if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 8) {
            onToggle();
          }
        } : undefined}
        onPointerCancelCapture={canToggleByTap ? () => { tap.current = null; } : undefined}
        onKeyDown={canToggleByTap ? event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          if (!event.repeat) onToggle();
        } : undefined}>
        <KraftBoxViewport
          {...view}
          tableItems={view.tableItems ? visibleItems : undefined}
          onReady={() => setReady(true)}
          onSettled={setSettled}
          onUnavailable={() => setUnavailable(true)}
        />
      </div>
      {view.tableItems && pages.length > 1 && (
        <div className="lc-table-pages" role="group" aria-label={bm ? 'Set hidangan' : 'Serving sets'}>
          <Button type="button" variant="outline" disabled={page === 0} onClick={() => setPageChoice({ selectionKey: view.selectionKey, page: page - 1 })}>{bm ? 'Sebelum' : 'Previous'}</Button>
          <span aria-live="polite">{page + 1} / {pages.length}</span>
          <Button type="button" variant="outline" disabled={page === pages.length - 1} onClick={() => setPageChoice({ selectionKey: view.selectionKey, page: page + 1 })}>{bm ? 'Seterusnya' : 'Next'}</Button>
        </div>
      )}
      {unavailable ? (
        <p className="lc-fold-unavailable" role="status">
          {bm ? 'Pratonton kotak 3D tidak tersedia pada peranti ini.' : 'The 3D box preview is unavailable on this device.'}
        </p>
      ) : null}
    </section>
  );
}
