import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminPanel from '@/components/admin/AdminPanel';
import AuthModal from '@/components/auth/AuthModal';
import { ErrorBoundary } from '@/components/system/ErrorBoundary';
import WawasanLoader from '@/components/brand/WawasanLoader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Fingerprint, Lock, Loader2 } from 'lucide-react';
import { triggerNotification, NotificationType } from '@/lib/haptics';
import { useToast } from '@/components/ui/Toast';
import { useLanguage } from '@/context/LanguageContext';
import { useAdminBiometric } from '@/hooks/admin/useAdminBiometric';
import './login-page.css';

export default function AdminPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { language } = useLanguage();

  const [authOpen, setAuthOpen] = useState(false);

  const t = useCallback((en: string, bm: string) => (language === 'bm' ? bm : en), [language]);

  const {
    isAuthenticated,
    adminToken,
    user,
    isInitializing,
    hasAdminBiometrics,
    isCheckingBiometrics,
    isBiometricLoading,
    error,
    authenticateBiometric,
    rehydrateSession,
    logout,
  } = useAdminBiometric({ autoRehydrate: true });

  const handleBiometricUnlock = useCallback(async () => {
    const res = await authenticateBiometric({
      reason: t(
        'Sahkan identiti untuk mengakses panel kawalan admin Restoran Wawasan.',
        'Sahkan identiti untuk mengakses panel kawalan admin Restoran Wawasan.'
      ),
      title: t('Pengesahan biometrik admin', 'Pengesahan biometrik admin'),
    });

    if (res.success) {
      triggerNotification(NotificationType.Success);
      toast({
        title: t('Admin access granted', 'Akses admin diberikan'),
        description: t(
          'Successfully verified Admin biometrics!',
          'Berjaya disahkan dengan biometrik admin!'
        ),
        variant: 'success',
      });
    }
  }, [authenticateBiometric, t, toast]);

  // Standard biometric flow: opening the admin gate on a device with biometrics enabled
  // shows the system prompt once. Cancelling keeps the manual button and password login.
  const autoPromptedRef = useRef(false);
  useEffect(() => {
    if (isAuthenticated) {
      autoPromptedRef.current = false; // re-arm so a later re-lock prompts again
      return;
    }
    if (isInitializing || isCheckingBiometrics || !hasAdminBiometrics || autoPromptedRef.current) return;
    const timer = window.setTimeout(() => {
      if (autoPromptedRef.current || document.visibilityState !== 'visible') return;
      autoPromptedRef.current = true;
      void handleBiometricUnlock();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, isInitializing, isCheckingBiometrics, hasAdminBiometrics, handleBiometricUnlock]);

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-cream dark:bg-background flex flex-col items-center justify-center p-6 space-y-4">
        <WawasanLoader size={80} />
        <p className="text-xs font-semibold text-amber-800 dark:text-amber-400 animate-pulse">
          {t('Verifying admin access...', 'Mengesahkan akses admin...')}
        </p>
      </div>
    );
  }

  if (!isAuthenticated || !adminToken) {
    return (
      <div className="wawasan-login-shell min-h-screen bg-cream dark:bg-background pattern-dots flex flex-col items-center justify-center relative p-4">
        <Card className="panel-surface p-8 max-w-md w-full text-center space-y-6 z-10 shadow-xl rounded-2xl border border-amber-500/20">
          <div className="w-16 h-16 rounded-full bg-amber-500/10 dark:bg-amber-400/10 text-[var(--ui-action-text)] mx-auto flex items-center justify-center border border-amber-500/20 shadow-inner">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl text-deep-forest dark:text-foreground">
              {t('Admin access restricted', 'Akses admin terhad')}
            </h2>
            {error ? (
              <>
                <p className="text-[var(--ui-delete-text)] font-medium text-sm">{error}</p>
                <Button type="button" variant="outline" onClick={() => { void rehydrateSession(); }} className="mt-2 w-full">
                  {t('Try again', 'Cuba lagi')}
                </Button>
              </>
            ) : (
              <p className="text-muted-foreground text-sm">
                {t(
                  'Sign in with an administrator email or Google account.',
                  'Log masuk dengan e-mel atau akaun Google admin.'
                )}
              </p>
            )}
            {user?.email && (
              <p className="text-muted-foreground text-xs" data-testid="admin-gate-current-account">
                {t('Signed in as', 'Log masuk sebagai')} <span className="font-semibold break-all">{user.email}</span>
              </p>
            )}
          </div>
          
          <div className="space-y-3 pt-2">
            {hasAdminBiometrics && !isAuthenticated && (
              <Button
                type="button"
                onClick={handleBiometricUnlock}
                disabled={isBiometricLoading}
                className="w-full h-12 bg-[var(--color-sunshine-cta)] hover:brightness-95 text-[var(--ui-on-action)] flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.96]"
              >
                {isBiometricLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <Fingerprint className="w-5 h-5 text-amber-300" />
                    <span>{t('Unlock with biometrics', 'Buka kunci dengan biometrik')}</span>
                  </>
                )}
              </Button>
            )}

            <Button 
              onClick={() => setAuthOpen(true)} 
              className="w-full bg-[var(--color-sunshine-cta)] text-[var(--ui-on-action)] hover:opacity-90 h-11"
            >
              {t('Sign in', 'Log masuk')}
            </Button>
            {user && (
              <Button onClick={logout} variant="outline" className="w-full h-11">
                {t('Sign out', 'Log keluar')}
              </Button>
            )}

            <Button onClick={() => navigate('/login')} variant="ghost" className="w-full text-muted-foreground">
              {t('Back to main menu', 'Kembali ke menu utama')}
            </Button>
          </div>
        </Card>
        <AuthModal
          isOpen={authOpen}
          onClose={() => setAuthOpen(false)}
          onSuccess={() => { setAuthOpen(false); void rehydrateSession(); }}
          isAdminAuth={true}
          autoPromptBiometric={false}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-background">
      <ErrorBoundary>
        <AdminPanel
          adminToken={adminToken}
          notice={error && (
            <div role="status" className="flex items-center justify-between gap-3 text-sm text-[var(--ui-delete-text)]">
              <span>{error}</span>
              <Button type="button" variant="outline" onClick={() => { void rehydrateSession(); }}>
                {t('Try again', 'Cuba lagi')}
              </Button>
            </div>
          )}
          onLogout={async () => {
            await logout();
            navigate('/login');
          }}
        />
      </ErrorBoundary>
    </div>
  );
}
