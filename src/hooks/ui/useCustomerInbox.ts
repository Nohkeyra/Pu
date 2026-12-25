import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { getApiUrl } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';

export interface InboxMessage {
  id: string;
  orderId: string;
  status: string;
  title: string;
  body: string;
  at: string;
  /** Only with the status `message`, the restaurant's own words: the order they are about. */
  orderNo?: string;
  unread: boolean;
}

/**
 * The signed-in customer's messages from the server (`/api/inbox`, shared with PakHub).
 * Loaded when the screen opens, when the app comes back, and when a notification arrives.
 */
export function useCustomerInbox() {
  const { language } = useLanguage();
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [unread, setUnread] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  const load = useCallback(async (signal?: AbortSignal) => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const response = await fetch(getApiUrl(`/api/inbox?lang=${language}`), {
        headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: 'no-store', signal,
      });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.messages)) throw new Error(`HTTP ${response.status}`);
      setMessages(data.messages);
      setUnread(Number(data.unread) || 0);
      setState('ready');
    } catch (error) {
      if (signal?.aborted) return;
      console.warn('Inbox could not be loaded:', error);
      // Messages already on the screen stay; only an empty screen says that loading failed.
      setState((current) => (current === 'ready' ? current : 'failed'));
    }
  }, [language]);

  useEffect(() => {
    const controller = new AbortController();
    const reload = () => void load(controller.signal);
    const stop = onAuthStateChanged(auth, (user) => {
      if (user) reload();
      else { setMessages([]); setUnread(0); setState('loading'); }
    });
    window.addEventListener('wawasan_app_resumed', reload);
    window.addEventListener('wawasan:push_received', reload);
    return () => {
      controller.abort();
      stop();
      window.removeEventListener('wawasan_app_resumed', reload);
      window.removeEventListener('wawasan:push_received', reload);
    };
  }, [load]);

  /** Opening the inbox reads it. The "new" marks stay on the list until the next load. */
  const markRead = useCallback(async () => {
    const user = auth.currentUser;
    if (!user || unread === 0) return;
    setUnread(0);
    try {
      await fetch(getApiUrl('/api/inbox/read'), {
        method: 'POST', headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      });
    } catch (error) {
      console.warn('Inbox could not be marked as read:', error);
    }
  }, [unread]);

  return { messages, unread, state, reload: load, markRead };
}
