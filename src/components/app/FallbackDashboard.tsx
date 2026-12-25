import { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Card } from '@/components/ui/card';
import { invalidateFetchCache } from '@/lib/api';
import { AlertTriangle, User, Shield, Trash2, Home } from 'lucide-react';

interface FallbackDashboardProps {
  onExit: () => void;
}

export default function FallbackDashboard({ onExit }: FallbackDashboardProps) {
  const [stats, setStats] = useState({
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    platform: Capacitor.getPlatform(),
    native: Capacitor.isNativePlatform(),
    width: typeof window !== 'undefined' ? window.innerWidth : 0,
    height: typeof window !== 'undefined' ? window.innerHeight : 0,
  });

  useEffect(() => {
    const handleResize = () => {
      setStats(prev => ({ ...prev, width: window.innerWidth, height: window.innerHeight }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Disposable cache only; offline orders, drafts and account sessions are data.
  const handleClearCache = async () => {
    try {
      invalidateFetchCache();
      if (navigator.onLine && 'caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.filter(name => name.startsWith('wawasan-')).map(name => caches.delete(name)));
      }
      setStatusMsg('Cache sementara dibersihkan. Draf, tempahan luar talian dan sesi dikekalkan.');
    } catch (err) {
      setStatusMsg('Gagal membersihkan cache: ' + String(err));
    }
  };

  const handleLaunchStandard = () => {
    try {
      localStorage.removeItem('wawasan_fallback_ui');
    } catch (err) {
      console.warn('Gagal memadam fallback preferences:', err);
    }
    onExit();
    window.location.reload();
  };

  const handleBypassSession = (role: 'guest' | 'admin') => {
    try {
      if (role === 'guest') {
        sessionStorage.setItem('wawasan_session_started', 'true');
        sessionStorage.setItem('wawasan_guest_allowed', 'true');
        window.location.hash = '#/home';
      } else {
        // Never manufacture a privileged session for the diagnostic shortcut.
        // The Admin route must still request and verify valid credentials.
        window.location.hash = '#/admin';
      }
      window.location.reload();
    } catch (err) {
      setStatusMsg('Gagal menetapkan session: ' + String(err));
    }
  };

  return (
    <div className="min-h-screen bg-cream dark:bg-background p-6 flex flex-col justify-between font-body text-charcoal dark:text-foreground">
      <div className="max-w-md mx-auto w-full space-y-8 pt-8">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 bg-[var(--color-sunshine-cta)]/15 dark:bg-amber-500/10 rounded-2xl flex items-center justify-center mx-auto border border-[var(--color-sunshine-cta)]/30">
            <AlertTriangle className="w-8 h-8 text-[var(--ui-action-text)]" />
          </div>
          <h1 className="text-2xl font-bold text-deep-forest dark:text-foreground tracking-tight uppercase">
            Wawasan <span className="text-[var(--ui-action-text)]">Safe mode</span>
          </h1>
          <p className="microcopy-14-upper text-stone">
            Diagnostic & Fallback Console
          </p>
          {statusMsg && (
            <div className="mt-2 p-3 bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 rounded-xl text-xs font-medium text-center">
              {statusMsg}
            </div>
          )}
        </div>

        <Card className="bg-card dark:bg-background border border-border p-5 rounded-3xl shadow-sm space-y-3">
          <h2 className="microcopy-14-upper font-semibold text-deep-forest dark:text-amber-400">
            Sistem Diagnostik Semasa
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs font-mono">
            <Card variant="outlined" className="bg-cream dark:bg-background p-2.5 rounded-xl border border-border shadow-none">
              <span className="block microcopy-12-upper text-stone font-bold">Status internet</span>
              <span className={stats.online ? "text-emerald-600 font-bold" : "text-tomato-burst font-bold"}>
                {stats.online ? 'ONLINE' : 'OFFLINE'}
              </span>
            </Card>
            <Card variant="outlined" className="bg-cream dark:bg-background p-2.5 rounded-xl border border-border shadow-none">
              <span className="block microcopy-12-upper text-stone font-bold">Platform</span>
              <span className="text-deep-forest dark:text-foreground font-bold uppercase">{stats.platform}</span>
            </Card>
            <Card variant="outlined" className="bg-cream dark:bg-background p-2.5 rounded-xl border border-border shadow-none">
              <span className="block microcopy-12-upper text-stone font-bold">Capacitor native</span>
              <span className="text-deep-forest dark:text-foreground font-bold">{stats.native ? 'YES' : 'NO'}</span>
            </Card>
            <Card variant="outlined" className="bg-cream dark:bg-background p-2.5 rounded-xl border border-border shadow-none">
              <span className="block microcopy-12-upper text-stone font-bold">Dimensi skrin</span>
              <span className="text-deep-forest dark:text-foreground font-bold">{stats.width}x{stats.height}</span>
            </Card>
          </div>
        </Card>

        <div className="space-y-3.5">
          <button
            type="button"
            onClick={() => handleBypassSession('guest')}
            className="touch-target-row w-full min-h-[52px] px-5 bg-card dark:bg-background hover:bg-cream dark:hover:bg-secondary border border-border rounded-xl font-semibold flex items-center justify-between text-left shadow-sm transition-all duration-200"
          >
            <div>
              <span className="block text-sm text-deep-forest dark:text-foreground">Log masuk pelanggan (guest)</span>
              <span className="microcopy-14 text-stone font-medium">Teruskan sebagai tetamu untuk tempahan katering</span>
            </div>
            <User className="w-5 h-5 text-[var(--ui-action-text)]" />
          </button>

          <button
            type="button"
            onClick={() => handleBypassSession('admin')}
            className="touch-target-row w-full min-h-[52px] px-5 bg-card dark:bg-background hover:bg-cream dark:hover:bg-secondary border border-border rounded-xl font-semibold flex items-center justify-between text-left shadow-sm transition-all duration-200"
          >
            <div>
              <span className="block text-sm text-deep-forest dark:text-foreground">Panel admin (admin)</span>
              <span className="microcopy-14 text-stone font-medium">Urus tempahan dan jana invois (RM)</span>
            </div>
            <Shield className="w-5 h-5 text-[var(--ui-action-text)]" />
          </button>

          <div className="grid grid-cols-2 gap-3.5 pt-2">
            <button
              type="button"
              onClick={handleClearCache}
              className="touch-target-row min-h-[44px] py-3.5 px-4 bg-tomato-burst/10 hover:bg-tomato-burst/15 border border-tomato-burst/20 text-tomato-burst font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-all duration-200"
            >
              <Trash2 className="w-4 h-4" />
              Clear Temporary Cache
            </button>

            <button
              type="button"
              onClick={handleLaunchStandard}
              className="btn-cta touch-target-row min-h-[44px] py-3.5 px-4 font-semibold rounded-xl text-xs flex items-center justify-center gap-2 shadow-sm transition-all duration-200"
            >
              <Home className="w-4 h-4" />
              Standard Mode
            </button>
          </div>
        </div>
      </div>

      <div className="text-center microcopy-12-upper text-stone/80 py-4">
        Restoran Wawasan v1.0 • Diagnostic Helper
      </div>
    </div>
  );
}
