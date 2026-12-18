import { hasIssuedInvoice } from './invoiceBatch';
import { isSelfPickup } from './orderCharges';
import { getDeliveryStage } from './riderTracking';

/**
 * Display-only progress for an order card: which milestones the stored order
 * has actually reached. It never changes a stored status and never shows a
 * milestone the order has not reached. Billing and rider delivery are separate
 * (owner rule 2026-12-18), so each step is read from its own field and the steps
 * are not forced to be cumulative.
 */
export type OrderProgressStepKey = 'received' | 'approved' | 'invoiced' | 'delivery' | 'completed';
export type OrderProgressState = 'done' | 'active' | 'todo';

export interface OrderProgressStep {
  key: OrderProgressStepKey;
  state: OrderProgressState;
}

interface ProgressOrder {
  status?: unknown;
  deliveryStage?: unknown;
  delivery?: unknown;
  invoiceNo?: unknown;
  officialInvoiceNo?: unknown;
  invoiceBatchNo?: unknown;
  consolidatedInvoiceNo?: unknown;
  totalAmount?: unknown;
  billedAt?: unknown;
}

const HIDDEN = new Set(['cancel_requested', 'cancelled', 'rejected']);
const APPROVED = new Set(['approved', 'billed', 'in_transit', 'delivered', 'completed']);
const KNOWN = new Set([...APPROVED, 'pending']);

/** Null when a tracker would mislead (cancelled, rejected, unknown status). */
export function getOrderProgress(order: ProgressOrder | null | undefined): OrderProgressStep[] | null {
  if (!order) return null;
  const status = typeof order.status === 'string' ? order.status.trim().toLowerCase() || 'pending' : 'pending';
  if (HIDDEN.has(status) || !KNOWN.has(status)) return null;

  const stage = getDeliveryStage(order);
  const steps: OrderProgressStep[] = [
    { key: 'received', state: 'done' },
    { key: 'approved', state: APPROVED.has(status) ? 'done' : 'todo' },
    { key: 'invoiced', state: status === 'billed' || hasIssuedInvoice(order) ? 'done' : 'todo' },
  ];
  // Self pickup has no rider leg, so the delivery step is left out.
  if (!isSelfPickup(order.delivery)) {
    const delivered = stage === 'delivered' || status === 'completed';
    steps.push({ key: 'delivery', state: delivered ? 'done' : stage === 'on_the_way' ? 'active' : 'todo' });
  }
  steps.push({ key: 'completed', state: status === 'completed' ? 'done' : 'todo' });
  return steps;
}

/** Steps that are done now but were not done in the snapshot taken when the card mounted. */
export function newlyReachedSteps(initial: OrderProgressStep[] | null, current: OrderProgressStep[] | null): Set<OrderProgressStepKey> {
  const reached = new Set<OrderProgressStepKey>();
  if (!current) return reached;
  const before = new Map((initial || []).map((step) => [step.key, step.state]));
  for (const step of current) {
    if (step.state === 'done' && before.get(step.key) !== 'done') reached.add(step.key);
  }
  return reached;
}
