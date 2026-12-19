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
    logout,
  } = useAdminBiometric({ autoRehydrate: true });

  const handleBiometricUnlock = useCallback(async () => {
    const res = await authenticateBiometric({
      reason: t(
        'Sahkan identiti untuk mengakses panel kawalan admin Restoran Wawasan.',
        'Sahkan identiti untuk mengakses panel kawalan admin Restoran Wawasan.'
      ),
      title: t('Pengesahan Biometrik Admin', 'Pengesahan Biometrik Admin'),
    });

    if (res.success) {
      triggerNotification(NotificationType.Success);
      toast({
        title: t('Admin Access Granted', 'Akses Admin Diberikan'),
        description: t(
          'Successfully verified Admin biometrics!',
          'Berjaya disahkan dengan Biometrik Admin!'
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
        <p className="text-xs font-semibold tracking-widest text-amber-800 dark:text-amber-400 uppercase animate-pulse">
          {t('Verifying Admin Access...', 'Mengesahkan Akses Pentadbir...')}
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
            <h2 className="text-2xl font-artistic text-deep-forest dark:text-foreground">
              {t('Admin Access Restricted', 'Akses Pentadbir Terhad')}
            </h2>
            {error ? (
              <p className="text-red-600 dark:text-red-400 font-medium text-sm">{error}</p>
            ) : (
              <p className="text-muted-foreground text-sm">
                {t(
                  'Sign in with an administrator email or Google account.',
                  'Log masuk dengan e-mel atau akaun Google pentadbir.'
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
                className="w-full h-12 bg-[var(--color-sunshine-cta)] hover:brightness-95 text-[var(--ui-on-action)] font-medium flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.96]"
              >
                {isBiometricLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <Fingerprint className="w-5 h-5 text-amber-300" />
                    <span>{t('Unlock with Biometrics', 'Buka Kunci dengan Biometrik')}</span>
                  </>
                )}
              </Button>
            )}

            <Button 
              onClick={() => setAuthOpen(true)} 
              className="w-full bg-[var(--color-sunshine-cta)] text-[var(--ui-on-action)] hover:opacity-90 font-medium h-11"
            >
              {t('Sign In', 'Log Masuk')}
            </Button>
            {user && (
              <Button onClick={logout} variant="outline" className="w-full h-11">
                {t('Sign Out', 'Log Keluar')}
              </Button>
            )}

            <Button onClick={() => navigate('/login')} variant="ghost" className="w-full text-muted-foreground">
              {t('Back to Main Menu', 'Kembali ke Menu Utama')}
            </Button>
          </div>
        </Card>
        <AuthModal
          isOpen={authOpen}
          onClose={() => setAuthOpen(false)}
          onSuccess={() => setAuthOpen(false)}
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
          onLogout={async () => {
            await logout();
            navigate('/login');
          }}
        />
      </ErrorBoundary>
    </div>
  );
}
