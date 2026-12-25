import { describe, expect, it } from 'vitest';
import { acceptedFinanceEmail, canAskFinanceAgain, FINANCE_REQUEST_TTL_MS, FINANCE_RESEND_AFTER_MS, financeEmailState, readFinanceLink } from './financeEmailApproval';

const now = 1_800_000_000_000;
const email = 'kewangan@agensi.example';
const approval = { email, company: 'Agensi Contoh', status: 'accepted' as const, requestedAtMs: now };
const profile = { to: 'AGENSI  contoh', financeEmail: email, financeEmailApproval: approval };
const withStatus = (status: string, requestedAtMs = now) => ({ ...profile, financeEmailApproval: { ...approval, status, requestedAtMs } });

describe('the answer of a finance office', () => {
  it('counts only for the address and the company it was given for', () => {
    expect(financeEmailState(profile, now)).toBe('accepted');
    expect(acceptedFinanceEmail(profile, 'Agensi Contoh')).toBe(email);
    expect(acceptedFinanceEmail(profile, 'Agensi Lain')).toBe('');
    expect(acceptedFinanceEmail(profile, '')).toBe('');
    const moved = { ...profile, financeEmail: 'baru@agensi.example' };
    expect([financeEmailState(moved, now), acceptedFinanceEmail(moved, 'Agensi Contoh')]).toEqual(['unanswered', '']);
    expect(financeEmailState({ ...profile, to: 'Agensi Lain' }, now)).toBe('unanswered');
  });

  it.each(['waiting', 'declined', 'unsent', 'ACCEPTED', undefined])('is never an address for invoices while %s', (status) => {
    expect(acceptedFinanceEmail(withStatus(String(status)), 'Agensi Contoh')).toBe('');
  });

  it('waits for fourteen days and can be asked again after ten minutes, never after a no', () => {
    expect(financeEmailState(withStatus('waiting'), now)).toBe('waiting');
    expect(canAskFinanceAgain(withStatus('waiting'), now + FINANCE_RESEND_AFTER_MS - 1)).toBe(false);
    expect(canAskFinanceAgain(withStatus('waiting'), now + FINANCE_RESEND_AFTER_MS)).toBe(true);
    expect(financeEmailState(withStatus('waiting'), now + FINANCE_REQUEST_TTL_MS)).toBe('unanswered');
    expect(canAskFinanceAgain(withStatus('unsent'), now)).toBe(true);
    for (const status of ['accepted', 'declined']) expect(canAskFinanceAgain(withStatus(status), now * 2)).toBe(false);
  });

  it('is nothing without an address', () => {
    for (const none of [null, undefined, {}, { financeEmail: 'bukan emel' }]) {
      expect(financeEmailState(none, now)).toBe('none');
      expect(canAskFinanceAgain(none, now)).toBe(false);
    }
    expect(financeEmailState({ financeEmail: email, financeEmailApproval: 'accepted' }, now)).toBe('unanswered');
  });

  it('reads the link of the request mail', () => {
    expect(readFinanceLink('#/kewangan?t=abc&l=en')).toEqual({ isFinanceLink: true, token: 'abc', lang: 'en' });
    expect(readFinanceLink('#/kewangan')).toEqual({ isFinanceLink: true, token: '', lang: 'bm' });
    for (const other of ['', '#/', '#/order', '#/kewangan2?t=x']) expect(readFinanceLink(other).isFinanceLink).toBe(false);
  });
});
