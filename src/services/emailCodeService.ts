import { signInWithCustomToken, type User } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { getApiUrl } from '@/lib/api';
import { createCustomerProfileIfMissing } from '@/services/customerProfile';
import { verifyAndStoreAdminSession } from '@/services/adminSessionService';

/**
 * Sign-in with a six-digit code sent by e-mail. The server does the checking
 * (server/services/emailCodeSignIn.ts); this only carries the request and the answer.
 */
export type EmailCodeErrorCode =
  | 'INVALID_EMAIL' | 'TOO_MANY_REQUESTS' | 'EMAIL_CODE_UNAVAILABLE'
  | 'CODE_INVALID' | 'CODE_EXPIRED' | 'USE_PASSWORD' | 'ACCOUNT_BLOCKED' | 'OFFLINE';

export class EmailCodeError extends Error {
  code: EmailCodeErrorCode;
  attemptsLeft?: number;
  constructor(code: EmailCodeErrorCode, attemptsLeft?: number) {
    super(code);
    this.name = 'EmailCodeError';
    this.code = code;
    this.attemptsLeft = attemptsLeft;
  }
}

export interface EmailCodeRequest {
  requestId: string;
  email: string;
  expiresAt: number;
  resendAt: number;
}

const KNOWN: ReadonlySet<string> = new Set<EmailCodeErrorCode>([
  'INVALID_EMAIL', 'TOO_MANY_REQUESTS', 'EMAIL_CODE_UNAVAILABLE', 'CODE_INVALID', 'CODE_EXPIRED', 'USE_PASSWORD', 'ACCOUNT_BLOCKED',
]);
const PENDING_KEY = 'wawasan_email_code_request';
// The free server can take most of a minute to wake up.
const TIMEOUT_MS = 70_000;

async function post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(getApiUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new EmailCodeError('OFFLINE');
  }
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (response.ok) return data;
  if (typeof data.code === 'string' && KNOWN.has(data.code)) {
    throw new EmailCodeError(data.code as EmailCodeErrorCode, typeof data.attemptsLeft === 'number' ? data.attemptsLeft : undefined);
  }
  // The general API limit, an older server without this route, or a gateway error.
  throw new EmailCodeError(response.status === 429 ? 'TOO_MANY_REQUESTS' : 'EMAIL_CODE_UNAVAILABLE');
}

/** Keeps the request (never the code) for this tab, so a reload while the customer is in
 *  the mail app does not make the code they come back with useless. */
function rememberRequest(request: EmailCodeRequest | null): void {
  try {
    if (request) sessionStorage.setItem(PENDING_KEY, JSON.stringify(request));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage blocked: the open form still holds the request.
  }
}

export function pendingEmailCodeRequest(now = Date.now()): EmailCodeRequest | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null') as Partial<EmailCodeRequest> | null;
    if (typeof value?.requestId !== 'string' || typeof value.email !== 'string'
      || typeof value.expiresAt !== 'number' || typeof value.resendAt !== 'number' || value.expiresAt <= now) return null;
    return { requestId: value.requestId, email: value.email, expiresAt: value.expiresAt, resendAt: value.resendAt };
  } catch {
    return null;
  }
}

export function forgetEmailCodeRequest(): void {
  rememberRequest(null);
}

export async function requestEmailCode(email: string, language: 'bm' | 'en'): Promise<EmailCodeRequest> {
  const address = email.trim().toLowerCase();
  const data = await post('/api/auth/email-code', { email: address, lang: language });
  if (typeof data.requestId !== 'string') throw new EmailCodeError('EMAIL_CODE_UNAVAILABLE');
  const now = Date.now();
  const request = {
    requestId: data.requestId,
    email: address,
    expiresAt: now + (Number(data.expiresInSeconds) || 600) * 1000,
    resendAt: now + (Number(data.resendAfterSeconds) || 60) * 1000,
  };
  rememberRequest(request);
  return request;
}

/**
 * Checks the code and signs in. Someone already signed in to an unverified account keeps
 * that account: its session goes along, so the server verifies it instead of opening a new one.
 */
export async function signInWithEmailCode(request: Pick<EmailCodeRequest, 'requestId' | 'email'>, code: string): Promise<User> {
  const current = auth.currentUser;
  const headers = current ? { Authorization: `Bearer ${await current.getIdToken()}` } : undefined;
  let data: Record<string, unknown>;
  try {
    data = await post('/api/auth/email-code/verify', { requestId: request.requestId, email: request.email, code }, headers);
  } catch (error) {
    if (error instanceof EmailCodeError && error.code !== 'CODE_INVALID' && error.code !== 'OFFLINE') rememberRequest(null);
    throw error;
  }
  rememberRequest(null);
  if (typeof data.customToken !== 'string') throw new EmailCodeError('EMAIL_CODE_UNAVAILABLE');
  try {
    const { user } = await signInWithCustomToken(auth, data.customToken);
    // Save the admin token before the form's success callback navigates to /app.
    await verifyAndStoreAdminSession(user);
    await createCustomerProfileIfMissing(user);
    return user;
  } catch (error) {
    if ((error as { code?: string })?.code === 'auth/network-request-failed') throw new EmailCodeError('OFFLINE');
    throw error;
  }
}
