import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { getAssetUrl } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import BrandLogo from '@/components/brand/BrandLogo';

export interface SplashScreenProps {
  isLoading: boolean;
  onComplete?: () => void;
}

const SPLASH_DURATION_MS = 600;
const FAILSAFE_MS = 6000;

export default function SplashScreen({ isLoading, onComplete }: SplashScreenProps) {
  const { language } = useLanguage();
  const reduceMotion = Boolean(useReducedMotion());
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [exiting, setExiting] = useState(false);
  const completed = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  const complete = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    onCompleteRef.current?.();
  }, []);

  useEffect(() => {
    const minimumTimer = window.setTimeout(() => setMinimumElapsed(true), reduceMotion ? 300 : SPLASH_DURATION_MS);
    const fallbackTimer = window.setTimeout(complete, FAILSAFE_MS);
    return () => {
      window.clearTimeout(minimumTimer);
      window.clearTimeout(fallbackTimer);
    };
  }, [complete, reduceMotion]);

  useEffect(() => {
    if (!minimumElapsed || isLoading) {
      setExiting(false);
      return;
    }
    setExiting(true);
    const exitTimer = window.setTimeout(complete, reduceMotion ? 0 : 180);
    return () => window.clearTimeout(exitTimer);
  }, [complete, minimumElapsed, isLoading, reduceMotion]);

  const bm = language === 'bm';

  return (
    <motion.div
      className="fixed inset-0 z-[9999] flex min-h-[100dvh] flex-col items-center overflow-hidden bg-[var(--ui-yellow)] text-[var(--ui-green)] dark:bg-[var(--ui-canvas)] dark:text-[var(--ui-yellow)]"
      initial={false}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.18 }}
      aria-label={bm ? 'Skrin pembukaan Restoran Wawasan' : 'Restoran Wawasan opening screen'}
    >
      <style>{`@font-face{font-family:'WawasanWelcome';src:url('${getAssetUrl('/assets/fonts/Pacifico-Regular.woff2')}') format('woff2');font-display:swap}`}</style>
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 720 1280" preserveAspectRatio="xMidYMid slice">
        <image href={getAssetUrl('/assets/illustrations/splash-wawasan-light.webp')} width="720" height="1280" className="dark:hidden" />
        <image href={getAssetUrl('/assets/illustrations/splash-wawasan-dark.webp')} width="720" height="1280" className="hidden dark:block" />
      </svg>

      <button
        type="button"
        onClick={complete}
        className="absolute right-4 z-20 flex min-h-11 items-center rounded-full border border-[var(--ui-orange)]/25 bg-[var(--ui-surface)]/80 px-4 text-xs font-semibold text-[var(--ui-orange)] transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 dark:border-amber-200/25 dark:bg-black/25 dark:text-amber-100 dark:hover:bg-black/40"
        style={{ top: 'calc(0.75rem + var(--safe-area-inset-top, 0px))' }}
      >
        {bm ? 'Langkau' : 'Skip'}
      </button>

      <div className="relative z-10 flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-6 pb-16 pt-16 text-center sm:gap-5" style={{ paddingTop: 'calc(4rem + var(--safe-area-inset-top, 0px))', paddingBottom: 'calc(4rem + var(--safe-area-inset-bottom, 0px))' }}>
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, clipPath: 'inset(0 0 100% 0)' }}
          animate={{ opacity: 1, clipPath: 'inset(0 0 0% 0)' }}
          transition={{ duration: reduceMotion ? 0 : 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="aspect-[1168/995] max-h-[32dvh] w-[min(70vw,260px)] shrink-0"
        >
          <BrandLogo variant="full" lightSrc="/assets/brand/wawasan_logo_badge.png" alt="Restoran Wawasan" className="h-full w-full" />
        </motion.div>

        <div className="space-y-1">
          <h1 aria-label={bm ? 'Selamat datang!' : 'Welcome!'} className="text-2xl leading-snug text-[var(--ui-green)] dark:text-[var(--ui-yellow)] sm:text-3xl" style={{ fontFamily: "'WawasanWelcome', cursive" }}>
            <motion.span aria-hidden="true" className="inline-block" initial={reduceMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.22, delay: reduceMotion ? 0 : 0.15, ease: [0.22, 1, 0.36, 1] }}>
              {bm ? 'Selamat' : 'Welcome'}
            </motion.span>
            <motion.span aria-hidden="true" className="inline-block whitespace-pre" initial={reduceMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.22, delay: reduceMotion ? 0 : 0.19, ease: [0.22, 1, 0.36, 1] }}>
              {bm ? ' datang!' : '!'}
            </motion.span>
          </h1>
          <svg aria-hidden="true" viewBox="0 0 180 12" className="mx-auto block h-2 w-36 text-[var(--ui-orange)] dark:text-[var(--ui-orange)]">
            <motion.path d="M 3 9 Q 90 -3 177 7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: reduceMotion ? 0 : 0.22, delay: reduceMotion ? 0 : 0.25, ease: 'easeOut' }} />
          </svg>
          <motion.p className="text-sm font-medium text-[var(--ui-orange)] dark:text-amber-100/80" initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.18, delay: reduceMotion ? 0 : 0.32 }}>
            {bm ? 'Dari Wawasan, dengan rasa.' : 'From Wawasan, with flavour.'}
          </motion.p>
        </div>
      </div>

      <div role="status" aria-live="polite" className="absolute bottom-0 left-0 right-0 z-10 flex flex-col items-center gap-2 pb-5 text-xs font-semibold text-[var(--ui-orange)] dark:text-amber-100/80" style={{ paddingBottom: 'calc(1.25rem + var(--safe-area-inset-bottom, 0px))' }}>
        <span className="rounded-full bg-[var(--ui-yellow)]/90 px-3 py-1 dark:bg-[var(--ui-canvas)]/90">{isLoading ? (bm ? 'Menyediakan aplikasi…' : 'Preparing the app…') : (bm ? 'Sedia' : 'Ready')}</span>
        <span aria-hidden="true" className="h-1 w-20 overflow-hidden rounded-full bg-[var(--ui-orange)]/20 dark:bg-white/15">
          <motion.span className={`block h-full ${isLoading ? 'w-1/2' : 'w-full'} rounded-full bg-[var(--ui-orange)] dark:bg-amber-300`} animate={reduceMotion || !isLoading ? { x: 0, opacity: 1 } : { x: ['-100%', '200%'] }} transition={reduceMotion || !isLoading ? { duration: 0 } : { duration: 1.2, repeat: Infinity, ease: 'easeInOut' }} />
        </span>
      </div>
    </motion.div>
  );
}
