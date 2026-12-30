import { useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { formatMoment } from '@/lib/dateUtils';
import { useToast } from '@/components/ui/Toast';
import { isUnreviewedAdvice } from '@/lib/paymentAdvice';
import type { PaymentAdviceMessage, PaymentAdviceState } from '@/hooks/admin/usePaymentAdvice';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertTriangle, Check, Mail, RefreshCw, Trash2 } from 'lucide-react';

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

// The page title comes from AdminPanel's page heading. The rules behind the
// matching sit in one fold at the end; each email says only what happened to it.
export default function AdminPaymentAdviceTab({ advice }: { advice: PaymentAdviceState }) {
  const { language, t } = useLanguage();
  const { toast } = useToast();
  const { messages, loading, error, reviewingId, reload, markReviewed, remove } = advice;
  const [toDelete, setToDelete] = useState<PaymentAdviceMessage | null>(null);
  const [deleting, setDeleting] = useState(false);

  const dateLabel = (value: string) => formatMoment(value, language, value);

  const statusLabel = (message: PaymentAdviceMessage) => {
    if (message.status === 'matched') return t('admin_advice_status_matched');
    if (message.status === 'reviewed') return t('admin_advice_status_reviewed');
    return t('admin_advice_status_needs_review');
  };

  const handleReview = async (id: string) => {
    const ok = await markReviewed(id);
    if (!ok) toast({ title: t('error'), description: t('admin_advice_review_failed'), variant: 'error' });
  };

  const handleDelete = async () => {
    if (!toDelete || deleting) return;
    setDeleting(true);
    const ok = await remove(toDelete.id);
    setDeleting(false);
    setToDelete(null);
    if (!ok) toast({ title: t('error'), description: t('admin_advice_delete_failed'), variant: 'error' });
  };

  return (
    <section className="space-y-3">
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-[color:var(--ui-danger)] p-4 text-sm">
          <AlertTriangle size={18} aria-hidden="true" /> {t(error)}
        </div>
      )}

      {!error && !loading && messages.length === 0 && (
        <div className="admin-overview-panel px-4 py-10 text-center">
          <Mail size={28} className="mx-auto mb-3 text-[color:var(--ui-muted)]" aria-hidden="true" />
          <h2 className="font-semibold">{t('admin_advice_empty_title')}</h2>
          <p className="mt-1 text-sm text-[color:var(--ui-muted)]">{t('admin_advice_empty_body')}</p>
        </div>
      )}

      {messages.length > 0 && (
        <div className="admin-rows" aria-live="polite">
          {messages.map((message) => {
            const unreviewed = isUnreviewedAdvice(message.status);
            const reasonKey = REASON_KEYS[message.reviewReason];
            const named = message.invoiceNumbers ?? [];
            return (
              <article key={message.id} className="admin-advice" data-advice-status={message.status}>
                <header>
                  <h2>{message.subject || t('admin_advice_no_subject')}</h2>
                  <span className="admin-advice-state" data-tone={adviceTone(message)}>{statusLabel(message)}</span>
                </header>
                <p className="admin-advice-meta">{message.from} · {dateLabel(message.receivedAt)}</p>
                {message.matchedInvoices.length > 0 && (
                  <p><strong>{message.matchedInvoices.join(', ')}</strong> {t('admin_advice_matched_invoices')}</p>
                )}
                {unreviewed && reasonKey && <p>{t(reasonKey)}</p>}
                {(message.excerpt || (unreviewed && named.length > 0)) && (
                  <details className="admin-fold">
                    <summary>{t('admin_advice_email')}</summary>
                    {message.excerpt && <p>{message.excerpt}</p>}
                    {unreviewed && named.length > 0 && <p>{t('admin_advice_named_invoices')}: {named.join(', ')}</p>}
                  </details>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {unreviewed ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="compact"
                      onClick={() => { void handleReview(message.id); }}
                      disabled={Boolean(reviewingId)}
                    >
                      <Check size={16} aria-hidden="true" />
                      {reviewingId === message.id ? t('admin_advice_reviewing') : t('admin_advice_mark_reviewed')}
                    </Button>
                  ) : <span />}
                  <button type="button" className="admin-text-button text-[color:var(--ui-delete-text)]" onClick={() => setToDelete(message)}>
                    <Trash2 size={16} aria-hidden="true" />
                    {t('admin_advice_delete')}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {loading && <p className="text-sm text-[color:var(--ui-muted)]" role="status">{t('admin_advice_loading')}</p>}

      <div className="flex flex-wrap items-start justify-between gap-x-3">
        <details className="admin-fold min-w-0 flex-[1_1_12rem]">
          <summary>{t('admin_advice_how')}</summary>
          <p>{t('admin_advice_note')}</p>
          <p>{t('admin_advice_manual_check')}</p>
        </details>
        <button type="button" className="admin-text-button" onClick={() => { void reload(); }} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          {t('admin_advice_reload')}
        </button>
      </div>

      <Dialog open={Boolean(toDelete)} onOpenChange={(open) => { if (!open && !deleting) setToDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('admin_advice_delete_title')}</DialogTitle>
            <DialogDescription>
              <span className="block font-semibold break-words">{toDelete?.subject || t('admin_advice_no_subject')}</span>
              {t('admin_advice_delete_body')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setToDelete(null)} disabled={deleting}>{t('cancel')}</Button>
            <Button type="button" variant="destructive" onClick={() => { void handleDelete(); }} isLoading={deleting}>
              {t('admin_advice_delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
