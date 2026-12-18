import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import './order-feedback-motion.css';

interface InvoiceNumberRevealProps {
  invoiceNo: string;
  revealed: boolean;
  className?: string;
}

/**
 * The real RW number, each character sliding up into place in turn when the
 * invoice was just issued. Only the stored number is ever shown: there is no
 * count from zero, because an invented RW number must never appear.
 */
export function InvoiceNumberReveal({ invoiceNo, revealed, className }: InvoiceNumberRevealProps) {
  if (!revealed) return <span className={className}>{invoiceNo}</span>;
  return (
    <span className={cn('invoice-number-reveal', className)} data-revealed="" aria-label={invoiceNo}>
      {Array.from(invoiceNo).map((char, index) => (
        <span key={index} aria-hidden="true" style={{ '--char-index': index } as CSSProperties}>{char}</span>
      ))}
    </span>
  );
}
