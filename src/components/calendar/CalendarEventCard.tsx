import { MapPin, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLongPress } from '@/hooks/ui/useLongPress';
import { triggerLightImpact } from '@/lib/haptics';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import type { Order } from '@/types';

interface CalendarEventCardProps {
  order: Order;
  isAdmin: boolean;
  language: 'en' | 'bm';
  tl: (en: string, bm: string) => string;
  totalPax: number;
  /** Empty when the booking has no stored time. */
  eventTime: string;
  onOpenDetails: (order: Order) => void;
  onLongPress: (order: Order) => void;
}

/** One booking of the day: when, who and how many. A tap opens the rest. */
export function CalendarEventCard({
  order,
  isAdmin,
  language,
  tl,
  totalPax,
  eventTime,
  onOpenDetails,
  onLongPress
}: CalendarEventCardProps) {
  const openDetails = () => {
    void triggerLightImpact();
    onOpenDetails(order);
  };
  const longPressProps = useLongPress(() => onLongPress(order), openDetails, { delay: 400 });
  const people = `${totalPax} ${tl('people', 'orang')}`;
  const title = isAdmin ? (order.to || order.name || '—') : (eventTime || people);
  const facts = isAdmin ? [eventTime, people].filter(Boolean).join(' · ') : (eventTime ? people : '');

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center border-t border-[var(--ui-border)] first:border-t-0">
      <button
        type="button"
        {...longPressProps}
        onClick={(event) => { if (event.detail === 0) openDetails(); }}
        aria-label={`${tl('View details', 'Lihat butiran')} ${title}`}
        className="grid min-w-0 gap-0.5 rounded-lg py-3 text-left select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ui-action)]"
      >
        <span className="flex min-w-0 items-center justify-between gap-3">
          <strong className="min-w-0 truncate text-[15px] font-bold text-foreground">{title}</strong>
          <OrderStatusBadge status={order.status} language={language} className="shrink-0 overflow-visible border-0 bg-transparent p-0 shadow-none" />
        </span>
        {facts && <span className="text-[13px] tabular-nums text-[color:var(--ui-muted)]">{facts}</span>}
        {order.location && (
          <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-[color:var(--ui-muted)]">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{order.location}</span>
          </span>
        )}
      </button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="-mr-2 text-[color:var(--ui-muted)] dark:text-[color:var(--ui-muted)]"
        onClick={() => { void triggerLightImpact(); onLongPress(order); }}
        aria-label={tl('Open quick actions', 'Buka tindakan pantas')}
      >
        <MoreHorizontal className="size-[18px]" aria-hidden="true" />
      </Button>
    </div>
  );
}
