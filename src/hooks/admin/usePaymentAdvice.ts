import { useCallback, useEffect, useState } from 'react';
import { getApiUrl } from '@/lib/api';
import { isUnreviewedAdvice, type PaymentAdviceStatus } from '@/lib/paymentAdvice';

export interface PaymentAdviceMessage {
  id: string;
  subject: string;
  from: string;
  receivedAt: string;
  excerpt: string;
  status: PaymentAdviceStatus | string;
  reviewReason: string;
  /** Every RW number the email names, including any left unpaid. */
  invoiceNumbers?: string[];
  matchedInvoices: string[];
  matchedOrderIds: string[];
}

export type PaymentAdviceLoadError = '' | 'admin_advice_no_session' | 'admin_advice_session_expired' | 'admin_advice_load_failed';

/** Loads the Payment Advice inbox for the admin, marks entries reviewed and deletes them. */
export function usePaymentAdvice(adminToken?: string) {
  const [messages, setMessages] = useState<PaymentAdviceMessage[]>([]);
  const [loading, setLoading] = useState(Boolean(adminToken));
  const [error, setError] = useState<PaymentAdviceLoadError>('');
  const [reviewingId, setReviewingId] = useState('');

  const reload = useCallback(async () => {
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
      const data = await response.json() as { messages?: PaymentAdviceMessage[] };
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch {
      setError('admin_advice_load_failed');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => { void reload(); }, [reload]);

  const markReviewed = useCallback(async (id: string): Promise<boolean> => {
    if (!adminToken || reviewingId) return false;
    setReviewingId(id);
    try {
      const response = await fetch(getApiUrl(`/api/payments/advice/${encodeURIComponent(id)}/review`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!response.ok) return false;
      setMessages((current) => current.map((message) => (message.id === id ? { ...message, status: 'reviewed' } : message)));
      return true;
    } catch {
      return false;
    } finally {
      setReviewingId('');
    }
  }, [adminToken, reviewingId]);

  const remove = useCallback(async (id: string): Promise<boolean> => {
    if (!adminToken) return false;
    try {
      const response = await fetch(getApiUrl(`/api/payments/advice/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!response.ok) return false;
      setMessages((current) => current.filter((message) => message.id !== id));
      return true;
    } catch {
      return false;
    }
  }, [adminToken]);

  const unreviewedCount = messages.filter((message) => isUnreviewedAdvice(message.status)).length;

  return { messages, loading, error, reviewingId, unreviewedCount, reload, markReviewed, remove };
}

export type PaymentAdviceState = ReturnType<typeof usePaymentAdvice>;
