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

export default function AdminPaymentAdviceTab({ adminToken }: { adminToken?: string }) {
  const { language } = useLanguage();
  const isBM = language === 'bm';
  const [messages, setMessages] = useState<AdviceMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMessages = useCallback(async () => {
    if (!adminToken) {
      setError(isBM ? 'Sesi admin tidak tersedia.' : 'Admin session is unavailable.');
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
      if (!response.ok) throw new Error(response.status === 401 ? 'unauthorized' : 'request_failed');
      const data = await response.json() as { messages?: AdviceMessage[] };
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch (err) {
      setError(err instanceof Error && err.message === 'unauthorized'
        ? (isBM ? 'Sesi tamat. Sila log masuk semula.' : 'Session expired. Please sign in again.')
        : (isBM ? 'Tidak dapat memuatkan rekod pemantauan.' : 'Unable to load monitoring records.'));
    } finally {
      setLoading(false);
    }
  }, [adminToken, isBM]);

  useEffect(() => { void loadMessages(); }, [loadMessages]);

  const dateLabel = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString(isBM ? 'ms-MY' : 'en-MY', { dateStyle: 'medium', timeStyle: 'short' });
  };

  return (
    <section className="space-y-4" aria-labelledby="payment-advice-heading">
      <div className="admin-overview-panel flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-300">
            <ShieldCheck size={21} aria-hidden="true" />
          </span>
          <div>
            <h2 id="payment-advice-heading" className="font-bold">{isBM ? 'Pemantauan Payment Advice' : 'Payment Advice Monitor'}</h2>
            <p className="text-sm opacity-75">{isBM ? 'Rekod notifikasi e-mel sahaja. Bukan pengesahan transaksi.' : 'Email notification records only. Not transaction verification.'}</p>
          </div>
        </div>
        <button type="button" className="admin-text-button inline-flex items-center gap-2" onClick={() => { void loadMessages(); }} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          {isBM ? 'Muat semula' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-4 text-sm flex items-center gap-2">
          <AlertTriangle size={18} aria-hidden="true" /> {error}
        </div>
      )}

      {!error && !loading && messages.length === 0 && (
        <div className="admin-overview-panel py-10 text-center">
          <Mail size={30} className="mx-auto mb-3 opacity-50" aria-hidden="true" />
          <h3 className="font-bold">{isBM ? 'Belum ada e-mel direkodkan' : 'No emails recorded yet'}</h3>
          <p className="mt-1 text-sm opacity-70">{isBM ? 'Rekod akan muncul selepas Gmail menghantar notifikasi ke webhook.' : 'Records will appear after Gmail forwards a notification to the webhook.'}</p>
        </div>
      )}

      <div className="space-y-3" aria-live="polite">
        {messages.map((message) => (
          <article key={message.id} className="admin-overview-panel space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="font-bold break-words">{message.subject || (isBM ? '(Tiada subjek)' : '(No subject)')}</h3>
              <span className="rounded-full bg-emerald-600/10 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {isBM ? 'Direkodkan' : 'Recorded'}
              </span>
            </div>
            <p className="text-sm opacity-75 break-all">{message.from}</p>
            <p className="text-xs opacity-65">{dateLabel(message.receivedAt)}</p>
            {message.excerpt && <p className="text-sm leading-relaxed break-words">{message.excerpt}</p>}
          </article>
        ))}
      </div>

      {loading && <p className="text-sm opacity-70" role="status">{isBM ? 'Memuatkan rekod…' : 'Loading records…'}</p>}
      <p className="text-xs opacity-65">{isBM
        ? 'Pengesahan penerimaan wang kekal dibuat secara manual oleh pemilik. Sistem ini tidak mengubah status pesanan.'
        : 'The owner must verify receipt of funds manually. This monitor never changes order payment status.'}</p>
    </section>
  );
}
