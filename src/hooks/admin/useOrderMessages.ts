import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiUrl } from '@/lib/api';
import type { OrderMessage } from '@/lib/orderMessages';

interface Recipient { name: string; company: string; hasAppAccount: boolean }
export type SendProblem = 'uncertain' | 'no_account' | 'too_many' | 'refused';

/**
 * Words not sent yet, per order, while the app is open: closing the dialog loses nothing. The key
 * stays with the words, so sending them again after a lost answer cannot reach the customer twice.
 */
const drafts = new Map<string, { text: string; key: string }>();
const newDraft = (text: string) => ({ text, key: crypto.randomUUID() });

export function useOrderMessages(orderId: string, authHeaders: () => HeadersInit) {
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [messages, setMessages] = useState<OrderMessage[]>([]);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState(() => drafts.get(orderId) ?? newDraft(''));
  const [sending, setSending] = useState(false);
  const isSending = useRef(false);
  const headers = useRef(authHeaders);
  useEffect(() => { headers.current = authHeaders; }, [authHeaders]);
  const url = getApiUrl(`/api/admin/orders/${encodeURIComponent(orderId)}/messages`);

  const load = useCallback(async (signal?: AbortSignal) => {
    setFailed(false);
    try {
      const response = await fetch(url, { headers: headers.current(), cache: 'no-store', signal });
      const data = await response.json();
      if (!response.ok || !data.recipient || !Array.isArray(data.messages)) throw new Error(`HTTP ${response.status}`);
      setRecipient(data.recipient);
      setMessages(data.messages);
    } catch {
      if (!signal?.aborted) setFailed(true);
    }
  }, [url]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const write = (text: string) => {
    const next = newDraft(text);
    if (text) drafts.set(orderId, next); else drafts.delete(orderId);
    setDraft(next);
  };

  /** The message that went out, or why it did not. Null while another one is on its way. */
  const send = async (): Promise<OrderMessage | SendProblem | null> => {
    if (isSending.current) return null;
    isSending.current = true;
    setSending(true);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers.current() },
        body: JSON.stringify({ text: draft.text, idempotencyKey: draft.key }),
        signal: AbortSignal.timeout(30_000),
      });
      const data = await response.json();
      if (response.ok && data.message) {
        const sent = data.message as OrderMessage;
        setMessages((known) => [sent, ...known.filter((message) => message.id !== sent.id)]);
        write('');
        return sent;
      }
      if (data.code === 'NO_APP_ACCOUNT') {
        setRecipient((known) => known && { ...known, hasAppAccount: false });
        return 'no_account';
      }
      if (response.status === 429) return 'too_many';
      return response.status >= 500 ? 'uncertain' : 'refused';
    } catch {
      return 'uncertain';
    } finally {
      isSending.current = false;
      setSending(false);
    }
  };

  return { recipient, messages, failed, reload: load, text: draft.text, write, send, sending };
}
