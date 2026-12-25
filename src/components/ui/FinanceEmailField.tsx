import type { ReactNode } from 'react';
import { BadgeCheck, Ban, Clock3, MailQuestion } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { FINANCE_EMAIL_MAX_LENGTH } from '@/lib/invoiceRecipients';
import type { FinanceEmailState } from '@/lib/financeEmailApproval';
import { cn } from '@/lib/utils';
import { FormError } from './FormError';

const MARKS = {
  accepted: { icon: BadgeCheck, word: 'finance_email_accepted', tone: '!text-[var(--ui-confirmed)]' },
  waiting: { icon: Clock3, word: 'finance_email_waiting', tone: 'text-stone dark:!text-muted-foreground' },
  unanswered: { icon: MailQuestion, word: 'finance_email_unanswered', tone: 'text-stone dark:!text-muted-foreground' },
  declined: { icon: Ban, word: 'finance_email_declined', tone: '!text-[var(--ui-danger)]' },
} as const;

const HINTS: Record<FinanceEmailState, string> = {
  none: 'finance_email_hint_none',
  accepted: 'order_finance_email_hint',
  waiting: 'finance_email_hint_waiting',
  unanswered: 'finance_email_hint_waiting',
  declined: 'finance_email_hint_declined',
};

interface FinanceEmailFieldProps {
  id: string;
  email: string;
  state: FinanceEmailState;
  /** Without it the box only shows the saved address. */
  onChange?: (email: string) => void;
  onBlur?: () => void;
  error?: string;
  className?: string;
  /** For example "Hantar semula", under the box. */
  children?: ReactNode;
}

/**
 * The finance office's address with its answer inside the same box: green edge, tick and word
 * once it accepted (owner, 2026-12-25). The same box in the order form and in the profile.
 */
export function FinanceEmailField({ id, email, state, onChange, onBlur, error, className, children }: FinanceEmailFieldProps) {
  const { t } = useLanguage();
  const mark = state === 'none' ? null : MARKS[state];
  const Icon = mark?.icon;
  const describedBy = `${id}-${error ? 'error' : 'hint'}`;
  return (
    <div className="space-y-1.5">
      <div
        data-finance-state={state}
        className={cn(
          'flex min-h-11 items-center justify-between gap-3 rounded-xl border bg-[var(--ui-surface)] px-4',
          'border-[var(--ui-border)] transition-shadow duration-200 dark:border-white/12',
          'focus-within:border-[var(--color-sunshine-cta)]/50 focus-within:shadow-[0_0_0_4px_var(--color-input-focus-shadow)]',
          state === 'accepted' && 'border-[var(--ui-confirmed)] shadow-[0_0_0_2px_color-mix(in_srgb,var(--ui-confirmed)_35%,transparent),0_0_16px_color-mix(in_srgb,var(--ui-confirmed)_35%,transparent)] dark:border-[var(--ui-confirmed)]',
          error && 'border-tomato-burst shadow-[0_0_0_3px_var(--color-danger-soft)] dark:border-tomato-burst',
          className,
        )}
      >
        {onChange ? (
          <input
            id={id}
            type="email"
            autoComplete="off"
            maxLength={FINANCE_EMAIL_MAX_LENGTH}
            value={email}
            onChange={(event) => onChange(event.target.value)}
            onBlur={onBlur}
            placeholder={t('order_finance_email_placeholder')}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            className="min-h-11 min-w-0 flex-1 truncate !bg-transparent text-sm font-medium text-deep-forest outline-none placeholder:text-stone/80 dark:text-[var(--ui-legacy-white)] dark:placeholder:text-stone-300/70"
          />
        ) : (
          <p id={id} aria-describedby={describedBy} className="min-w-0 flex-1 break-all py-2.5 text-sm font-semibold text-deep-forest dark:text-foreground">
            {email || '—'}
          </p>
        )}
        {mark && Icon && (
          <span className={cn('inline-flex shrink-0 items-center gap-1 text-xs font-bold', mark.tone)}>
            <Icon className="h-4 w-4" aria-hidden />
            {t(mark.word)}
          </span>
        )}
      </div>
      {error
        ? <FormError id={describedBy} message={error} />
        : <p id={describedBy} className="text-xs text-stone dark:text-muted-foreground">{t(HINTS[state])}</p>}
      {children}
    </div>
  );
}
