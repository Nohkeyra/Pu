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

  const isPaid = order.paymentStatus === 'paid';

  return (
    <Dialog open={actionsOpen} onOpenChange={setActionsOpen}>
      <div {...ariaAttributes} style={style} className="admin-order-line" data-selected={isSelected || undefined}
        data-alert={order.status === 'cancel_requested' || undefined}>
        <div {...longPressProps} className="admin-order-line-open">
          <div role="button" tabIndex={0} aria-label={`${language === 'bm' ? 'Lihat butiran' : 'View details'} ${clientName}`}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openOrderDetail(order); } }}
            onClick={(e) => { if (e.detail === 0) openOrderDetail(order); }}>
            <h3>
              {isStarred && <Star className="mr-1 inline size-3.5 fill-current text-[var(--ui-action-text)]" aria-label={language === 'bm' ? 'Penting' : 'Starred'} />}
              {clientName}
            </h3>
            <p>{formattedHeaderDate} · {pax || '–'} {language === 'bm' ? 'orang' : 'pax'}</p>
          </div>
          <div className="admin-order-line-state">
            {/* Paid is the last word on an order: its stamp takes the place of the status. */}
            {isPaid ? (
              <>
                <span className="sr-only">{getStatusBadge(order.status)}</span>
                <PaidStamp key={order.id} paid language={language === 'bm' ? 'bm' : 'en'} />
              </>
            ) : getStatusBadge(order.status)}
            {totalAmount && <span className="admin-order-line-money">{totalAmount}</span>}
          </div>
        </div>
        {isSelectMode ? (
          <label className="admin-order-line-tool">
            <input type="checkbox" checked={isSelected} onChange={() => handleToggleOrderSelect(order.id)}
              aria-label={`${language === 'bm' ? 'Pilih pesanan' : 'Select order'} ${clientName}`} />
          </label>
        ) : (
          <DialogTrigger asChild>
            <button type="button" className="admin-order-line-tool" aria-label={language === 'bm' ? 'Tindakan lain' : 'More actions'}>
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>
          </DialogTrigger>
        )}
      </div>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{language === 'bm' ? 'Tindakan pesanan' : 'Order actions'}</DialogTitle>
          <DialogDescription className="break-words">{clientName}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {onReadOrder && (
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              onClick={() => {
                setActionsOpen(false);
                onReadOrder(order);
              }}
            >
              <ScanText className="h-4 w-4" aria-hidden="true" />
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
            className="justify-start"
            aria-pressed={isStarred}
            disabled={!order.id}
            onClick={() => {
              setActionsOpen(false);
              setStarredOrderIds((prev) => {
                const next = new Set(prev);
                if (!next.delete(order.id!)) next.add(order.id!);
                return next;
              });
            }}
          >
            <Star className={`h-4 w-4 ${isStarred ? 'fill-current text-[var(--ui-action-text)]' : ''}`} aria-hidden="true" />
            {isStarred
              ? (language === 'bm' ? 'Buang tanda penting' : 'Remove star')
              : (language === 'bm' ? 'Tanda penting' : 'Star order')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="mt-2 justify-start text-[var(--ui-danger-text)] dark:text-[var(--ui-danger-text)]"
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
