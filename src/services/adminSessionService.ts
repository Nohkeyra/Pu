import { signInWithEmailAndPassword, type User } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { getApiUrl } from '@/lib/api';
import { getStoredAdminToken, saveAdminToken } from '@/services/authService';
import { readAdminClaim } from '@/lib/adminClaim';

/** How long a sign-in waits for the role check before it goes on without the answer. */
export const SIGN_IN_CHECK_WAIT_MS = 8_000;
/** Later tries after a sign-in that got no answer. */
export const SIGN_IN_CHECK_RETRY_MS = [5_000, 30_000, 120_000];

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
 * biometric sign-in. Only 401/403 mean "not an admin"; all other failures throw.
 * `stillWanted` stops a late answer from saving a session after the account changed.
 */
export async function verifyAndStoreAdminSession(
  user: User,
  stillWanted: () => boolean = () => true,
): Promise<AdminSessionVerification> {
  const idToken = await user.getIdToken(true);
  const response = await fetch(getApiUrl('/api/admin/verify'), {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (response.status === 401 || response.status === 403) return { isAdmin: false };
  if (!response.ok) throw new AdminVerificationError(response.status);

  const data = await response.json().catch(() => ({})) as { claimsUpdated?: unknown };
  const token = data.claimsUpdated === true ? await user.getIdToken(true) : idToken;
  if (!stillWanted()) return { isAdmin: false };
  await saveAdminToken(token);
  return { isAdmin: true, token };
}

function retryAdminCheck(user: User, stillSignedIn: () => boolean, [delay, ...later]: number[]): void {
  if (delay === undefined) return;
  setTimeout(() => {
    if (!stillSignedIn()) return;
    verifyAndStoreAdminSession(user, stillSignedIn).catch(() => retryAdminCheck(user, stillSignedIn, later));
  }, delay);
}

/**
 * The role check that follows a sign-in on the customer door. The account is already
 * signed in, so a server that cannot answer (429, 5xx, offline, asleep) must never fail
 * that sign-in. Without an answer, an account that already carries the server's `admin`
 * claim keeps its way to the admin screens, which check again and still ask for the
 * fingerprint; anyone else goes on as a customer while the check is tried again.
 */
export async function adminSessionAfterSignIn(user: User): Promise<AdminSessionVerification> {
  const stillSignedIn = () => auth.currentUser?.uid === user.uid;
  let isLate = false;
  const check = verifyAndStoreAdminSession(user, () => !isLate || stillSignedIn());
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      check,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Admin verification timed out.')), SIGN_IN_CHECK_WAIT_MS);
      }),
    ]);
  } catch (error) {
    isLate = true;
    console.warn('[Admin Session] Could not check the admin role after sign-in:', error);
    if (await readAdminClaim(user)) {
      const token = await user.getIdToken();
      await saveAdminToken(token);
      return { isAdmin: true, token };
    }
    retryAdminCheck(user, stillSignedIn, SIGN_IN_CHECK_RETRY_MS);
    return { isAdmin: false };
  } finally {
    clearTimeout(timer);
  }
}

/** Password sign-in followed by the same server-side role check used by other providers. */
export async function signInWithPasswordAndVerifyAdmin(email: string, password: string): Promise<AdminSessionVerification & { user: User }> {
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  const session = await adminSessionAfterSignIn(user);
  return { ...session, user };
}

/**
 * A signed-in admin whose saved token is gone would be a customer on some screens and an admin
 * on others. The account's own claim decides; the token is only its saved copy. The server still
 * checks every request made with it.
 */
export async function restoreAdminToken(user: User | null): Promise<void> {
  if (!user || (await getStoredAdminToken())) return;
  if (!(await readAdminClaim(user))) return;
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) return;
  await saveAdminToken(token);
}
