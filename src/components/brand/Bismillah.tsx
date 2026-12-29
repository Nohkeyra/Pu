import { BISMILLAH_ALLAH, BISMILLAH_REST, BISMILLAH_VIEWBOX } from './bismillahPaths';
import './Bismillah.css';

/** The Basmalah in square Kufic with its meaning below. The colours come from the screen it sits on. */
export default function Bismillah({ isMalay, className = '' }: { isMalay: boolean; className?: string }) {
  return (
    <p className={`bismillah ${className}`}>
      <svg className="bismillah__art" viewBox={BISMILLAH_VIEWBOX} role="img" aria-label="بسم الله الرحمن الرحيم" lang="ar">
        <path className="bismillah__ink" d={BISMILLAH_REST} />
        <path className="bismillah__allah" d={BISMILLAH_ALLAH} />
      </svg>
      <span className="bismillah__meaning">
        {isMalay
          ? '(Dengan nama Allah Yang Maha Pemurah lagi Maha Penyayang)'
          : '(In the name of Allah, the Most Gracious, the Most Merciful)'}
      </span>
    </p>
  );
}
