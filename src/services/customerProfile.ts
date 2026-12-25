import type { User } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/firebaseConfig';

/**
 * Gives a new account its minimal profile document. Never replaces an existing profile,
 * its orders or history. Returns false when Firestore could not be reached: the sign-in
 * itself still stands.
 */
export async function createCustomerProfileIfMissing(user: User): Promise<boolean> {
  try {
    const userRef = doc(db, 'users', user.uid);
    if ((await getDoc(userRef)).exists()) return true;
    await setDoc(userRef, {
      uid: user.uid,
      name: user.displayName || '',
      email: user.email || '',
      contact: '',
      to: '',
      attn: '',
      department: '',
      division: '',
      initials: '',
      initialIdentifier: '',
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    return true;
  } catch (error) {
    console.warn('Sign-in succeeded; profile sync was unavailable:', error);
    return false;
  }
}
