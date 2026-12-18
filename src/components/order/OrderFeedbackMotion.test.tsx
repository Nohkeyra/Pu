import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrderStatusTracker } from './OrderStatusTracker';
import { PaidStamp } from './PaidStamp';
import { InvoiceNumberReveal } from './InvoiceNumberReveal';
import { OrderListSkeleton } from '@/components/ui/Skeleton';
import type { Order } from '@/types';

const order = (fields: Partial<Order>) => ({ id: 'o1', status: 'pending', ...fields }) as Order;
const html = (element: React.ReactElement) => renderToStaticMarkup(element);

describe('order feedback motion: first render is always at rest', () => {
  it('draws the stored progress with no step marked as newly reached', () => {
    const markup = html(<OrderStatusTracker order={order({ status: 'billed', deliveryStage: 'on_the_way' })} language="bm" />);
    expect(markup).toContain('aria-label="Kemajuan tempahan"');
    expect(markup).toContain('Dalam perjalanan');
    expect(markup).toContain('aria-current="step"');
    expect(markup).not.toContain('data-reached');
  });

  it('shows nothing for a cancelled or rejected order', () => {
    expect(html(<OrderStatusTracker order={order({ status: 'cancelled' })} language="en" />)).toBe('');
    expect(html(<OrderStatusTracker order={order({ status: 'rejected' })} language="en" />)).toBe('');
  });

  it('an order that was already paid shows the stamp without pressing it again', () => {
    const markup = html(<PaidStamp paid language="en" />);
    expect(markup).toContain('class="paid-stamp"');
    expect(markup).toContain('aria-label="Paid"');
    expect(markup).not.toContain('data-stamped');
    expect(html(<PaidStamp paid={false} language="en" />)).toBe('');
  });

  it('shows only the stored RW number, whole, unless it was just issued', () => {
    expect(html(<InvoiceNumberReveal invoiceNo="RW260012" revealed={false} />)).toBe('<span>RW260012</span>');
    const revealed = html(<InvoiceNumberReveal invoiceNo="RW260012" revealed />);
    expect(revealed).toContain('aria-label="RW260012"');
    // The visible characters, read from the text between tags, spell the stored number.
    expect([...revealed.matchAll(/>([^<]+)</g)].map(match => match[1]).join('')).toBe('RW260012');
  });

  it('order list placeholders announce one loading status and hide the shapes', () => {
    const markup = html(<OrderListSkeleton label="Memuatkan tempahan" count={2} />);
    expect(markup.match(/role="status"/g)).toHaveLength(1);
    expect(markup.match(/wawasan-skeleton-card/g)).toHaveLength(2);
    expect(markup).toContain('aria-hidden="true"');
  });
});
