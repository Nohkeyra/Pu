import React from 'react';
import ReactDOM from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import './index.css';
import './wawasan-page-backgrounds.css';
import './styles/wawasan-four-colour-theme.css';
import './components/ui/shared-interface.css';
import './styles/wawasan-brand-system.css';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { SettingsProvider } from './context/SettingsContext.tsx';
import { ErrorBoundary } from './components/system/ErrorBoundary.tsx';
import App from './App.tsx';
import FinanceAnswerEntry from './components/app/FinanceAnswerEntry.tsx';
import { readFinanceLink } from './lib/financeEmailApproval.ts';

// Strip/disable console.log and debug statements for production builds
if (import.meta.env.PROD) {
  console.log = () => {};
  console.debug = () => {};
  console.info = () => {};
}

// Auto-initialize Eruda in workspace preview environment for immediate console diagnostics
// Eruda debug console: only in AI Studio preview or when manually enabled via localStorage.
// Deliberately excludes 'localhost' to avoid loading in Capacitor native WebView
// (which also resolves to localhost) and in Render production.
const previewConsoleAllowed = (() => {
  if (typeof window === 'undefined') return false;
  try {
    // No developer inspector on customer-facing production by default.
    return localStorage.getItem('wawasan_eruda_enabled') === 'true' || (
      import.meta.env.DEV && (
        window.location.hostname.endsWith('.run.app') ||
        window.location.hostname.includes('aistudio')
      )
    );
  } catch { return false; }
})();
if (previewConsoleAllowed) {
  // Check if window.fetch descriptor allows write/configuration before loading eruda in sandboxed iframes
  const fetchDesc = Object.getOwnPropertyDescriptor(window, 'fetch') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), 'fetch');
  const isFetchWritable = !fetchDesc || fetchDesc.writable || Boolean(fetchDesc.set);

  if (isFetchWritable) {
    import('eruda').then((eruda) => {
      if (!(window as any).eruda) {
        try {
          eruda.default.init();
        } catch {
          // Ignore in restricted sandbox environments
        }
      }
    }).catch(() => {
      // Ignore in restricted sandbox environments
    });
  }
}

// Presentation-only platform marker. It never changes routing, data, or business rules.
// Set before React mounts to avoid a flash between web and native layouts.
if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add('wawasan-native');
}

// A finance office opening its request mail sees that one page at once: no splash, no app around it.
const financeLink = readFinanceLink(window.location.hash);
if (financeLink.isFinanceLink) {
  try {
    // Without a choice of their own, the page speaks the language of the mail that linked to it.
    if (!localStorage.getItem('wawasan_language_choice') && localStorage.getItem('wawasan_language') !== 'bm') {
      localStorage.setItem('wawasan_language_choice', financeLink.lang);
    }
  } catch { /* The page still opens, in the default language. */ }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      {financeLink.isFinanceLink ? (
        <LanguageProvider>
          <FinanceAnswerEntry />
        </LanguageProvider>
      ) : (
        <SettingsProvider>
          <ThemeProvider>
            <LanguageProvider>
              <MotionConfig reducedMotion="user">
                <App />
              </MotionConfig>
            </LanguageProvider>
          </ThemeProvider>
        </SettingsProvider>
      )}
    </ErrorBoundary>
  </React.StrictMode>,
);
