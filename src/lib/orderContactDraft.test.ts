import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearOrderContactDraft, readOrderContactDraft, saveOrderContactDraft } from './orderContactDraft';

const typed = { name: 'Aina', contact: '012-345 6789', email: 'aina@example.com', financeEmail: 'kewangan@example.com', billingAddress: '', attn: 'Puan Siti' };

describe('order contact draft', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('gives back what was typed, leaving empty fields out', () => {
    saveOrderContactDraft(typed);
    expect(readOrderContactDraft()).toEqual({ name: 'Aina', contact: '012-345 6789', email: 'aina@example.com', financeEmail: 'kewangan@example.com', attn: 'Puan Siti' });
  });

  it('stores only the known fields, even when handed the whole order', () => {
    saveOrderContactDraft({ ...typed, notes: 'secret' } as typeof typed);
    expect([...store.values()].join()).not.toContain('secret');
  });

  it('is removed when cleared, or once every field is empty', () => {
    saveOrderContactDraft(typed);
    clearOrderContactDraft();
    expect(store.size).toBe(0);
    saveOrderContactDraft(typed);
    saveOrderContactDraft({ name: '', contact: '', email: '', financeEmail: '', billingAddress: '', attn: '' });
    expect(store.size).toBe(0);
  });

  it.each(['not json', '[]', 'null', '{"name":5,"email":{"a":1}}'])('ignores damaged storage: %s', (raw) => {
    store.set('wawasan_order_contact_draft', raw);
    expect(readOrderContactDraft()).toEqual({});
  });

  it('never throws when storage is blocked', () => {
    vi.stubGlobal('sessionStorage', undefined);
    expect(() => { saveOrderContactDraft(typed); clearOrderContactDraft(); }).not.toThrow();
    expect(readOrderContactDraft()).toEqual({});
  });
});
