import { useCallback, useEffect, useState } from 'react';
import { getApiUrl } from '@/lib/api';
import { clientBillingKey, type BillingMode } from '@/lib/billingMode';
import type { Order } from '@/types';
import type { ToastVariant } from '@/components/ui/Toast';

interface Options {
  authHeaders: () => HeadersInit;
  toast: (opts: { title: string; description?: string; variant?: ToastVariant }) => void;
  language: string;
  enabled: boolean;
}

/** Per-client default billing mode (individual or consolidated invoices), kept on the server. */
export function useBillingDefaults({ authHeaders, toast, language, enabled }: Options) {
  const [consolidatedClients, setConsolidatedClients] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch(getApiUrl('/api/admin/billing-settings'), { headers: authHeaders(), signal: controller.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (res.ok && Array.isArray(data?.consolidatedClients)) setConsolidatedClients(data.consolidatedClients);
      })
      .catch(() => {
        // Defaults are a convenience; billing still works with "individual" preselected.
      });
    return () => controller.abort();
    // authHeaders is recreated each render; the token is what matters and is covered by `enabled`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const defaultModeFor = useCallback(
    (order: Order): BillingMode => (consolidatedClients.includes(clientBillingKey(order)) ? 'consolidated' : 'individual'),
    [consolidatedClients]
  );

  const setClientDefault = useCallback(async (order: Order, mode: BillingMode) => {
    setSaving(true);
    try {
      const res = await fetch(getApiUrl('/api/admin/billing-settings/client'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ client: order.to || order.company, mode }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data?.consolidatedClients)) throw new Error(data?.error || 'Unable to save');
      setConsolidatedClients(data.consolidatedClients);
    } catch (error) {
      toast({
        title: language === 'bm' ? 'Tetapan tidak disimpan' : 'Setting not saved',
        description: error instanceof Error ? error.message : String(error),
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  }, [authHeaders, toast, language]);

  return { defaultModeFor, setClientDefault, savingDefault: saving };
}
