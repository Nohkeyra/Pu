import { Badge } from '@/components/ui/badge';
import { getOrderStatus } from '@/lib/orderStatus';
import { cn } from '@/lib/utils';
import './order-details.css';

interface OrderStatusBadgeProps {
  status?: string;
  language: 'en' | 'bm';
  className?: string;
  /** The restaurant removed the order; that says more than the status it had. */
  isRemoved?: boolean;
}

export function OrderStatusBadge({ status, language, className, isRemoved = false }: OrderStatusBadgeProps) {
  const presentation = getOrderStatus(isRemoved ? 'rejected' : status, language);
  return (
    <Badge
      variant="outline"
      data-status={isRemoved ? 'removed' : presentation.key}
      className={cn(
        // Smooth only a genuine Firestore-driven status/color change. No
        // entrance animation, duplicate popup or fabricated progress state.
        'text-xs font-semibold motion-safe:transition-colors motion-safe:duration-[180ms]',
        presentation.className,
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[var(--order-status-accent)]" />
      {isRemoved ? (language === 'bm' ? 'Dibuang' : 'Removed') : presentation.label}
    </Badge>
  );
}
