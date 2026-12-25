import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';
import {
  EmailCodeError,
  forgetEmailCodeRequest,
  pendingEmailCodeRequest,
  requestEmailCode,
  signInWithEmailCode,
  type EmailCodeRequest,
} from '@/services/emailCodeService';
import { NotificationType, triggerNotification } from '@/lib/haptics';

interface EmailCodeFormProps {
  /** The account being verified. Its address cannot be changed and the code is sent at once. */
  fixedEmail?: string;
  email?: string;
  onEmailChange?: (email: string) => void;
  onSignedIn: () => void;
  onStageChange?: (stage: 'email' | 'code') => void;
}

const FIELD = 'w-full border border-border bg-background text-foreground placeholder:text-muted-foreground focus:border-kiwi/60 focus:ring-1 focus:ring-kiwi/40 outline-none rounded-lg transition-colors duration-200';
const LINK = 'inline-flex min-h-11 items-center px-1 text-sm font-semibold text-[var(--ui-action-text)] hover:underline disabled:cursor-default disabled:text-muted-foreground disabled:no-underline';
const onlyDigits = (value: string) => value.replace(/\D/g, '').slice(0, 6);

/**
 * E-mail, then a six-digit code: no password. One plain field for the code, not six boxes,
 * so pasting, autofill and screen readers work (GOV.UK security code pattern).
 */
export function EmailCodeForm({ fixedEmail, email = '', onEmailChange, onSignedIn, onStageChange }: EmailCodeFormProps) {
  const { language, t } = useLanguage();
  const id = useId();
  const [request, setRequest] = useState<EmailCodeRequest | null>(() => {
    const pending = pendingEmailCodeRequest();
    return pending && (!fixedEmail || pending.email === fixedEmail.toLowerCase()) ? pending : null;
  });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  // The first complete code is sent by itself; after a wrong one the customer decides.
  const autoSubmittedFor = useRef('');
  const stage = request ? 'code' : 'email';

  useEffect(() => { onStageChange?.(stage); }, [onStageChange, stage]);
  useEffect(() => { if (stage === 'code') codeRef.current?.focus(); }, [stage, request?.requestId]);

  useEffect(() => {
    if (!request) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((request.resendAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [request]);

  const explain = useCallback((reason: unknown): string => {
    const known = reason instanceof EmailCodeError ? reason : null;
    if (known?.code === 'CODE_INVALID') {
      return `${t('email_code_wrong')} ${known.attemptsLeft === 1 ? t('email_code_last_try') : t('email_code_tries_left').replace('{n}', String(known.attemptsLeft ?? ''))}`;
    }
    switch (known?.code) {
      case 'INVALID_EMAIL': return t('email_code_bad_email');
      case 'TOO_MANY_REQUESTS': return t('email_code_too_many');
      case 'CODE_EXPIRED': return t('email_code_expired');
      case 'USE_PASSWORD': return t('email_code_use_password');
      case 'ACCOUNT_BLOCKED': return t('email_code_blocked');
      case 'OFFLINE': return t('email_code_offline');
      default: return t('email_code_unavailable');
    }
  }, [t]);

  const run = useCallback(async (work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (reason) {
      triggerNotification(NotificationType.Error);
      setError(explain(reason));
      codeRef.current?.select();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [explain]);

  const address = fixedEmail ?? email;
  const send = useCallback(() => run(async () => {
    const next = await requestEmailCode(request?.email ?? address, language);
    setCode('');
    setRequest(next);
  }), [address, language, request?.email, run]);

  // Verifying an account that is already signed in: there is nothing to type first.
  const sentForFixed = useRef(false);
  useEffect(() => {
    if (!fixedEmail || request || sentForFixed.current) return;
    sentForFixed.current = true;
    void send();
  }, [fixedEmail, request, send]);

  const verify = (value: string) => run(async () => {
    if (!request) return;
    if (value.length !== 6) {
      setError(t('email_code_six_digits'));
      return;
    }
    await signInWithEmailCode(request, value);
    triggerNotification(NotificationType.Success);
    onSignedIn();
  });

  const changeEmail = () => {
    forgetEmailCodeRequest();
    setRequest(null);
    setCode('');
    setError('');
  };

  const alert = error && <p id={`${id}-error`} role="alert" className="text-sm font-medium text-[var(--ui-danger)]">{error}</p>;

  if (!request) {
    return (
      <form
        noValidate
        className="space-y-4 font-sans text-foreground"
        onSubmit={(event) => {
          event.preventDefault();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.trim())) { setError(t('email_code_bad_email')); return; }
          void send();
        }}
      >
        {!fixedEmail && (
          <div className="space-y-1">
            <label htmlFor="auth-code-email" className="microcopy-12-upper font-bold uppercase tracking-wider text-muted-foreground">
              {t('email_code_address')}
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                id="auth-code-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(event) => { onEmailChange?.(event.target.value); if (error) setError(''); }}
                placeholder={t('email_code_address_example')}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `${id}-error` : undefined}
                className={`${FIELD} h-12 pl-10 pr-4 text-base`}
              />
            </div>
          </div>
        )}
        {alert}
        <Button type="submit" variant="primary" size="lg" isLoading={busy} className="w-full font-semibold">
          {t('email_code_send')}
          <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    );
  }

  return (
    <form
      noValidate
      className="space-y-4 font-sans text-foreground"
      onSubmit={(event) => { event.preventDefault(); void verify(code); }}
    >
      <p className="text-sm leading-relaxed text-muted-foreground" role="status">
        {t('email_code_sent_to')} <strong className="[overflow-wrap:anywhere] text-foreground">{request.email}</strong>. {t('email_code_valid')}
      </p>
      <div className="space-y-2">
        <label htmlFor="auth-code" className="microcopy-12-upper font-bold uppercase tracking-wider text-muted-foreground">
          {t('email_code_label')}
        </label>
        <input
          ref={codeRef}
          id="auth-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => {
            const next = onlyDigits(event.target.value);
            setCode(next);
            if (error) setError('');
            if (next.length === 6 && autoSubmittedFor.current !== request.requestId) {
              autoSubmittedFor.current = request.requestId;
              void verify(next);
            }
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : `${id}-hint`}
          className={`${FIELD} h-14 px-4 text-center font-mono text-2xl font-bold tracking-[0.3em]`}
        />
      </div>
      {alert || <p id={`${id}-hint`} className="text-xs text-muted-foreground">{t('email_code_spam_hint')}</p>}
      <Button type="submit" variant="primary" size="lg" isLoading={busy} className="w-full font-semibold">
        {t(fixedEmail ? 'email_code_verify' : 'email_code_sign_in')}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <button type="button" className={LINK} disabled={busy || secondsLeft > 0} onClick={() => { void send(); }}>
          {t('email_code_resend')}{secondsLeft > 0 ? ` (${secondsLeft})` : ''}
        </button>
        {!fixedEmail && (
          <button type="button" className={LINK} disabled={busy} onClick={changeEmail}>{t('email_code_change_email')}</button>
        )}
      </div>
    </form>
  );
}
