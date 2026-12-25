import { orderPlace } from '@/lib/orderCharges';
import { MapPin, Users, CalendarDays } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { formatDateTimeDisplay } from '@/lib/utils';
import type { Order } from '@/types';
export function OrderReadingCard({
  order,
  language,
  onClose,
}: {
  order: Order | null;
  language: string;
  onClose: () => void;
}) {
  const bm = language === 'bm';
  return (
    <Dialog
      open={Boolean(order)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg max-h-[85dvh] overflow-y-auto bg-background text-foreground p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold uppercase tracking-wider">
            {bm ? 'Ringkasan pesanan' : 'Order summary'}
          </DialogTitle>
          <DialogDescription>
            {bm
              ? 'Ringkasan pesanan untuk dibaca dengan jelas.'
              : 'Order summary.'}
          </DialogDescription>
        </DialogHeader>
        {order && (
          <div className="space-y-3 py-1 break-words">
            <div>
              <h2 className="font-display text-lg font-semibold leading-tight">
                {order.name || order.attn || order.to}
              </h2>
              {order.to && order.to !== order.name && (
                <p className="mt-1 text-sm opacity-80">{order.to}</p>
              )}
            </div>
            <p className="flex items-center gap-2 text-base font-semibold">
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              {order.quantity ?? order.guests ?? 0}
              <span className="text-sm font-medium">{bm ? 'orang' : 'pax'}</span>
            </p>
            <div className="flex items-start gap-2 text-sm">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{orderPlace(order, bm) || (bm ? 'Lokasi belum diisi' : 'Location not provided')}</p>
            </div>
            <div className="flex items-start gap-2 text-sm">
              <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{formatDateTimeDisplay(order.dateTime || order.eventDate || order.date)}</p>
            </div>
            {order.menu && (
              <div className="border-t border-border pt-3">
                <h3 className="mb-2 text-sm uppercase tracking-wider opacity-70">Menu</h3>
                <p className="text-sm leading-relaxed">{order.menu}</p>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
