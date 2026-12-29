import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebaseConfig';
import { getNativeStartRoute } from '../lib/appEntryRoutes';
import AuthModal from '../components/auth/AuthModal';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { LogIn, Compass, ShoppingBag, Shield, Sun, Moon, ArrowDown, Sparkles, Fingerprint } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Batik3DMotion } from '../components/brand/Batik3DMotion';
import { KraftLunchboxArtwork } from '../components/brand/KraftLunchboxArtwork';
import { HERITAGE_BATIK_PATTERN_URL } from '../lib/utils';
import { Button } from '../components/ui/button';
import { checkBiometricAvailability, isCustomerBiometricsEnabledOnDevice } from '../services/authService';
import { Capacitor } from '@capacitor/core';
import './login-page.css';
import BrandLogo from '@/components/brand/BrandLogo';

export default function LoginPage() {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [authOpen, setAuthOpen] = useState(false);
  const { language, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  const tLocal = (en: string, bm: string) => (language === 'bm' ? bm : en);

  // F-BIO-DUP (audit 2026-09-01): this used to trigger a NativeBiometric
  // fingerprint prompt right here before navigating, but its result was
  // never actually used for anything — every branch (success, failure,
  // biometrics unavailable, or a thrown error) ended in the same
  // navigate('/admin') call, and no token or session state was ever set
  // from it. The real login (password or fingerprint) happens on the Admin
  // Login screen itself via AdminPage.tsx's handleBiometricLogin, which
  // does properly store the resulting token. Keeping both meant an admin
  // had to scan their fingerprint twice in a row for one login. Removed
  // the dead biometric call here so tapping this icon just opens the Admin
  // Login screen, where the single real fingerprint scan lives.
  const [isBiometricHardwareAvailable, setIsBiometricHardwareAvailable] = useState(false);
  const [hasStoredBiometrics, setHasStoredBiometrics] = useState(false);

  // The member sign-in button only reflects MEMBER biometrics. Admin biometrics live on the
  // Admin screen (/admin), which prompts by itself, so they must not light up this button.
  useEffect(() => {
    let active = true;
    async function checkBio() {
      try {
        const avail = await checkBiometricAvailability();
        const enabled = avail.isAvailable && (await isCustomerBiometricsEnabledOnDevice());
        if (!active) return;
        setIsBiometricHardwareAvailable(avail.isAvailable);
        setHasStoredBiometrics(enabled);
      } catch (err) {
        console.warn('LoginPage biometric check failed:', err);
      }
    }
    checkBio();
    return () => {
      active = false;
    };
  }, []);

  // Back from the first page after signing in lands here again: someone already signed in goes on
  // to their own page. Only the first answer counts, so a sign-in made here is left to the form.
  useEffect(() => {
    let answered = false;
    return onAuthStateChanged(auth, (user) => {
      if (answered) return;
      answered = true;
      if (!user) return;
      let hasAdminSession = false;
      try { hasAdminSession = Boolean(localStorage.getItem('wawasan_admin_token')); } catch { /* no storage */ }
      navigate(getNativeStartRoute(true, hasAdminSession), { replace: true });
    });
  }, [navigate]);

  // Opening the modal is all that is needed: AuthModal shows the fingerprint / Face ID
  // prompt by itself when member biometrics are enabled.
  const handleQuickBiometricLogin = () => {
    setAuthOpen(true);
  };

  const handleAdminAccess = () => {
    navigate('/admin');
  };

  return (
    <div className="wawasan-login-shell relative flex min-h-screen items-center justify-center overflow-hidden bg-cream px-6 py-10 dark:bg-background">
      <header className="absolute left-0 right-0 top-0 z-50 pt-[var(--sat)]">
        <div className="content-container flex h-[76px] items-center justify-between">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? tLocal('Switch to dark theme', 'Tukar ke tema gelap') : tLocal('Switch to light theme', 'Tukar ke tema cerah')}
          >
            {theme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5 text-[var(--ui-action-text)]" />}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleAdminAccess}
            className="text-deep-forest/50 hover:text-[var(--ui-action-text)]"
            aria-label={tLocal('Admin access', 'Akses admin')}
            id="admin-secret-trigger"
          >
            <Shield className="h-5 w-5" />
          </Button>
        </div>
      </header>

      <div className="absolute inset-0">
        <Batik3DMotion mode="img" src={HERITAGE_BATIK_PATTERN_URL} imgClassName="opacity-15 contrast-[1.12] saturate-[1.18] dark:opacity-12 dark:brightness-105" maxRotation={10} />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(246,153,19,0.12),transparent_35%),linear-gradient(to_top,rgba(255,255,255,0.95),rgba(255,255,255,0.70),rgba(255,255,255,0.40))] dark:bg-[radial-gradient(circle_at_top,rgba(246,153,19,0.12),transparent_35%),linear-gradient(to_top,rgba(25,19,16,0.95),rgba(25,19,16,0.80),rgba(25,19,16,0.62))]" />
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key="login-content"
          initial={reduceMotion ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.22, ease: 'easeOut' }}
          className="login-stage relative z-10 w-full"
        >
          <div className="login-art" aria-hidden="true">
            <KraftLunchboxArtwork />
          </div>
          <div className="login-card panel-surface overflow-hidden px-6 py-8 sm:px-8 sm:py-10">
            <div className="absolute inset-0 pattern-dots opacity-20 pointer-events-none" />

            <div className="relative z-10 flex flex-col items-center text-center">
              <div className="mb-4 h-32 w-32 flex items-center justify-center">
                <BrandLogo variant="full" alt="Restoran Wawasan logo" className="w-full h-full" />
              </div>

              <div className="mb-6 space-y-2">
                <div className="subtle-chip">{tLocal('Since 1986', 'Sejak 1986')}</div>
                <h1 className="font-artistic text-3xl tracking-tight text-deep-forest dark:text-foreground">
                  Restoran Wawasan
                </h1>
                <p className="font-accent text-sm font-bold uppercase tracking-[0.24em] text-[var(--color-sunshine-cta)]">
                  Pak Usop
                </p>
                <div className="mx-auto max-w-sm text-sm font-medium leading-relaxed text-deep-forest/80 dark:text-foreground/80 space-y-0.5">
                  <p>{tLocal('Keep your personal and event details organised.', 'Urus maklumat diri dan tempahan dengan mudah.')}</p>
                  <p className="font-bold text-[var(--ui-action-text)] pt-1 flex items-center justify-center gap-1">{tLocal('Sign in or create an account', 'Log masuk atau daftar akaun')} <ArrowDown className="w-4 h-4" aria-hidden="true" /><Sparkles className="w-4 h-4" aria-hidden="true" /></p>
                </div>
              </div>

              <div className="w-full space-y-3">
                {/* Primary Biometric Button if available */}
                {isBiometricHardwareAvailable && hasStoredBiometrics && (
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={handleQuickBiometricLogin}
                    className="w-full min-h-[56px] shadow-lg gap-3 text-base bg-[var(--color-sunshine-cta)] hover:brightness-95 border-[var(--color-sunshine-cta)]/30"
                  >
                    <Fingerprint className="h-6 w-6 text-amber-300 animate-pulse" />
                    {tLocal('Sign in with biometrics', 'Log masuk dengan biometrik')}
                  </Button>
                )}

                <Button
                  variant={isBiometricHardwareAvailable && hasStoredBiometrics ? 'outline' : 'primary'}
                  size="lg"
                  onClick={() => {
                    if (auth.currentUser) {
                      sessionStorage.setItem('wawasan_session_started', 'true');
                      navigate('/app');
                    } else {
                      setAuthOpen(true);
                    }
                  }}
                  className="w-full min-h-[52px] shadow-md gap-3 text-base "
                >
                  <LogIn className="h-5 w-5" />
                  {tLocal('Sign in / Register', 'Log masuk / Daftar')}
                </Button>

                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => {
                    sessionStorage.setItem('wawasan_session_started', 'true');
                    navigate('/order');
                  }}
                  className="w-full h-auto min-h-[60px] gap-3 py-2.5 text-base "
                >
                  <ShoppingBag className="h-5 w-5 shrink-0 text-[var(--ui-action-text)]" />
                  <span className="flex flex-col items-start leading-tight">
                    <span>{t('auth_menu_first')}</span>
                    <span className="text-xs font-medium opacity-80">{t('auth_menu_first_note')}</span>
                  </span>
                </Button>

                {/* The APK has no landing page, so there this would only repeat the button above. */}
                {!Capacitor.isNativePlatform() && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      sessionStorage.setItem('wawasan_session_started', 'true');
                      navigate('/', { replace: true });
                    }}
                    className="w-full min-h-[44px] gap-2 text-sm"
                  >
                    <Compass className="h-4.5 w-4.5 text-[var(--ui-action-text)]" />
                    {t('auth_browse_dishes')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={() => {
          sessionStorage.setItem('wawasan_session_started', 'true');
          navigate('/app', { replace: true });
        }}
      />
    </div>
  );
}
