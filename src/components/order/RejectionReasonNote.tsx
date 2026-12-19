import { rejectionReasonText } from '@/lib/rejectionReasons';

interface RejectionReasonNoteProps {
  order: { status?: string; rejectionReasonCode?: string };
  language: 'en' | 'bm';
  className?: string;
}

/**
 * The reason the owner picked when rejecting an order (widget or admin panel).
 * It used to reach the customer only in the email (audit M25).
 */
export function RejectionReasonNote({ order, language, className }: RejectionReasonNoteProps) {
  if ((order.status || '').toLowerCase() !== 'rejected') return null;
  const reason = rejectionReasonText(order.rejectionReasonCode, language);
  if (!reason) return null;
  return (
    <p className={className ?? 'text-xs text-rose-700 dark:text-rose-300 leading-relaxed'} data-testid="rejection-reason">
      <span className="font-bold">{language === 'bm' ? 'Sebab ditolak: ' : 'Reason: '}</span>
      {reason}
    </p>
  );
}
