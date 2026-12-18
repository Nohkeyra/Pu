import { describe, expect, it } from 'vitest';
import { getOrderProgress, newlyReachedSteps } from './orderProgress';

const states = (order: Parameters<typeof getOrderProgress>[0]) =>
  Object.fromEntries((getOrderProgress(order) || []).map((step) => [step.key, step.state]));

describe('order progress tracker (display only)', () => {
  it('a new order shows only "received" as reached', () => {
    expect(states({ status: 'pending' })).toEqual({ received: 'done', approved: 'todo', invoiced: 'todo', delivery: 'todo', completed: 'todo' });
  });

  it('a billed order counts as approved and invoiced', () => {
    expect(states({ status: 'billed' })).toMatchObject({ approved: 'done', invoiced: 'done', delivery: 'todo' });
  });

  it('keeps the rider leg apart from billing: on the way before an invoice is shown as such', () => {
    expect(states({ status: 'approved', deliveryStage: 'on_the_way' })).toMatchObject({ approved: 'done', invoiced: 'todo', delivery: 'active' });
    expect(states({ status: 'approved', deliveryStage: 'delivered' })).toMatchObject({ invoiced: 'todo', delivery: 'done', completed: 'todo' });
  });

  it('reads the legacy in_transit and delivered statuses as rider stages', () => {
    expect(states({ status: 'in_transit' })).toMatchObject({ delivery: 'active' });
    expect(states({ status: 'delivered' })).toMatchObject({ delivery: 'done' });
  });

  it('an order in a consolidated invoice counts as invoiced', () => {
    expect(states({ status: 'approved', invoiceBatchNo: 'RW260012' })).toMatchObject({ invoiced: 'done' });
  });

  it('self pickup has no delivery step', () => {
    const steps = getOrderProgress({ status: 'billed', delivery: 'pickup' });
    expect(steps?.map((step) => step.key)).toEqual(['received', 'approved', 'invoiced', 'completed']);
  });

  it('shows no tracker for cancelled, rejected, cancellation-requested or unknown orders', () => {
    for (const status of ['cancelled', 'rejected', 'cancel_requested', 'mystery']) expect(getOrderProgress({ status })).toBeNull();
    expect(getOrderProgress(null)).toBeNull();
  });

  it('animates only steps reached after the card appeared', () => {
    const before = getOrderProgress({ status: 'pending' });
    const after = getOrderProgress({ status: 'billed' });
    expect([...newlyReachedSteps(before, after)].sort()).toEqual(['approved', 'invoiced']);
    expect(newlyReachedSteps(after, after).size).toBe(0);
  });
});
