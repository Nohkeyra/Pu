import { useCallback, useEffect, useState } from 'react';
import { ArchiveRestore } from 'lucide-react';
import type { Order } from '@/types';
import { useLanguage } from '@/context/LanguageContext';
import { getApiUrl } from '@/lib/api';
import { formatDay } from '@/lib/dateUtils';
import { sortDeletedOrders, wasUnpaidWhenDeleted } from '@/lib/deletedOrders';
import { getOrderEventDate } from '@/lib/orderTimestamp';
import { getOrderDocumentNo } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  authHeaders: () => HeadersInit;
  onRestored: () => void;
  onClose: () => void;
}

export function DeletedOrderRows({ orders, restoringId, onRestore }: {
  orders: Order[]; restoringId: string | null; onRestore: (id: string) => void;
}) {
  const { t, language } = useLanguage();
  return (
    <ul className="max-h-[60vh] overflow-y-auto">
      {orders.map((order) => (
        <li key={order.id} className="flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-t-0">
          <div className="min-w-0 text-sm">
            <p className="truncate font-semibold text-foreground">{order.to || order.name}</p>
            <p className="text-xs text-muted-foreground">
              {[formatDay(getOrderEventDate(order), language), getOrderDocumentNo(order)].filter(Boolean).join(' · ')}
            </p>
            {wasUnpaidWhenDeleted(order) && <p className="text-xs font-semibold text-[var(--ui-danger-text)]">{t('admin_deleted_unpaid')}</p>}
          </div>
          <Button type="button" variant="outline" className="min-h-11 shrink-0" isLoading={restoringId === order.id}
            disabled={restoringId !== null} onClick={() => order.id && onRestore(order.id)}>
            <ArchiveRestore className="size-4" aria-hidden="true" />{t('admin_deleted_restore')}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Orders the restaurant deleted. They stay in the records, so each one can come back to the list. */
export function DeletedOrdersDialog({ authHeaders, onRestored, onClose }: Props) {
  const { t } = useLanguage();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [problem, setProblem] = useState<'load' | 'restore' | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const ask = useCallback(async (body: object) => {
    const response = await fetch(getApiUrl('/api/admin/orders'), {
      method: 'POST', headers: authHeaders(), body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }, [authHeaders]);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      const answer = await ask({ action: 'deleted' });
      setOrders(sortDeletedOrders(answer.orders as Order[]));
    } catch {
      setProblem('load');
    }
  }, [ask]);
  useEffect(() => { void load(); }, [load]);

  const restore = async (orderId: string) => {
    setProblem(null);
    setRestoringId(orderId);
    try {
      await ask({ action: 'restore', orderId });
      setOrders((current) => current?.filter((order) => order.id !== orderId) ?? null);
      onRestored();
    } catch {
      setProblem('restore');
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{t('admin_deleted_title')}</DialogTitle></DialogHeader>
        {problem && (
          <div role="alert" className="grid justify-items-start gap-3 text-sm text-[var(--ui-danger-text)]">
            <p>{t(problem === 'load' ? 'admin_deleted_load_failed' : 'admin_deleted_restore_failed')}</p>
            {problem === 'load' && <Button type="button" variant="outline" className="min-h-11" onClick={() => void load()}>{t('customer_bookings_retry')}</Button>}
          </div>
        )}
        {!orders && !problem && <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p>}
        {orders?.length === 0 && <p role="status" className="text-sm text-muted-foreground">{t('admin_deleted_none')}</p>}
        {orders && orders.length > 0 && <DeletedOrderRows orders={orders} restoringId={restoringId} onRestore={(id) => void restore(id)} />}
      </DialogContent>
    </Dialog>
  );
}
