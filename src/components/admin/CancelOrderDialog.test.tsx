import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Order } from '@/types';
import { CancelOrderDialog } from './CancelOrderDialog';

vi.mock('@/context/LanguageContext', async (original) => {
  const actual = await original<typeof import('@/context/LanguageContext')>();
  return { ...actual, useLanguage: () => ({ language: 'bm', t: (key: string) => actual.translate(key, 'bm') }) };
});
// The real one opens in a portal, which a static render leaves out.
vi.mock('@/components/ui/dialog', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { Dialog: Box, DialogContent: Box, DialogHeader: Box, DialogTitle: Box, DialogDescription: Box };
});

const render = (status: Order['status']) => renderToStaticMarkup(
  <CancelOrderDialog order={{ id: 'order-1', to: 'Syarikat Contoh', status } as Order} busy={false}
    onClose={() => {}} onCancelOrder={() => {}} onKeepOrder={() => {}} />,
);

describe('CancelOrderDialog', () => {
  it('gives the admin the three answers to a request', () => {
    const html = render('cancel_requested');
    for (const text of ['Syarikat Contoh', 'Batal tanpa caj', 'Batal dengan caj', 'Teruskan tempahan']) expect(html).toContain(text);
  });

  it('does not offer to turn down a request that nobody made', () => {
    expect(render('approved')).not.toContain('Teruskan tempahan');
  });
});
