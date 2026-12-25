import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Moon, MoreHorizontal, Sun } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { auth } from '@/firebaseConfig';
import { Capacitor } from '@capacitor/core';
import { getCustomerHomePath } from '@/lib/appEntryRoutes';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import BrandLogo from '@/components/brand/BrandLogo';
import { triggerLightImpact } from '@/lib/haptics';
import { usesBottomNavigation } from '@/lib/appEntryRoutes';
import { CustomerNavMenu, CustomerTopNavLinks } from './CustomerTopNav';
import '../customer-pages.css';

interface CustomerPageHeaderProps {
  /** The page's sr-only h1. Omit it only where the page already has its own visible h1 (the landing hero). */
  title?: string;
  subtitle?: string;
  /** Nested screens only (Material/HIG): a top-level destination passes nothing and shows no ←.
   *  When set, ← replaces the web menu button and returns to the parent screen. */
  back?: { onBack: () => void; destination?: 'home' | 'history' };
  actions: { label: string; onSelect: () => void }[];
}

/** The bar's min-height at rest, as in customer-pages.css. */
const LANDING_BAR_HEIGHT = 64;

/**
 * Shared customer page header. Page structure and footer are owned by CustomerPageLayout.
 */
export function CustomerPageHeader({ title, subtitle, back, actions }: CustomerPageHeaderProps) {
  const { language, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [actionsOpen, setActionsOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);


  // Keep content clear when larger text or a device inset makes the header taller.
  useEffect(() => {
    const header = headerRef.current;
    const page = header?.closest<HTMLElement>('.customer-page, .landing-page');
    if (!header || !page) return;
    const root = document.documentElement;
    const measure = () => {
      const current = header.getBoundingClientRect().height;
      const height = `${current}px`;
      // The landing's bar gets lower while scrolling. Its content keeps the room of the full bar,
      // or the page would jump under the reader; only the row stuck to the header follows it.
      const bar = header.firstElementChild?.getBoundingClientRect().height ?? 0;
      const saved = page.classList.contains('landing-page') ? Math.max(0, LANDING_BAR_HEIGHT - bar) : 0;
      page.style.setProperty('--customer-header-height', `${current + saved}px`);
      page.style.setProperty('--customer-header-current', height);
      // Portalled overlays (the web menu sheet) sit outside .customer-page, so they read this root copy.
      root.style.setProperty('--customer-header-measured', height);
    };
    measure();
    // Older embedded browsers may not expose ResizeObserver. Keep the safe
    // initial measurement and adapt to rotation without crashing the header.
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => { window.removeEventListener('resize', measure); root.style.removeProperty('--customer-header-measured'); };
    }
    const observer = new ResizeObserver(measure);
    observer.observe(header, { box: 'border-box' });
    return () => { observer.disconnect(); root.style.removeProperty('--customer-header-measured'); };
  }, []);


  const bm = language === 'bm';
  const goHome = () => {
    const home = getCustomerHomePath(Capacitor.isNativePlatform(), Boolean(auth.currentUser));
    // Already home (the landing): the brand returns to the top instead of doing nothing.
    if (location.pathname === home) window.scrollTo({ top: 0 });
    // Back leads to the page left behind, on the web as anywhere else.
    else navigate(home, { replace: Capacitor.isNativePlatform() });
  };
  // Web pages carry the top navigation; the APK keeps its bottom tab bar. Android Back is handled
  // by NativeBackButtonHandler, not by this header.
  const isWeb = !usesBottomNavigation(Capacitor.isNativePlatform());
  const backLabel = back?.destination === 'home'
    ? (bm ? 'Kembali ke halaman utama' : 'Back to home')
    : (bm ? 'Kembali' : 'Back');

  return (
    <>
      <header ref={headerRef} className="customer-page-header" data-platform={isWeb ? 'web' : 'apk'}>
        <div className="customer-header-frame customer-brand-bar">
          <div className="customer-header-start">
            {isWeb && !back && <CustomerNavMenu />}
            {back && (
              <Button
                type="button" variant="ghost" size="icon"
                className="customer-header-icon customer-back-button"
                aria-label={backLabel} title={backLabel}
                onClick={() => { void triggerLightImpact(); back.onBack(); }}
              >
                <ArrowLeft aria-hidden="true" />
              </Button>
            )}
            {/* Same tap as the name beside it, which carries the label and the keyboard stop. */}
            <span className="customer-brand-logo cursor-pointer" aria-hidden="true" onClick={goHome}>
              <BrandLogo variant="mark" alt="" className="h-full w-full" />
            </span>
          </div>
          <button
            type="button"
            onClick={goHome}
            className="customer-brand"
            aria-label={t('customer_brand_home')}
          >
            <span className="customer-brand-copy">
              <span className="font-artistic customer-brand-name">Restoran Wawasan</span>{' '}
              <span className="customer-brand-caption">Pak Usop</span>
            </span>
          </button>
          {isWeb && <CustomerTopNavLinks />}
          <div className="customer-brand-actions">
            <Button
              type="button" variant="ghost" size="icon" className="customer-header-icon customer-theme-toggle"
              aria-label={theme === 'light' ? (bm ? 'Tukar ke tema gelap' : 'Switch to dark theme') : (bm ? 'Tukar ke tema cerah' : 'Switch to light theme')}
              onClick={() => { void triggerLightImpact(); toggleTheme(); }}
            >
              {theme === 'light' ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
            </Button>
            <Dialog open={actionsOpen} onOpenChange={setActionsOpen}>
              <DialogTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="customer-header-icon customer-more" aria-label={bm ? 'Tindakan halaman' : 'Page actions'}>
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{bm ? 'Tindakan halaman' : 'Page actions'}</DialogTitle>
                  <DialogDescription>{bm ? 'Pilih tindakan untuk halaman ini.' : 'Choose an action for this page.'}</DialogDescription>
                </DialogHeader>
                <div className="space-y-1">
                  {actions.map(({ label, onSelect }) => (
                    <Button key={label} type="button" variant="ghost" className="h-auto min-h-12 w-full justify-between whitespace-normal rounded-xl px-3 py-3 text-left" onClick={() => { setActionsOpen(false); onSelect(); }}>
                      <span>{label}</span><ChevronRight className="ml-3 h-4 w-4 shrink-0" aria-hidden="true" />
                    </Button>
                  ))}
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
        {/* Keep a semantic page title without a redundant visible header block. */}
        {title && <div className="sr-only"><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>}
      </header>
    </>
  );
}
