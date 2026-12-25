import { signInWithEmailAndPassword, type User } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { getApiUrl } from '@/lib/api';
import { saveAdminToken } from '@/services/authService';

export interface AdminSessionVerification {
  isAdmin: boolean;
  token?: string;
}

/** HTTP failures other than an explicit authorization refusal are transient/unknown. */
export class AdminVerificationError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Admin verification failed (HTTP ${status}).`);
    this.name = 'AdminVerificationError';
    this.status = status;
  }
}

/**
 * The single trusted admin-role check used by password, email-code, Google and
 * biometric sign-in. Only 401/403 mean "not an admin"; all other failures throw
 * so callers never silently route an admin into the customer experience.
 */
export async function verifyAndStoreAdminSession(user: User): Promise<AdminSessionVerification> {
  const idToken = await user.getIdToken(true);
  const response = await fetch(getApiUrl('/api/admin/verify'), {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (response.status === 401 || response.status === 403) return { isAdmin: false };
  if (!response.ok) throw new AdminVerificationError(response.status);

  const data = await response.json().catch(() => ({})) as { claimsUpdated?: unknown };
  const token = data.claimsUpdated === true ? await user.getIdToken(true) : idToken;
  await saveAdminToken(token);
  return { isAdmin: true, token };
}

/** Password sign-in followed by the same server-side role check used by other providers. */
export async function signInWithPasswordAndVerifyAdmin(email: string, password: string): Promise<AdminSessionVerification & { user: User }> {
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  const session = await verifyAndStoreAdminSession(user);
  return { ...session, user };
}
