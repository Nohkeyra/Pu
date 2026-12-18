import { useState, type CSSProperties } from 'react';
import { translate } from '@/context/LanguageContext';
import { getOrderProgress, newlyReachedSteps, type OrderProgressStep } from '@/lib/orderProgress';
import { cn } from '@/lib/utils';
import type { Order } from '@/types';
import './order-feedback-motion.css';

interface OrderStatusTrackerProps {
  order: Order;
  language: 'en' | 'bm';
  className?: string;
}

const LABEL_KEYS: Record<OrderProgressStep['key'], string> = {
  received: 'order_progress_received',
  approved: 'order_progress_approved',
  invoiced: 'order_progress_invoiced',
  delivery: 'order_progress_delivery',
  completed: 'order_progress_completed',
};

function MotorbikeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="5.5" cy="16.5" r="3" />
      <circle cx="18.5" cy="16.5" r="3" />
      <path d="M5.5 16.5h5l3.5-6h3.5l1 6M13 6.5h2.5l1.5 4M8 10.5h5" />
    </svg>
  );
}

/**
 * Where the order stands, as five small steps. A step that is reached while the
 * card is on screen fills its connector and draws its tick (about 0.4 s);
 * steps that were already reached when the card appeared are drawn at rest.
 * Display only: it reads the stored order and changes nothing.
 */
export function OrderStatusTracker({ order, language, className }: OrderStatusTrackerProps) {
  const steps = getOrderProgress(order);
  // Snapshot taken once, when the card mounts. Mount the tracker with a
  // `key` per order so another order never inherits this snapshot.
  const [initialSteps] = useState(steps);
  if (!steps) return null;
  const reached = newlyReachedSteps(initialSteps, steps);

  return (
    <div role="group" className={cn('order-progress', className)} aria-label={translate('order_progress_label', language)}>
      <ol className="order-progress-steps" style={{ '--order-progress-count': steps.length } as CSSProperties}>
        {steps.map((step) => {
          const label = translate(step.key === 'delivery' && step.state === 'active' ? 'order_progress_on_the_way' : LABEL_KEYS[step.key], language);
          return (
            <li
              key={step.key}
              className="order-progress-step"
              data-step={step.key}
              data-state={step.state}
              data-reached={reached.has(step.key) ? '' : undefined}
              aria-current={step.state === 'active' ? 'step' : undefined}
            >
              <span className="order-progress-node" aria-hidden="true">
                {step.state === 'done' && (
                  <svg viewBox="0 0 24 24" focusable="false"><path className="order-progress-check" d="M6 12.5l4 4 8-9" /></svg>
                )}
                {step.state === 'active' && <MotorbikeIcon />}
              </span>
              <span>{label}</span>
              <span className="sr-only">, {translate(`order_progress_state_${step.state}`, language)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
