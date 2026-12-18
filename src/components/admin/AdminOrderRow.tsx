import { useState } from 'react';
import {
  Star,
  Send,
  Trash2,
  MoreHorizontal,
  ScanText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useLongPress } from '@/hooks/ui/useLongPress';
import { getAdminOrderPax } from '@/lib/adminOrderFilters';

import type { Order } from '@/types';
import { PaidStamp } from '@/components/order/PaidStamp';

interface AdminOrderRowProps {
  onReadOrder?: (order: Order) => void;
  style: React.CSSProperties;
  ariaAttributes: React.HTMLAttributes<HTMLDivElement>;
  order: Order;
  language: string;
  isSelected: boolean;
  isStarred: boolean;
  formattedHeaderDate: string;
  clientName: string;
  totalAmount: string;
  stripColor: string;
  isSelectMode: boolean;
  getStatusBadge: (status?: string) => React.ReactNode;
  handleToggleOrderSelect: (id?: string) => void;
  setStarredOrderIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  openOrderDetail: (order: Order) => void;
  openSendDialog: (order: Order) => void;
  handleDelete: (id: string) => void;
  setLongPressedOrder: (order: Order | null) => void;
}

export function AdminOrderRow({
  onReadOrder,
  style,
  ariaAttributes,
  order,
  language,
  isSelected,
  isStarred,
  formattedHeaderDate,
  clientName,
  totalAmount,
  stripColor,
  isSelectMode,
  getStatusBadge,
  handleToggleOrderSelect,
  setStarredOrderIds,
  openOrderDetail,
  openSendDialog,
  handleDelete,
  setLongPressedOrder,
}: AdminOrderRowProps) {
  const [actionsOpen, setActionsOpen] = useState(false);

  const longPressProps = useLongPress(
    () => {
      setLongPressedOrder(order);
    },
    () => {
      openOrderDetail(order);
    },
    { delay: 400 }
  );

  const pax = getAdminOrderPax(order);

  return (
    <Dialog open={actionsOpen} onOpenChange={setActionsOpen}>
      <div {...ariaAttributes} style={style} className="px-1.5 sm:px-2 py-1">
        <div
          {...longPressProps}
          className={`relative flex h-full flex-col justify-between gap-1 overflow-hidden rounded-xl border border-secondary dark:border-foreground/10 bg-card px-2.5 py-1.5 pl-3.5 transition-colors hover:border-amber-400/60 ${isSelected ? 'ring-2 ring-sunshine-cta' : ''} ${order.status === 'cancel_requested' ? 'ring-2 ring-amber-400/60' : ''}`}
        >
          <div className={`absolute inset-y-0 left-0 w-0.5 ${stripColor}`} />
          <div className="flex min-w-0 items-start justify-between gap-2">
            <div className="min-w-0 flex-1 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" role="button" tabIndex={0} aria-label={`${language === 'bm' ? 'Lihat butiran' : 'View details'} ${clientName}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openOrderDetail(order); } }} onClick={(e) => { if (e.detail === 0) openOrderDetail(order); }}>
              <h3 className="truncate text-sm font-semibold leading-snug text-deep-forest dark:text-foreground">
                {clientName}
              </h3>
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="min-w-0 break-words text-xs font-medium text-muted-foreground">
                  {formattedHeaderDate}
                </span>
                {getStatusBadge(order.status)}
              </div>
            </div>
            <div
              className="shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {isSelectMode ? (
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => handleToggleOrderSelect(order.id)}
                  aria-label={`${language === 'bm' ? 'Pilih pesanan' : 'Select order'} ${clientName}`}
                  className="h-5 w-5 cursor-pointer accent-[#f69913]"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!order.id) return;
                    setStarredOrderIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(order.id!)) next.delete(order.id!);
                      else next.add(order.id!);
                      return next;
                    });
                  }}
                  aria-label={
                    language === 'bm'
                      ? isStarred
                        ? 'Buang tanda penting'
                        : 'Tanda penting'
                      : isStarred
                        ? 'Remove star'
                        : 'Star order'
                  }
                  aria-pressed={isStarred}
                  className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-amber-500/10"
                >
                  <Star
                    className={`h-4 w-4 ${isStarred ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground'}`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          </div>
          <div
            className="flex min-w-0 items-center justify-between gap-2"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                {pax || '–'} {language === 'bm' ? 'orang' : 'pax'}
              </span>
              <span className="truncate text-xs font-semibold text-deep-forest dark:text-emerald-400">
                {totalAmount}
              </span>
              <PaidStamp key={order.id} paid={order.paymentStatus === 'paid'} language={language === 'bm' ? 'bm' : 'en'} className="shrink-0" />
            </div>
            <div className="flex shrink-0 items-center gap-0.5" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
              <DialogTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-11 w-11 text-muted-foreground dark:text-muted-foreground"
                  aria-label={language === 'bm' ? 'Tindakan lain' : 'More actions'}
                  title={language === 'bm' ? 'Tindakan lain' : 'More actions'}
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DialogTrigger>
            </div>
          </div>
        </div>
      </div>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{language === 'bm' ? 'Tindakan pesanan' : 'Order actions'}</DialogTitle>
          <DialogDescription className="break-words">{clientName}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {onReadOrder && (
            <Button
              variant="outline"
              onClick={() => {
                setActionsOpen(false);
                onReadOrder(order);
              }}
            >
              <ScanText className="h-4 w-4 mr-2" />
              {language === 'bm' ? 'Ringkasan pesanan' : 'Order summary'}
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            className="justify-start"
            onClick={() => {
              setActionsOpen(false);
              openSendDialog(order);
            }}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {language === 'bm' ? 'Hantar invois' : 'Send invoice'}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="justify-start text-rose-600 dark:text-rose-400"
            disabled={!order.id}
            onClick={() => {
              setActionsOpen(false);
              if (order.id) handleDelete(order.id);
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {language === 'bm' ? 'Padam pesanan' : 'Delete order'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
