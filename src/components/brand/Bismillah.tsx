import { BISMILLAH_ALLAH, BISMILLAH_REST, BISMILLAH_VIEWBOX } from './bismillahPaths';
import './Bismillah.css';

/** The Basmalah in square Kufic. The colours come from the screen it sits on; screen readers get the Arabic. */
export default function Bismillah({ className = '' }: { className?: string }) {
  return (
    <p className={`bismillah ${className}`}>
      <svg className="bismillah__art" viewBox={BISMILLAH_VIEWBOX} role="img" aria-label="بسم الله الرحمن الرحيم" lang="ar">
        <path className="bismillah__ink" d={BISMILLAH_REST} />
        <path className="bismillah__allah" d={BISMILLAH_ALLAH} />
      </svg>
    </p>
  );
}
