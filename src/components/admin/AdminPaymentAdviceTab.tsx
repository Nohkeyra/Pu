import { useCallback, useEffect, useState } from 'react';
import { getApiUrl } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { Mail, RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react';

interface AdviceMessage {
  id: string;
  subject: string;
  from: string;
  receivedAt: string;
  excerpt: string;
  status: string;
}

type LoadError = '' | 'admin_advice_no_session' | 'admin_advice_session_expired' | 'admin_advice_load_failed';

// The page title and description come from AdminPanel's page heading; this view
// renders only the monitor content so the heading is not duplicated.
export default function AdminPaymentAdviceTab({ adminToken }: { adminToken?: string }) {
  const { language, t } = useLanguage();
  const [messages, setMessages] = useState<AdviceMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError>('');

  const loadMessages = useCallback(async () => {
    if (!adminToken) {
      setError('admin_advice_no_session');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await fetch(getApiUrl('/api/payments/advice'), {
        headers: { Authorization: `Bearer ${adminToken}` },
        cache: 'no-store',
      });
      if (!response.ok) {
        setError(response.status === 401 ? 'admin_advice_session_expired' : 'admin_advice_load_failed');
        return;
      }
      const data = await response.json() as { messages?: AdviceMessage[] };
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch {
      setError('admin_advice_load_failed');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => { void loadMessages(); }, [loadMessages]);

  const dateLabel = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleString(language === 'bm' ? 'ms-MY' : 'en-MY', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' });
  };

  return (
    <section className="space-y-4">
      <div className="admin-overview-panel flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-300">
            <ShieldCheck size={21} aria-hidden="true" />
          </span>
          <p className="text-sm opacity-75">{t('admin_advice_note')}</p>
        </div>
        <button type="button" className="admin-text-button inline-flex items-center gap-2" onClick={() => { void loadMessages(); }} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          {t('admin_advice_reload')}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-4 text-sm flex items-center gap-2">
          <AlertTriangle size={18} aria-hidden="true" /> {t(error)}
        </div>
      )}

      {!error && !loading && messages.length === 0 && (
        <div className="admin-overview-panel py-10 text-center">
          <Mail size={30} className="mx-auto mb-3 opacity-50" aria-hidden="true" />
          <h2 className="font-bold">{t('admin_advice_empty_title')}</h2>
          <p className="mt-1 text-sm opacity-70">{t('admin_advice_empty_body')}</p>
        </div>
      )}

      <div className="space-y-3" aria-live="polite">
        {messages.map((message) => (
          <article key={message.id} className="admin-overview-panel space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="font-bold break-words">{message.subject || t('admin_advice_no_subject')}</h2>
              <span className="rounded-full bg-emerald-600/10 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {t('admin_advice_recorded')}
              </span>
            </div>
            <p className="text-sm opacity-75 break-all">{message.from}</p>
            <p className="text-xs opacity-65">{dateLabel(message.receivedAt)}</p>
            {message.excerpt && <p className="text-sm leading-relaxed break-words">{message.excerpt}</p>}
          </article>
        ))}
      </div>

      {loading && <p className="text-sm opacity-70" role="status">{t('admin_advice_loading')}</p>}
      <p className="text-xs opacity-65">{t('admin_advice_manual_check')}</p>
    </section>
  );
}
