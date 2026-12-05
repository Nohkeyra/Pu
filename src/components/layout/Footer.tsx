import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { getAssetUrl } from '../../lib/utils';
import { TransparentLogo } from '../brand/TransparentLogo';

function FacebookGlyph({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

function BrandMark() {
  return (
    <div className="w-12 h-12 shrink-0 flex items-center justify-center rounded-2xl bg-amber-500/10 dark:bg-white/5 border border-amber-500/20 dark:border-white/10 p-2 shadow-md shadow-black/30">
      <TransparentLogo
        src={getAssetUrl('/assets/brand/wawasan_logo.svg')}
        alt="Restoran Wawasan Logo"
        className="w-full h-full object-contain drop-shadow"
      />
    </div>
  );
}

export default function Footer() {
  const { t, language } = useLanguage();
  const bm = language === 'bm';
  const NAV_LINKS = [
    { label: t('our_story'), href: '#story' },
    { label: t('menu'), href: '#menu' },
    { label: t('experience'), href: '#experience' },
    { label: t('reviews'), href: '#reviews' },
    { label: t('visit_us'), href: '#visit' },
  ];

  return (
    <footer id="app-footer" className="bg-[var(--ui-canvas)] dark:bg-[var(--ui-canvas)] text-white/90 pt-16 pb-[calc(100px+env(safe-area-inset-bottom,16px))] relative overflow-hidden transition-colors duration-500 border-t border-amber-500/20">
      <div className="landing-footer-batik" aria-hidden="true" style={{ opacity: 0.68 }}>
        <img src={getAssetUrl('/assets/heritage/batik_vector_pattern.jpg')} alt="" draggable={false} />
      </div>
      <div className="landing-footer-scrim" aria-hidden="true" />

      <div className="content-container relative z-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 items-start mb-16">

          <div className="lg:col-span-2 space-y-6">
            <Link to="/" className="flex items-center gap-3.5 group min-h-[44px]">
              <BrandMark />
              <div>
                <span className="font-display font-semibold text-2xl text-white tracking-tight group-hover:text-[var(--ui-action-text)] transition-colors drop-shadow-sm">
                  Restoran Wawasan
                </span>
                <span className="microcopy-12-upper block text-[var(--ui-yellow)] mt-0.5 font-semibold">
                  Pak Usop
                </span>
              </div>
            </Link>
            <p className="font-body text-white/80 dark:text-[var(--ui-legacy-white)]/85 text-sm max-w-sm leading-relaxed font-normal drop-shadow-sm">
              {bm ? 'Warisan rasa dari Singapura sejak 1986, kini menyajikan hidangan Nusantara di tengah-tengah Putrajaya.' : 'A culinary legacy from Singapore since 1986, now serving authentic Nusantara comfort food in the heart of Putrajaya.'}
            </p>
            <div className="flex gap-4 pt-2">
              <a
                href="https://www.facebook.com/WawasanRestoran"
                aria-label="Facebook Restoran Wawasan"
                target="_blank"
                rel="noopener noreferrer"
                className="w-11 h-11 rounded-full bg-white/5 flex items-center justify-center text-white/75 hover:bg-[var(--color-sunshine-cta)] hover:text-[var(--ui-on-action)] transition-all duration-300 border border-white/10 hover:border-[var(--color-sunshine-cta)]"
              >
                <FacebookGlyph className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div className="space-y-6">
            <h4 className="font-display font-semibold text-lg text-white dark:text-[var(--ui-legacy-white)]">{bm ? 'Terokai' : 'Explore'}</h4>
            <ul className="space-y-3">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="inline-flex min-h-[44px] items-center text-white/80 dark:text-[var(--ui-legacy-white)]/80 hover:text-[var(--ui-action-text)] dark:hover:text-[var(--ui-action-text)] transition-colors text-sm font-medium"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

        </div>

        <div className="border-t border-white/10 pt-8 flex flex-col md:flex-row justify-between items-center gap-4 text-xs font-normal text-white/60 dark:text-[var(--ui-legacy-white)]/60">
          <p>© {new Date().getFullYear()} Restoran Wawasan Pak Usop. {bm ? 'Hak cipta terpelihara.' : 'All rights reserved.'}</p>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('app:open-privacy-policy'))}
              className="hover:text-white transition-colors min-h-[44px] inline-flex items-center text-white/75 hover:text-[var(--ui-action-text)] cursor-pointer"
            >
              {bm ? 'Dasar Privasi' : 'Privacy Policy'}
            </button>
            <Link to="/order" className="hover:text-white transition-colors min-h-[44px] inline-flex items-center text-white/75 hover:text-[var(--ui-action-text)]">
              {bm ? 'Tempah Dalam Talian' : 'Order Online'}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
