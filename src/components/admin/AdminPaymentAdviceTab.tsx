import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/components/ui/Toast';
import { isUnreviewedAdvice } from '@/lib/paymentAdvice';
import type { PaymentAdviceMessage, PaymentAdviceState } from '@/hooks/admin/usePaymentAdvice';
import { Mail, RefreshCw, ShieldCheck, AlertTriangle, Check } from 'lucide-react';

const REASON_KEYS: Record<string, string> = {
  sender_not_allowed: 'admin_advice_reason_sender',
  no_invoice_number: 'admin_advice_reason_no_number',
  no_matching_order: 'admin_advice_reason_no_order',
  not_payment_advice: 'admin_advice_reason_not_advice',
  amount_mismatch: 'admin_advice_reason_amount',
  partly_matched: 'admin_advice_reason_partly',
};

function adviceTone(message: PaymentAdviceMessage): 'success' | 'pending' | 'neutral' {
  if (message.status === 'matched') return 'success';
  return isUnreviewedAdvice(message.status) ? 'pending' : 'neutral';
}

// The page title and description come from AdminPanel's page heading; this view
// renders only the monitor content so the heading is not duplicated.
export default function AdminPaymentAdviceTab({ advice }: { advice: PaymentAdviceState }) {
  const { language, t } = useLanguage();
  const { toast } = useToast();
  const { messages, loading, error, reviewingId, reload, markReviewed } = advice;

  const dateLabel = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleString(language === 'bm' ? 'ms-MY' : 'en-MY', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' });
  };

  const statusLabel = (message: PaymentAdviceMessage) => {
    if (message.status === 'matched') return t('admin_advice_status_matched');
    if (message.status === 'reviewed') return t('admin_advice_status_reviewed');
    return t('admin_advice_status_needs_review');
  };

  const handleReview = async (id: string) => {
    const ok = await markReviewed(id);
    if (!ok) toast({ title: t('error'), description: t('admin_advice_review_failed'), variant: 'error' });
  };

  return (
    <section className="space-y-4">
      <div className="admin-overview-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <ShieldCheck size={21} className="shrink-0 text-[color:var(--ui-success)]" aria-hidden="true" />
          <p className="text-sm opacity-75">{t('admin_advice_note')}</p>
        </div>
        <button type="button" className="admin-text-button inline-flex items-center gap-2" onClick={() => { void reload(); }} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          {t('admin_advice_reload')}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[color:var(--ui-danger)] p-4 text-sm flex items-center gap-2">
          <AlertTriangle size={18} aria-hidden="true" /> {t(error)}
        </div>
      )}

      {!error && !loading && messages.length === 0 && (
        <div className="admin-overview-panel px-4 py-10 text-center">
          <Mail size={30} className="mx-auto mb-3 opacity-50" aria-hidden="true" />
          <h2 className="font-bold">{t('admin_advice_empty_title')}</h2>
          <p className="mt-1 text-sm opacity-70">{t('admin_advice_empty_body')}</p>
        </div>
      )}

      <div className="space-y-3" aria-live="polite">
        {messages.map((message) => {
          const unreviewed = isUnreviewedAdvice(message.status);
          const reasonKey = REASON_KEYS[message.reviewReason];
          return (
            <article key={message.id} className="admin-overview-panel space-y-2 p-4" data-advice-status={message.status}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-bold break-words">{message.subject || t('admin_advice_no_subject')}</h2>
                <span className="admin-advice-pill" data-tone={adviceTone(message)}>{statusLabel(message)}</span>
              </div>
              <p className="text-sm opacity-75 break-all">{message.from}</p>
              <p className="text-xs opacity-75">{dateLabel(message.receivedAt)}</p>
              {message.matchedInvoices.length > 0 && (
                <p className="text-sm font-semibold">{t('admin_advice_matched_invoices')}: {message.matchedInvoices.join(', ')}</p>
              )}
              {unreviewed && (message.invoiceNumbers?.length ?? 0) > 0 && (
                <p className="text-sm">{t('admin_advice_named_invoices')}: {message.invoiceNumbers!.join(', ')}</p>
              )}
              {unreviewed && reasonKey && <p className="text-sm">{t(reasonKey)}</p>}
              {message.excerpt && <p className="text-sm leading-relaxed break-words">{message.excerpt}</p>}
              {unreviewed && (
                <button
                  type="button"
                  className="admin-text-button inline-flex items-center gap-2"
                  onClick={() => { void handleReview(message.id); }}
                  disabled={Boolean(reviewingId)}
                >
                  <Check size={16} aria-hidden="true" />
                  {reviewingId === message.id ? t('admin_advice_reviewing') : t('admin_advice_mark_reviewed')}
                </button>
              )}
            </article>
          );
        })}
      </div>

      {loading && <p className="text-sm opacity-70" role="status">{t('admin_advice_loading')}</p>}
      <p className="text-xs opacity-75">{t('admin_advice_manual_check')}</p>
    </section>
  );
}
