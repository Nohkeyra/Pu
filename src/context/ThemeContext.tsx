/* eslint-disable react-refresh/only-export-components */
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { setSecureItem, getSecureItem } from '@/lib/preferences';
import { db } from '@/firebaseConfig';
import { Sun, Moon, Sparkles } from 'lucide-react';

type Theme = 'light' | 'dark';
/** What the person chose. 'system' follows the phone's light or dark mode. */
export type ThemeChoice = 'system' | Theme;

const DARK_QUERY = '(prefers-color-scheme: dark)';
const phoneTheme = (): Theme => (window.matchMedia?.(DARK_QUERY).matches === false ? 'light' : 'dark');
const isChoice = (value: string | null): value is ThemeChoice =>
  value === 'light' || value === 'dark' || value === 'system';
export type AccentColor = 'sunshine' | 'kiwi';

interface ThemeContextType {
  theme: Theme;
  themeChoice: ThemeChoice;
  setThemeChoice: (choice: ThemeChoice) => void;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  // Change theme on APK welcome without the app-wide transition dialog.
  setThemeFromWelcome: (theme: Theme) => void;
  accent: AccentColor;
  setAccent: (accent: AccentColor) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeChoice, setChoice] = useState<ThemeChoice>(() => {
    try {
      const stored = localStorage.getItem('app_theme');
      return isChoice(stored) ? stored : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [systemTheme, setSystemTheme] = useState<Theme>(phoneTheme);
  const theme: Theme = themeChoice === 'system' ? systemTheme : themeChoice;

  // A change of the phone's light or dark mode reaches an open app; returning to it is checked too.
  useEffect(() => {
    const read = () => setSystemTheme(phoneTheme());
    const query = window.matchMedia?.(DARK_QUERY);
    query?.addEventListener?.('change', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      query?.removeEventListener?.('change', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, []);

  const [accent, setAccentState] = useState<AccentColor>(() => {
    try {
      const stored = localStorage.getItem('app_accent');
      return stored === 'kiwi' ? 'kiwi' : 'sunshine';
    } catch {
      return 'sunshine';
    }
  });

  // Theme Transition Backdrop-Filter Overlay state
  const [transitionState, setTransitionState] = useState<{
    active: boolean;
    fadingOut: boolean;
    targetTheme: Theme | null;
  }>({
    active: false,
    fadingOut: false,
    targetTheme: null,
  });

  const transitionTimerRef = useRef<{ fade?: ReturnType<typeof setTimeout>; end?: ReturnType<typeof setTimeout> }>({});
  // Prevent an older asynchronous preference read from undoing a user's action
  // or a newer Firestore branding snapshot during initial hydration.
  const themeChangedRef = useRef(false);
  const accentChangedRef = useRef(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);


  // Cleanup pending transition timers on unmount
  useEffect(() => {
    const timers = transitionTimerRef.current;
    return () => {
      if (timers.fade) clearTimeout(timers.fade);
      if (timers.end) clearTimeout(timers.end);
    };
  }, []);

  // Hydrate the native preference store without racing user input or branding sync.
  useEffect(() => {
    let active = true;
    const loadDurableTheme = async () => {
      try {
        const savedTheme = await getSecureItem('app_theme');
        if (active && !themeChangedRef.current && isChoice(savedTheme)) {
          setChoice(savedTheme);
        }
        const savedAccent = await getSecureItem('app_accent');
        if (active && !accentChangedRef.current && (savedAccent === 'kiwi' || savedAccent === 'sunshine')) {
          setAccentState(savedAccent);
        }
      } catch (err) {
        console.warn('Failed to load theme/accent from preferences on mount:', err);
      } finally {
        if (active) setPreferencesLoaded(true);
      }
    };
    void loadDurableTheme();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    // Sync to localStorage / secure storage
    if (preferencesLoaded) void setSecureItem('app_theme', themeChoice);
  }, [themeChoice, preferencesLoaded]);

  useEffect(() => {
    // Apply class to document.documentElement
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    }

    // The status bar is transparent over the app's own top edge, so its icons
    // follow the theme: dark icons in light, light icons in dark.
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('StatusBar')) {
      StatusBar.setStyle({
        style: theme === 'dark' ? Style.Dark : Style.Light,
      }).catch(() => {});
    }
  }, [theme]);

  useEffect(() => {
    // Sync accent to localStorage / secure storage
    if (preferencesLoaded) void setSecureItem('app_accent', accent);
    
    // Apply class to document.documentElement
    if (accent === 'kiwi') {
      document.documentElement.classList.add('accent-kiwi');
    } else {
      document.documentElement.classList.remove('accent-kiwi');
    }
  }, [accent, preferencesLoaded]);

  // Firestore real-time listener for app branding accent color
  useEffect(() => {
    let unsubscribe = () => {};
    let isMounted = true;
    if (!db) {
      console.warn('Could not set up Firestore branding sync: Firestore db is undefined.');
      return;
    }

    import('firebase/firestore')
      .then(({ doc, onSnapshot }) => {
        if (!isMounted) return;
        try {
          const docRef = doc(db, 'settings', 'branding');
          unsubscribe = onSnapshot(docRef, (docSnap) => {
            if (docSnap.exists()) {
              const data = docSnap.data();
              if (data && (data.accent === 'kiwi' || data.accent === 'sunshine')) {
                accentChangedRef.current = true;
                setAccentState(data.accent);
              }
            }
          }, (error) => {
            console.warn('Firestore branding listener failed (expected if offline or unauthorized):', error.message);
          });
        } catch (err) {
          console.warn('Could not set up Firestore branding sync:', err);
        }
      })
      .catch((err) => {
        console.warn('Could not dynamically load firestore module:', err);
      });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const triggerThemeTransition = (nextTheme: Theme, choice: ThemeChoice = nextTheme) => {
    // Clear any active transition timers to handle rapid toggles gracefully
    if (transitionTimerRef.current.fade) clearTimeout(transitionTimerRef.current.fade);
    if (transitionTimerRef.current.end) clearTimeout(transitionTimerRef.current.end);

    // Keep both approved palettes, but do not blur or animate the viewport
    // when the user has explicitly requested reduced motion.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      themeChangedRef.current = true;
      setTransitionState({ active: false, fadingOut: false, targetTheme: null });
      document.documentElement.classList.remove('theme-transitioning');
      setChoice(choice);
      return;
    }

    try {
      document.documentElement.classList.add('theme-transitioning');
    } catch {
      // Ignore if document is not available
    }

    setTransitionState({
      active: true,
      fadingOut: false,
      targetTheme: nextTheme,
    });

    themeChangedRef.current = true;
    setChoice(choice);

    // Phase 1: Hold heavy blur backdrop overlay over viewport while colors switch, then start fading out
    transitionTimerRef.current.fade = setTimeout(() => {
      setTransitionState((prev) => ({ ...prev, fadingOut: true }));
    }, 280);

    // Phase 2: Complete transition cleanup
    transitionTimerRef.current.end = setTimeout(() => {
      setTransitionState({
        active: false,
        fadingOut: false,
        targetTheme: null,
      });
      try {
        document.documentElement.classList.remove('theme-transitioning');
      } catch {
        // Ignore if document is not available
      }
    }, 550);
  };

  const setThemeFromWelcome = (newTheme: Theme) => {
    if (newTheme === theme) return;
    themeChangedRef.current = true;
    if (transitionTimerRef.current.fade) clearTimeout(transitionTimerRef.current.fade);
    if (transitionTimerRef.current.end) clearTimeout(transitionTimerRef.current.end);
    setTransitionState({ active: false, fadingOut: false, targetTheme: null });
    document.documentElement.classList.remove('theme-transitioning');
    setChoice(newTheme);
  };

  const toggleTheme = () => {
    const nextTheme: Theme = theme === 'light' ? 'dark' : 'light';
    triggerThemeTransition(nextTheme);
  };

  const handleSetTheme = (newTheme: Theme) => {
    if (newTheme === themeChoice) return;
    // Picking the colour already on screen only fixes the choice, with nothing to animate.
    if (newTheme === theme) {
      themeChangedRef.current = true;
      setChoice(newTheme);
      return;
    }
    triggerThemeTransition(newTheme);
  };

  const setThemeChoice = (choice: ThemeChoice) => {
    if (choice !== 'system') return handleSetTheme(choice);
    if (themeChoice === 'system') return;
    const next = phoneTheme();
    setSystemTheme(next);
    themeChangedRef.current = true;
    if (next === theme) setChoice('system');
    else triggerThemeTransition(next, 'system');
  };

  const setAccent = (newAccent: AccentColor) => {
    accentChangedRef.current = true;
    setAccentState(newAccent);
  };

  return (
    <ThemeContext.Provider value={{ theme, themeChoice, setThemeChoice, toggleTheme, setTheme: handleSetTheme, setThemeFromWelcome, accent, setAccent }}>
      {children}

      {/* Deliberate, Creative & Premium Theme Switch Backdrop-Filter Blur Transition Overlay */}
      {transitionState.active && transitionState.targetTheme && (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-[99999] pointer-events-none flex items-center justify-center transition-all duration-300 ease-out gpu-accelerated ${
            transitionState.fadingOut
              ? 'opacity-0 scale-102'
              : 'opacity-100 scale-100'
          }`}
          style={{
            backdropFilter: transitionState.fadingOut
              ? 'blur(0px) saturate(100%)'
              : 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: transitionState.fadingOut
              ? 'blur(0px) saturate(100%)'
              : 'blur(20px) saturate(180%)',
            backgroundColor:
              transitionState.targetTheme === 'dark'
                ? 'color-mix(in srgb, var(--ui-canvas) 48%, transparent)'
                : 'color-mix(in srgb, var(--ui-canvas) 58%, transparent)',
          }}
        >
          {/* Ambient Radial Color Bloom */}
          <div
            className={`absolute inset-0 transition-opacity duration-300 ${
              transitionState.targetTheme === 'dark'
                ? 'bg-[radial-gradient(circle_at_center,var(--ui-orange)_0%,transparent_70%)]'
                : 'bg-[radial-gradient(circle_at_center,var(--ui-yellow)_0%,transparent_70%)]'
            }`}
          />

          {/* Central Deliberate Theme Badge */}
          <div
            className={`relative z-10 flex items-center gap-3.5 px-5 py-3 rounded-full shadow-2xl border transition-all duration-300 transform ${
              transitionState.fadingOut
                ? 'scale-95 opacity-0 translate-y-3'
                : 'scale-100 opacity-100 translate-y-0'
            } ${
              transitionState.targetTheme === 'dark'
                ? 'bg-[var(--ui-canvas)]/95 border-[var(--ui-yellow)]/40 text-[var(--ui-legacy-white)] shadow-[0_0_40px_rgba(246,153,19,0.28)]'
                : 'bg-[var(--ui-surface)]/95 border-[var(--ui-green)]/25 text-[var(--ui-green)] shadow-[0_0_40px_rgba(12,69,60,0.22)]'
            }`}
          >
            <div className="relative w-7 h-7 flex items-center justify-center rounded-full bg-amber-500/10 dark:bg-amber-400/10">
              {transitionState.targetTheme === 'dark' ? (
                <Moon className="w-4 h-4 text-amber-400 animate-bounce-short" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500 animate-spin-slow" />
              )}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold uppercase tracking-widest font-display">
                {transitionState.targetTheme === 'dark' ? 'Mode Malam' : 'Mode Siang'}
              </span>
              <span className="text-xs opacity-80 font-medium tracking-tight">
                {transitionState.targetTheme === 'dark' ? 'Restoran Wawasan · Gelap' : 'Restoran Wawasan · Terang'}
              </span>
            </div>
            <Sparkles
              className={`w-4 h-4 ml-1 ${
                transitionState.targetTheme === 'dark' ? 'text-amber-400' : 'text-amber-500'
              } animate-pulse`}
            />
          </div>
        </div>
      )}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
