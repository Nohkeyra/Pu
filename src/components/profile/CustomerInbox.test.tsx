import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { CustomerInbox } from './CustomerInbox';

const inbox = vi.hoisted(() => ({ unread: 0 }));

vi.mock('@/hooks/ui/useCustomerInbox', () => ({
  useCustomerInbox: () => ({ messages: [], unread: inbox.unread, state: 'ready', reload: vi.fn(), markRead: vi.fn() }),
}));
vi.mock('@/context/LanguageContext', async (original) => {
  const actual = await original<typeof import('@/context/LanguageContext')>();
  return { ...actual, useLanguage: () => ({ language: 'bm', t: (key: string) => actual.translate(key, 'bm') }) };
});
// The real one opens in a portal, which a static render leaves out.
vi.mock('@/components/ui/dialog', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Nothing = () => null;
  return { Dialog: Box, DialogTrigger: Box, DialogContent: Nothing, DialogHeader: Nothing, DialogTitle: Nothing, DialogDescription: Nothing };
});

const render = (unread: number) => {
  inbox.unread = unread;
  return renderToStaticMarkup(<MemoryRouter><CustomerInbox /></MemoryRouter>);
};

describe('CustomerInbox', () => {
  it('is always there, and says how many messages are new', () => {
    expect(render(0)).toContain('aria-label="Mesej"');
    expect(render(2)).toContain('aria-label="Mesej (2 baharu)"');
    expect(render(12)).toContain('9+');
  });

  it('takes no height of its own in the heading', () => {
    expect(render(2)).toMatch(/class="[^"]*-my-3[^"]*size-11/);
  });
});
