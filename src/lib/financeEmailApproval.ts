import { normalizeFinanceEmail, sameCompany } from './invoiceRecipients';

/**
 * The finance office has to agree before invoices go to its inbox (owner, 2026-12-25).
 * The customer names the address once, the server asks it by email, and only the server
 * writes the answer. Shared by the server and the app; PakHub's `FinanceEmail` follows it.
 */
export const FINANCE_REQUEST_DAYS = 14;
export const FINANCE_REQUEST_TTL_MS = FINANCE_REQUEST_DAYS * 24 * 60 * 60 * 1000;
export const FINANCE_RESEND_AFTER_MS = 10 * 60 * 1000;

/** `users/{uid}.financeEmailApproval`, written by the server only. */
export interface FinanceEmailApproval {
  email: string;
  /** The company named in the request; an acceptance counts for this company only. */
  company: string;
  status: 'waiting' | 'accepted' | 'declined' | 'unsent';
  requestedAtMs: number;
}

export type FinanceEmailState = 'none' | 'waiting' | 'accepted' | 'declined' | 'unanswered';

interface FinanceProfile {
  to?: unknown;
  financeEmail?: unknown;
  financeEmailApproval?: unknown;
}

function approvalOf(profile: FinanceProfile | null | undefined): FinanceEmailApproval | null {
  const value = profile?.financeEmailApproval as FinanceEmailApproval | undefined;
  return value && typeof value === 'object' && normalizeFinanceEmail(value.email) ? value : null;
}

/** What the customer sees beside the saved address. An old answer never counts for a new address. */
export function financeEmailState(profile: FinanceProfile | null | undefined, now = Date.now()): FinanceEmailState {
  const email = normalizeFinanceEmail(profile?.financeEmail);
  if (!email) return 'none';
  const approval = approvalOf(profile);
  if (!approval || normalizeFinanceEmail(approval.email) !== email) return 'unanswered';
  // A changed company needs a new yes; a profile without one keeps the company of the request.
  if (typeof profile?.to === 'string' && profile.to.trim() && !sameCompany(profile.to, approval.company)) return 'unanswered';
  if (approval.status === 'accepted' || approval.status === 'declined') return approval.status;
  return approval.status === 'waiting' && now - Number(approval.requestedAtMs) < FINANCE_REQUEST_TTL_MS ? 'waiting' : 'unanswered';
}

/** True when "Hantar semula" helps: nothing was sent, it ran out, or the last mail is ten minutes old. */
export function canAskFinanceAgain(profile: FinanceProfile | null | undefined, now = Date.now()): boolean {
  const state = financeEmailState(profile, now);
  if (state === 'unanswered') return true;
  return state === 'waiting' && now - Number(approvalOf(profile)?.requestedAtMs) >= FINANCE_RESEND_AFTER_MS;
}

/** The address invoices for this company go to, or '' until the finance office has accepted. */
export function acceptedFinanceEmail(profile: FinanceProfile | null | undefined, company: unknown): string {
  const approval = approvalOf(profile);
  return approval?.status === 'accepted' &&
    normalizeFinanceEmail(approval.email) === normalizeFinanceEmail(profile?.financeEmail) &&
    sameCompany(approval.company, company)
    ? normalizeFinanceEmail(approval.email)
    : '';
}

export const FINANCE_ANSWER_PATH = '/kewangan';

/** `#/kewangan?t=<token>&l=bm`, as the server writes it into the request mail. */
export function readFinanceLink(hash: string): { isFinanceLink: boolean; token: string; lang: 'bm' | 'en' } {
  const [path, search = ''] = hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(search);
  return { isFinanceLink: path === FINANCE_ANSWER_PATH, token: params.get('t') ?? '', lang: params.get('l') === 'en' ? 'en' : 'bm' };
}
