import type { User } from 'firebase/auth';
import { getApiUrl } from '@/lib/api';

export type FinanceEmailProblem = 'INVALID_EMAIL' | 'OWN_EMAIL' | 'NO_COMPANY' | 'DECLINED' | 'TOO_MANY' | 'UNAVAILABLE';
const PROBLEMS: readonly string[] = ['INVALID_EMAIL', 'OWN_EMAIL', 'NO_COMPANY', 'DECLINED', 'TOO_MANY'];

/**
 * Saves the finance email of the customer and lets the server ask it for its yes. Only the
 * server may write it, so nobody can mark an address as accepted. '' removes it.
 * Returns null when it went well.
 */
export async function saveFinanceEmail(
  user: User,
  body: { email: string; company?: string; lang: 'bm' | 'en'; resend?: boolean },
): Promise<FinanceEmailProblem | null> {
  try {
    const response = await fetch(getApiUrl('/api/finance-email'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify(body),
    });
    if (response.ok) return null;
    const code = (await response.json().catch(() => null))?.code;
    return PROBLEMS.includes(code) ? code : 'UNAVAILABLE';
  } catch {
    return 'UNAVAILABLE';
  }
}
