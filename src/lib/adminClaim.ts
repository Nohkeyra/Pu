import type { User } from 'firebase/auth';

/**
 * Reads the server-set `admin` claim from the signed-in account's ID token.
 * ADMIN_EMAILS on the server is the only source of the role; the app keeps no list of
 * admin e-mails. Use this to show or hide UI only: the server checks every request.
 */
export async function readAdminClaim(user: Pick<User, 'getIdTokenResult'> | null | undefined): Promise<boolean> {
  if (!user || typeof user.getIdTokenResult !== 'function') return false;
  try {
    return (await user.getIdTokenResult()).claims.admin === true;
  } catch {
    return false;
  }
}
