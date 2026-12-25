import { Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GoogleAuthButton } from '@/components/auth/GoogleAuthButton';

interface OrderSignInPanelProps {
  googleBusy: boolean;
  onGoogleSignIn: () => void;
  onEmailSignIn: () => void;
  t: (key: string) => string;
}

/**
 * What a guest sees where the Submit button will be. The server only accepts an order from
 * an account with a verified e-mail, so this says it plainly and puts the shortest way
 * first: Google is one tap and its e-mail is already verified.
 */
export function OrderSignInPanel({ googleBusy, onGoogleSignIn, onEmailSignIn, t }: OrderSignInPanelProps) {
  return (
    <section className="customer-order-signin" aria-labelledby="order-sign-in-title" data-tour="step4-sign-in">
      <h3 id="order-sign-in-title">{t('order_sign_in_title')}</h3>
      <p>{t('order_sign_in_reason')}</p>
      <GoogleAuthButton prominent label={t('auth_google_continue')} busy={googleBusy} onClick={onGoogleSignIn} />
      <Button type="button" variant="ghost" className="customer-order-signin-email" disabled={googleBusy} onClick={onEmailSignIn}>
        <Mail className="h-4 w-4" aria-hidden="true" />
        {t('order_sign_in_email')}
      </Button>
    </section>
  );
}
