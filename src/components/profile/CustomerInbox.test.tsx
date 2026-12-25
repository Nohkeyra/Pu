import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { CustomerInbox } from './CustomerInbox';

const inbox = vi.hoisted(() => ({ messages: [] as object[], unread: 0 }));

vi.mock('@/hooks/ui/useCustomerInbox', () => ({
  useCustomerInbox: () => ({ ...inbox, state: 'ready', reload: vi.fn(), markRead: vi.fn() }),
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

const message = (unread: boolean) => ({
  id: 'm1', orderId: 'o1', status: 'approved', title: 'Tempahan diluluskan', body: 'Jumpa nanti.', at: '2026-12-25T01:00:00.000Z', unread,
});
const render = (quiet = false) => renderToStaticMarkup(
  <MemoryRouter><CustomerInbox quiet={quiet}>{quiet ? undefined : <p>SENARAI TEMPAHAN</p>}</CustomerInbox></MemoryRouter>,
);
const inboxIsFirst = (html: string) => html.indexOf('<button') < html.indexOf('SENARAI TEMPAHAN');

describe('CustomerInbox', () => {
  beforeEach(() => { inbox.messages = []; inbox.unread = 0; });

  it('leaves the bookings on top while there is nothing new', () => {
    expect(inboxIsFirst(render())).toBe(false);
    inbox.messages = [message(false)];
    expect(inboxIsFirst(render())).toBe(false);
  });

  it('stands above the bookings with news, also after the count was read', () => {
    inbox.messages = [message(true)];
    inbox.unread = 1;
    expect(inboxIsFirst(render())).toBe(true);
    inbox.unread = 0;
    expect(inboxIsFirst(render())).toBe(true);
  });

  it('is quiet on the home page without news', () => {
    inbox.messages = [message(false)];
    expect(render(true)).toBe('');
    inbox.unread = 1;
    expect(render(true)).toContain('Tempahan diluluskan');
  });
});
