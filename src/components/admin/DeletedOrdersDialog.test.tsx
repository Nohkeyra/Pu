import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Order } from '@/types';
import { DeletedOrderRows } from './DeletedOrdersDialog';

vi.mock('@/context/LanguageContext', async (original) => {
  const actual = await original<typeof import('@/context/LanguageContext')>();
  return { ...actual, useLanguage: () => ({ language: 'bm', t: (key: string) => actual.translate(key, 'bm') }) };
});
vi.mock('@/components/ui/dialog', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { Dialog: Box, DialogContent: Box, DialogHeader: Box, DialogTitle: Box, DialogDescription: Box };
});

const row = (order: Partial<Order>) => renderToStaticMarkup(
  <DeletedOrderRows orders={[{ id: 'o1', to: 'Syarikat Contoh', quantity: 20, ...order } as Order]} restoringId={null} onRestore={() => {}} />,
);

describe('deleted orders', () => {
  it('offers to restore each order and marks the unpaid invoice', () => {
    const html = row({ status: 'billed', invoiceNo: 'RW260001', totalAmount: 500, deletedByAdmin: true });
    for (const text of ['Syarikat Contoh', 'RW260001', 'Belum dibayar', 'Pulihkan']) expect(html).toContain(text);
  });

  it('does not call a pending order unpaid', () => {
    expect(row({ status: 'pending', deletedByAdmin: true })).not.toContain('Belum dibayar');
  });
});
