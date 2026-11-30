import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { Package, PackageCheck, PackageOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';

const KraftLunchBox3D = lazy(() => import('./KraftLunchBox3D'));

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
  selectionKey: string;
  onToggle?: () => void;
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
  const handleUnavailable = () => {
    setFailed(true);
    onUnavailable?.();
  };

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
  bm, ...view
}: CartonViewProps & { bm: boolean; onToggle: () => void }) {
  const [settled, setSettled] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  return (
    <section className="lc-fold-preview" aria-label={bm ? 'Kotak Pre-Pack' : 'Pre-Pack box'}>
      <div className="lc-fold-stage" data-folded={settled}>
        <KraftBoxViewport
          {...view}
          onReady={() => setReady(true)}
          onSettled={setSettled}
          onUnavailable={() => setUnavailable(true)}
        />
      </div>
      {unavailable ? (
        <p className="lc-fold-unavailable" role="status">
          {bm ? 'Pratonton kotak 3D tidak tersedia pada peranti ini.' : 'The 3D box preview is unavailable on this device.'}
        </p>
      ) : (
        <Button type="button" variant="outline" disabled={!ready} onClick={view.onToggle}>
          {view.folded ? <PackageOpen aria-hidden="true" /> : <PackageCheck aria-hidden="true" />}
          {view.folded ? (bm ? 'Buka semula kotak' : 'Open preview') : (bm ? 'Lihat lipatan kotak' : 'Close preview')}
        </Button>
      )}
    </section>
  );
}
