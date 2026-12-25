import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/context/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
import { FinanceEmailField } from './FinanceEmailField';

const markup = (state: 'none' | 'waiting' | 'accepted') =>
  renderToStaticMarkup(<FinanceEmailField id="f" email="kewangan@example.com" state={state} />);
const box = (html: string) => /data-finance-state="\w+" class="([^"]*)"/.exec(html)?.[1];

describe('finance e-mail box', () => {
  it('is the same box in every state; only the tick is lit once accepted', () => {
    expect(box(markup('accepted'))).toBeTruthy();
    expect(box(markup('accepted'))).toBe(box(markup('none')));
    expect(box(markup('accepted'))).toBe(box(markup('waiting')));
    expect(markup('accepted')).toContain('ui-lit-check');
    expect(markup('waiting')).not.toContain('ui-lit-check');
  });
});
