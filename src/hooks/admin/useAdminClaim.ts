import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { readAdminClaim } from '@/lib/adminClaim';

/**
 * True when the server has marked this account as an admin. ADMIN_EMAILS on the server is
 * the only source of the role; the app never keeps its own list of admin e-mails. This is
 * for showing or hiding UI only: the server checks every admin request itself.
 */
export function useAdminClaim(user: User | null): boolean {
  const [isAdminAccount, setIsAdminAccount] = useState(false);
  useEffect(() => {
    let active = true;
    void readAdminClaim(user).then((value) => {
      if (active) setIsAdminAccount(value);
    });
    return () => {
      active = false;
    };
  }, [user]);
  return isAdminAccount;
}
