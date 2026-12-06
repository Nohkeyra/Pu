import { useMemo, useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Home, Utensils, Settings, User, Shield, Calendar } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { cn, getAssetUrl } from '@/lib/utils';
import { auth } from '@/firebaseConfig';
import { Capacitor } from '@capacitor/core';
import { getCustomerHomePath } from '@/lib/appEntryRoutes';
import { triggerLightImpact } from '@/lib/haptics';
import { useMobileKeyboard } from '@/hooks/native/useMobileKeyboard';
import { onAuthStateChanged } from 'firebase/auth';
import './bottom-navigation-polish.css';

// Helper to determine tab ID from pathname
function getTabIdFromPath(pathname: string, adminFlag: boolean): string | null {
  if (pathname === '/' || pathname === '/home' || pathname === '/main' || pathname === '/app') return 'home';
  if (pathname.startsWith('/order')) return 'order';
  if (pathname.startsWith('/calendar')) return 'calendar';
  if (pathname.startsWith('/admin')) return adminFlag ? 'admin' : null;
  if (pathname.startsWith('/profile')) return !adminFlag ? 'profile' : null;
  if (pathname.startsWith('/settings')) return 'settings';
  return null;
}

// Prefetch chunk on hover / touchstart for instant navigation
function prefetchTabModule(path: string) {
  try {
    if (path.includes('order')) {
      import('../../pages/OrderPage').catch(() => {});
    } else if (path.includes('calendar')) {
      import('../../pages/CalendarPage').catch(() => {});
    } else if (path.includes('profile')) {
      import('../../pages/ProfilePage').catch(() => {});
    } else if (path.includes('settings')) {
      import('../../pages/SettingsPage').catch(() => {});
    } else if (path.includes('admin')) {
      import('../../pages/AdminPage').catch(() => {});
    } else if (path === '/app') {
      import('../../pages/CustomerDashboard').catch(() => {});
    } else if (path.includes('home') || path.includes('main')) {
      import('../../pages/LandingPage').catch(() => {});
    }
  } catch {
    // Best-effort prefetch
  }
}

export default function BottomNavigation() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, language } = useLanguage();
  const reduceMotion = useReducedMotion();
  const { isKeyboardVisible } = useMobileKeyboard();
  const dock = useRef<HTMLDivElement>(null);

  // Publish the space the dock occupies so page actions can sit just above it,
  // whatever the safe area, platform layout or system text size.
  useEffect(() => {
    const element = dock.current;
    const root = document.documentElement;
    if (!element) return;
    const measure = () => root.style.setProperty('--bottom-nav-occupied', `${element.offsetHeight}px`);
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined;
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--bottom-nav-occupied');
    };
  }, [isKeyboardVisible]);

  const [signedIn, setSignedIn] = useState(() => Boolean(auth.currentUser));
  const [isAdmin, setIsAdmin] = useState(() => {
    try {
      return localStorage.getItem('wawasan_admin_token') !== null || auth.currentUser?.uid === 'admin';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const checkAdmin = () => {
      const isUserAdmin = localStorage.getItem('wawasan_admin_token') !== null || auth.currentUser?.uid === 'admin';
      setIsAdmin(isUserAdmin);
    };
    checkAdmin();

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setSignedIn(Boolean(user));
      checkAdmin();
    });

    window.addEventListener('admin:login-state-change', checkAdmin);
    window.addEventListener('storage', checkAdmin);
    return () => {
      unsubscribe();
      window.removeEventListener('admin:login-state-change', checkAdmin);
      window.removeEventListener('storage', checkAdmin);
    };
  }, []);

  const currentTabId = useMemo(
    () => getTabIdFromPath(location.pathname, isAdmin),
    [location.pathname, isAdmin]
  );

  const tabs = useMemo(() => [
    { id: 'home', icon: Home, label: t('nav_home'), path: getCustomerHomePath(Capacitor.isNativePlatform(), signedIn) },
    { id: 'order', icon: Utensils, label: t('nav_order'), path: '/order' },
    {
      id: isAdmin ? 'admin' : 'profile',
      icon: isAdmin ? Shield : User,
      label: isAdmin ? (t('nav_admin') || 'Admin') : t('nav_profile'),
      path: isAdmin ? '/admin' : '/profile',
    },
    { id: 'calendar', icon: Calendar, label: t('nav_calendar'), path: '/calendar' },
    { id: 'settings', icon: Settings, label: t('nav_settings'), path: '/settings' },
  ], [isAdmin, signedIn, t]);

  // The keyboard already occupies the lower viewport; do not cover form inputs.
  if (isKeyboardVisible) return null;

  return (
    <div ref={dock} className="wawasan-navigation-dock fixed bottom-0 left-0 right-0 z-[100] pointer-events-none flex justify-center">
      <motion.div
        initial={reduceMotion ? false : { y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 360, damping: 28 }}
        className="wawasan-bottom-nav pointer-events-auto relative w-full max-w-xl border-t sm:border-x sm:rounded-t-[2.2rem] backdrop-blur-xl overflow-hidden"
        style={{
          paddingBottom: 'max(var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)), 8px)',
          isolation: 'isolate',
        }}
      >
        {/* Authentic Malaysian Batik hairline top accent */}
        <div
          className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] opacity-75 z-20"
          style={{
            backgroundImage: `url(${getAssetUrl('/assets/heritage/batik_vector_pattern.jpg')})`,
            backgroundSize: '120px auto',
            backgroundRepeat: 'repeat',
          }}
          aria-hidden="true"
        />
        <nav id="bottom-navigation" aria-label={language === 'bm' ? 'Navigasi utama' : 'Main navigation'} className="relative z-10 mx-auto flex h-[68px] sm:h-[72px] w-full items-center justify-around px-1.5 sm:px-4">
        {tabs.map((tab) => {
          const isActive = currentTabId === tab.id;
          const Icon = tab.icon;

          return (
            <motion.button
              key={tab.id}
              whileTap={reduceMotion ? undefined : { scale: 0.96 }}
              aria-label={tab.label}
              aria-current={isActive ? 'page' : undefined}
              onMouseEnter={() => prefetchTabModule(tab.path)}
              onTouchStart={() => prefetchTabModule(tab.path)}
              onFocus={() => prefetchTabModule(tab.path)}
              onClick={() => {
                if (isActive) return;
                triggerLightImpact();
                navigate(tab.path);
              }}
              className={cn(
                'relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sunshine-cta)] focus-visible:ring-offset-2 focus-visible:ring-offset-background min-h-[44px] px-1 sm:px-2 select-none cursor-pointer',
                isActive ? 'text-[var(--ui-action-text)]' : 'text-stone-600 dark:text-stone-300 hover:text-deep-forest dark:hover:text-[var(--ui-legacy-white)]'
              )}
            >
              <div className="relative flex h-8 sm:h-9 w-12 sm:w-14 items-center justify-center shrink-0">
                {isActive && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="nav-active-pill absolute inset-0 rounded-full"
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                  />
                )}
                <motion.div
                  initial={false}
                  animate={reduceMotion ? { scale: 1, y: 0 } : isActive ? { scale: 1, y: 0 } : { scale: 1, y: 0 }}
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                  className="relative z-10 flex items-center justify-center"
                >
                  <Icon className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                </motion.div>
              </div>

              <motion.span
                initial={false}
                animate={reduceMotion ? { y: 0, opacity: 1 } : isActive ? { y: 0, opacity: 1 } : { y: 0.5, opacity: 0.85 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                className={cn(
                  'nav-label relative z-10 transition-colors duration-200 text-xs leading-tight tracking-normal text-center max-w-full px-0.5 break-words',
                  isActive
                    ? 'nav-label-active text-[var(--ui-action-text)] font-bold'
                    : 'nav-label-inactive text-deep-forest/85 dark:text-[var(--ui-legacy-white)]/80 font-medium'
                )}
              >
                {tab.label}
              </motion.span>
            </motion.button>
          );
        })}
      </nav>
    </motion.div>
    </div>
  );
}

