import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { getAssetUrl } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import Bismillah from './Bismillah';
import RoomLight from './RoomLight';

export interface SplashScreenProps {
  isLoading: boolean;
  /** The splash starts to fade: the page under it can be drawn. */
  onLeave?: () => void;
  onComplete?: () => void;
}

const SPLASH_DURATION_MS = 600;
const FAILSAFE_MS = 6000;

export default function SplashScreen({ isLoading, onLeave, onComplete }: SplashScreenProps) {
  const { language } = useLanguage();
  const { theme } = useTheme();
  const reduceMotion = Boolean(useReducedMotion());
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [loadedImages, setLoadedImages] = useState(0);
  const completed = useRef(false);
  const signStage = useRef<HTMLDivElement>(null);
  const onCompleteRef = useRef(onComplete);
  const onLeaveRef = useRef(onLeave);

  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);
  useEffect(() => { onLeaveRef.current = onLeave; }, [onLeave]);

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
    onLeaveRef.current?.();
    const exitTimer = window.setTimeout(complete, reduceMotion ? 0 : 180);
    return () => window.clearTimeout(exitTimer);
  }, [complete, minimumElapsed, isLoading, reduceMotion]);

  const bm = language === 'bm';
  const signReady = loadedImages >= 7;
  const imageLoaded = () => setLoadedImages(value => Math.min(7, value + 1));

  return (
    <motion.main
      className={`splash-welcome splash-welcome--${theme}${exiting ? ' splash-welcome--exiting' : ''}`}
      initial={false}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.18 }}
      data-sign-ready={signReady}
      data-loading={isLoading}
      aria-label={bm ? 'Skrin pembukaan Restoran Wawasan' : 'Restoran Wawasan opening screen'}
    >
      <style>{`
        @font-face{font-family:'WawasanSplash';src:url('${getAssetUrl('/assets/fonts/Pacifico-Regular.woff2')}') format('woff2');font-display:swap}
        .splash-welcome{--splash-safe-top:env(safe-area-inset-top,0px);--splash-safe-bottom:env(safe-area-inset-bottom,0px);position:fixed;inset:0;z-index:9999;isolation:isolate;overflow:hidden;background:#fbf1e1;color:#43250f;-webkit-tap-highlight-color:transparent}
        .splash-welcome--dark{background:#1d120d;color:#ffe1b0}
        .splash-welcome__wall{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;pointer-events:none}
        .splash-welcome__wall--day{object-position:left top;transform:scale(1.7);transform-origin:left top}
        .splash-welcome__plant{position:absolute;right:0;bottom:0;width:min(36vw,23dvh,240px);height:auto;pointer-events:none;filter:drop-shadow(12px 16px 12px rgba(96,66,36,.30))}
        .splash-welcome__wall--night{opacity:0;transition:opacity .42s ease}
        .splash-welcome--dark .splash-welcome__wall--day{visibility:hidden}
        .splash-welcome--dark .splash-welcome__wall--night{opacity:1}
        .splash-welcome__layout{position:relative;z-index:1;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(10px,calc(5dvh - 11px),30px);width:100%;height:100%;min-height:100%;max-width:640px;margin-inline:auto;padding:calc(24px + var(--splash-safe-top)) 18px calc(22px + var(--splash-safe-bottom));overflow-y:auto;overscroll-behavior:contain}
        .splash-welcome__stage{position:relative;flex:none;width:min(60vw,40dvh,340px);max-width:100%;aspect-ratio:1;pointer-events:none}
        .splash-welcome__board{position:absolute;inset:0;z-index:1;filter:drop-shadow(8px 12px 6px rgba(50,27,13,.27))}
        .splash-welcome__board img{display:block;width:100%;height:100%;object-fit:contain;mask-image:var(--splash-mask);mask-size:100% 100%;mask-repeat:no-repeat;-webkit-mask-image:var(--splash-mask);-webkit-mask-size:100% 100%;-webkit-mask-repeat:no-repeat}
        .splash-welcome--dark .splash-welcome__board{filter:drop-shadow(0 0 2px rgba(0,0,0,.55)) drop-shadow(0 0 6px rgba(0,0,0,.3))}
        .splash-welcome--dark .splash-welcome__board img{filter:brightness(.18)}
        .splash-welcome__day-sign{position:absolute;inset:0;z-index:1;width:100%;height:100%;object-fit:contain;filter:drop-shadow(12px 16px 11px rgba(96,66,36,.30)) drop-shadow(3px 4px 2px rgba(80,50,24,.34))}
        .splash-welcome--dark .splash-welcome__day-sign,.splash-welcome:not(.splash-welcome--dark) .splash-welcome__board{visibility:hidden}
        .splash-welcome__glow,.splash-welcome__tubes{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;pointer-events:none}
        .splash-welcome__glow{z-index:0;mix-blend-mode:screen;filter:brightness(1.3) saturate(1.15)}
        .splash-welcome__tubes{z-index:2;mask-image:var(--splash-tubes-mask);mask-size:100% 100%;mask-repeat:no-repeat;-webkit-mask-image:var(--splash-tubes-mask);-webkit-mask-size:100% 100%;-webkit-mask-repeat:no-repeat}
        .splash-welcome--dark[data-sign-ready=true] .splash-welcome__glow,.splash-welcome--dark[data-sign-ready=true] .splash-welcome__tubes{opacity:1}
        .splash-welcome__room-light{position:absolute;inset:0;display:none;opacity:0;pointer-events:none}
        .splash-welcome__room-light--dodge{mix-blend-mode:color-dodge}
        .splash-welcome__room-light--spill{mix-blend-mode:screen}
        .splash-welcome--dark .splash-welcome__room-light{display:block}
        .splash-welcome--dark[data-sign-ready=true] .splash-welcome__room-light{opacity:1}
        .splash-welcome__content{display:flex;flex:none;flex-direction:column;align-items:center;gap:clamp(12px,calc(5dvh - 10px),30px);width:100%;text-align:center}
        .splash-welcome__heading{margin:0;font-family:'WawasanSplash',cursive;font-size:clamp(1.75rem,min(8.9vw,6.4dvh),3.6rem);font-weight:400;line-height:1.42;letter-spacing:-.02em;color:#4c250d;text-shadow:1.5px 2px 2px rgba(96,66,36,.24);overflow-wrap:anywhere}
        .splash-welcome--dark .splash-welcome__heading{color:#ffe1b0;text-shadow:0 3px 8px rgba(0,0,0,.45)}
        .splash-welcome__underline{display:block;width:min(9.6rem,38vw);height:12px;margin:-5px auto 7px;color:#ed7d13}
        .splash-welcome__tagline{margin:0;color:#4c2d1d;font-size:clamp(.94rem,3.65vw,1.08rem);font-weight:600;line-height:1.5}
        .splash-welcome--dark .splash-welcome__tagline{color:#f5dcba}
        .splash-welcome__status{position:absolute;bottom:calc(16px + var(--splash-safe-bottom));left:0;right:0;z-index:3;display:flex;flex-direction:column;align-items:center;gap:8px;font-size:12px;font-weight:600;color:#684227}
        .splash-welcome--dark .splash-welcome__status{color:#e7c49a}
        .splash-welcome__status-label{padding:4px 12px;border-radius:999px;background:rgba(255,244,225,.82)}
        .splash-welcome--dark .splash-welcome__status-label{background:rgba(29,18,13,.82)}
        .splash-welcome__progress{display:block;width:80px;height:4px;overflow:hidden;border-radius:99px;background:rgba(237,125,19,.2)}
        .splash-welcome__progress:after{content:'';display:block;width:50%;height:100%;border-radius:inherit;background:#ed7d13;animation:splash-progress 1.2s ease-in-out infinite}
        .splash-welcome--dark .splash-welcome__progress:after{background:#ffd18a}
        .splash-welcome[data-loading=false] .splash-welcome__progress:after{width:100%;animation:none}
        @keyframes splash-progress{from{transform:translateX(-110%)}to{transform:translateX(210%)}}
        @media (orientation:landscape) and (min-width:480px){.splash-welcome__layout{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-content:center;justify-items:center;gap:clamp(16px,5vw,40px);max-width:1000px;padding-block:20px}.splash-welcome__stage{width:min(100%,38dvh,220px)}.splash-welcome__content{gap:clamp(12px,4dvh,28px)}.splash-welcome__heading{font-size:clamp(1.65rem,min(5vw,7.7dvh),3rem)}}
        @media (min-width:768px) and (orientation:portrait){.splash-welcome__layout{max-width:820px;gap:clamp(24px,5vh,42px)}.splash-welcome__heading{font-size:clamp(2.5rem,5vw,3.8rem)}.splash-welcome__tagline{font-size:1.1rem}}
        @media (max-height:560px) and (orientation:portrait){.splash-welcome__layout{gap:8px;padding-top:calc(12px + var(--splash-safe-top));padding-bottom:calc(48px + var(--splash-safe-bottom))}.splash-welcome__content{gap:8px}.splash-welcome__heading{font-size:clamp(1.4rem,7vw,2rem)}}
        @media (prefers-reduced-motion:reduce){.splash-welcome__wall--night{transition:none}.splash-welcome__progress:after{animation:none;transform:translateX(50%)}.splash-welcome[data-loading=false] .splash-welcome__progress:after{transform:none}}
      `}</style>

      <img className="splash-welcome__wall splash-welcome__wall--day" src={getAssetUrl('/assets/illustrations/wawasan-welcome-wall-cream.webp')} alt="" aria-hidden="true" />
      <img className="splash-welcome__plant" src={getAssetUrl('/assets/illustrations/wawasan-welcome-plant.webp')} alt="" aria-hidden="true" />
      <img className="splash-welcome__wall splash-welcome__wall--night" src={getAssetUrl('/assets/illustrations/wawasan-native-wall-night.webp')} alt="" aria-hidden="true" />
      <RoomLight sign={signStage} className="splash-welcome__room-light" />

      <div className="splash-welcome__layout" data-sign-ready={signReady}>
        <div ref={signStage} className="splash-welcome__stage" aria-hidden="true">
          <img hidden src={getAssetUrl('/assets/illustrations/wawasan-native-neon-day-mask.webp')} onLoad={imageLoaded} alt="" />
          <img hidden src={getAssetUrl('/assets/illustrations/wawasan-native-neon-mask.webp')} onLoad={imageLoaded} alt="" />
          <img hidden src={getAssetUrl('/assets/illustrations/wawasan-native-neon-leaves-mask.webp')} onLoad={imageLoaded} alt="" />
          <img className="splash-welcome__glow" src={getAssetUrl('/assets/illustrations/wawasan-native-neon-spill.webp')} onLoad={imageLoaded} alt="" />
          <div className="splash-welcome__board" style={{ '--splash-mask': `url("${getAssetUrl('/assets/illustrations/wawasan-native-neon-day-mask.webp')}")` } as CSSProperties}>
            <img src={getAssetUrl('/assets/illustrations/wawasan-native-neon-unlit.webp')} onLoad={imageLoaded} alt="" fetchPriority="high" />
          </div>
          <img className="splash-welcome__tubes" src={getAssetUrl('/assets/illustrations/wawasan-native-neon.webp')} style={{ '--splash-tubes-mask': `url("${getAssetUrl('/assets/illustrations/wawasan-native-neon-mask.webp')}")` } as CSSProperties} onLoad={imageLoaded} alt="" />
          <img hidden src={getAssetUrl('/assets/illustrations/wawasan-native-neon.webp')} onLoad={imageLoaded} alt="" />
          <img className="splash-welcome__day-sign" src={getAssetUrl('/assets/illustrations/wawasan-welcome-day-sign.webp')} onLoad={imageLoaded} alt="" />
        </div>

        <div className="splash-welcome__content">
          <div>
            <h1 className="splash-welcome__heading">{bm ? 'Selamat Datang!' : 'Welcome!'}</h1>
            <svg className="splash-welcome__underline" aria-hidden="true" viewBox="0 0 188 14" fill="none">
              <path d="M5 11C52 1 133 1 183 9" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
            </svg>
            <Bismillah className="splash-welcome__tagline" />
          </div>
        </div>
      </div>

      <div role="status" aria-live="polite" className="splash-welcome__status">
        <span className="splash-welcome__status-label">{isLoading ? (bm ? 'Menyediakan aplikasi…' : 'Preparing the app…') : (bm ? 'Sedia' : 'Ready')}</span>
        <span aria-hidden="true" className="splash-welcome__progress" />
      </div>
    </motion.main>
  );
}
