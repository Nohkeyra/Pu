import { useCallback } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/components/ui/Toast';
import { googleAuthErrorMessage, isGooglePopupDismissed, signInWithGoogle } from '@/services/googleAuthService';

/**
 * Customer Google sign-in with its messages, shared by the sign-in sheet and the last
 * step of the order form. Resolves to true once signed in; closing Google's own window
 * is a choice, not an error, so it stays silent. Call it straight from the click:
 * browsers only allow the Google window then.
 */
export function useCustomerGoogleSignIn() {
  const { language, t } = useLanguage();
  const { toast } = useToast();

  return useCallback(async (options: { successMessage?: string } = {}): Promise<boolean> => {
    try {
      const { profileReady, isAdmin } = await signInWithGoogle();
      toast({
        title: t('auth_google_success'),
        description: !profileReady
          ? t('auth_google_profile_pending')
          : options.successMessage ?? t(isAdmin ? 'auth_admin_verified' : 'auth_google_ready'),
        variant: profileReady ? 'success' : 'warning',
      });
      return true;
    } catch (error) {
      if (!isGooglePopupDismissed(error)) {
        toast({
          title: t('auth_google_failed'),
          description: googleAuthErrorMessage(error, language, 'signin'),
          variant: 'error',
          duration: 7000,
        });
      }
      return false;
    }
  }, [language, t, toast]);
}
