import { useState } from 'react';
import { translate } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import './order-feedback-motion.css';

interface PaidStampProps {
  paid: boolean;
  language: 'en' | 'bm';
  className?: string;
}

/**
 * "PAID" stamp for an order whose stored paymentStatus is paid. It presses on
 * like an office stamp (0.26 s) only when the order turns paid while it is on
 * screen; an order that was already paid shows the stamp at rest.
 */
export function PaidStamp({ paid, language, className }: PaidStampProps) {
  const [initiallyPaid] = useState(paid);
  if (!paid) return null;
  return (
    <span
      className={cn('paid-stamp', className)}
      data-stamped={initiallyPaid ? undefined : ''}
      aria-label={translate('payment_paid', language)}
    >
      <span aria-hidden="true">{translate('payment_paid_stamp', language)}</span>
    </span>
  );
}
