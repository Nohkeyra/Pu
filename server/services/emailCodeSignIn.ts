import { createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { getJwtSecret } from '../adminAuth.js';
import { getAdminApp, getFirestore, isFirebaseAdminIdentity } from '../firebaseAdmin.js';

/**
 * Sign-in with a six-digit code sent by e-mail, for customers without Google. Used by the
 * web app, its APK and PakHub. The result is an ordinary Firebase session with a verified
 * e-mail, so the order rule in src/lib/verifiedOrdering.ts applies to it unchanged.
 *
 * What keeps six digits safe:
 * - A code only works together with the requestId given to the device that asked for it,
 *   so a code read over a shoulder or on a lock screen is useless elsewhere.
 * - Five wrong tries end it, it lives ten minutes, and it works once. The try is counted
 *   in the same transaction that checks it, so parallel guesses gain nothing.
 * - Only keyed hashes are stored. A copy of the database gives no codes and no addresses.
 * - ADMIN_EMAILS can never sign in this way. A code is weaker than an admin's password or
 *   Google account, and Firebase custom tokens are not allowed for admins.
 * - The answer to a request is the same whether or not the address has an account.
 */
export const EMAIL_CODE_COLLECTION = 'email_sign_in_codes';
export const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
export const EMAIL_CODE_RESEND_SECONDS = 60;
const CLEANUP_AFTER_MS = 24 * 60 * 60 * 1000;
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{32}$/;
const CODE_RE = /^\d{6}$/;
// One plain address: no spaces, commas, quotes or angle brackets, so it can never become
// a list of recipients or a display name in the mail header.
const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

export function normalizeSignInEmail(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 320) return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

export function isAdminSignInEmail(email: string): boolean {
  return isFirebaseAdminIdentity({ email, email_verified: true });
}

// Its own key, derived from the server secret: a six-digit code under a plain hash could be
// found by trying all million. In production a missing secret throws, so nothing is sent.
function keyedHash(...parts: string[]): string {
  const key = Buffer.from(hkdfSync('sha256', getJwtSecret(), '', 'wawasan-email-code:v1', 32));
  return createHmac('sha256', key).update(parts.join('\n')).digest('hex');
}

const emailHash = (email: string) => keyedHash('email', email);
const codeHash = (requestId: string, email: string, code: string) => keyedHash('code', requestId, email, code);

function sameHash(a: unknown, b: string): boolean {
  if (typeof a !== 'string' || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export interface EmailCodeMail {
  to: string;
  /** null for an admin address: the mail explains how admins sign in and holds no code. */
  code: string | null;
}

/** Stores a new challenge, then mails it. Nothing usable is left behind if the mail fails. */
export async function startEmailCodeSignIn(
  email: string,
  sendCode: (mail: EmailCodeMail) => Promise<void>,
  now = Date.now(),
): Promise<{ requestId: string }> {
  const requestId = randomBytes(24).toString('base64url');
  const isAdmin = isAdminSignInEmail(email);
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const ref = getFirestore().collection(EMAIL_CODE_COLLECTION).doc(requestId);
  await ref.create({
    emailHash: emailHash(email),
    // An admin address gets a challenge that no code can answer.
    codeHash: codeHash(requestId, email, isAdmin ? randomBytes(32).toString('hex') : code),
    attempts: 0,
    expiresAtMs: now + EMAIL_CODE_TTL_MS,
  });
  try {
    await sendCode({ to: email, code: isAdmin ? null : code });
  } catch (error) {
    await ref.delete().catch(() => undefined);
    throw error;
  }
  void removeExpiredEmailCodes(now).catch(() => {
    console.warn('[EmailCode] Expired code cleanup failed.');
  });
  return { requestId };
}

export async function removeExpiredEmailCodes(now = Date.now()): Promise<number> {
  const db = getFirestore();
  const old = await db.collection(EMAIL_CODE_COLLECTION)
    .where('expiresAtMs', '<', now - CLEANUP_AFTER_MS).limit(20).get();
  if (old.empty) return 0;
  const batch = db.batch();
  for (const doc of old.docs) batch.delete(doc.ref);
  await batch.commit();
  return old.size;
}

export type EmailCodeResult =
  | { status: 'signed_in'; uid: string; customToken: string }
  | { status: 'invalid'; attemptsLeft: number }
  | { status: 'expired' }
  | { status: 'use_password' }
  | { status: 'blocked' };

/** Checks a code and spends it. The try is recorded even when two requests race. */
async function spendCode(requestId: string, email: string, code: string, now: number): Promise<EmailCodeResult | null> {
  const db = getFirestore();
  const ref = db.collection(EMAIL_CODE_COLLECTION).doc(requestId);
  return db.runTransaction(async (tx): Promise<EmailCodeResult | null> => {
    const data = (await tx.get(ref)).data();
    const attempts = Number(data?.attempts);
    if (!data || !(Number(data.expiresAtMs) > now) || !(attempts < EMAIL_CODE_MAX_ATTEMPTS)) return { status: 'expired' };
    const emailMatches = sameHash(data.emailHash, emailHash(email));
    const codeMatches = sameHash(data.codeHash, codeHash(requestId, email, code));
    if (emailMatches && codeMatches) {
      tx.delete(ref);
      return null;
    }
    tx.update(ref, { attempts: attempts + 1 });
    const attemptsLeft = EMAIL_CODE_MAX_ATTEMPTS - attempts - 1;
    return attemptsLeft > 0 ? { status: 'invalid', attemptsLeft } : { status: 'expired' };
  });
}

const authCode = (error: unknown) => (error as { code?: string } | null)?.code;

async function findUser(email: string): Promise<UserRecord | null> {
  try {
    return await getAuth(getAdminApp()).getUserByEmail(email);
  } catch (error) {
    if (authCode(error) === 'auth/user-not-found') return null;
    throw error;
  }
}

async function createVerifiedUser(email: string): Promise<string | null> {
  try {
    return (await getAuth(getAdminApp()).createUser({ email, emailVerified: true })).uid;
  } catch (error) {
    if (authCode(error) !== 'auth/email-already-exists') throw error;
    // Another device finished first. Use its account, but only if it is verified.
    const user = await findUser(email);
    return user && !user.disabled && user.emailVerified ? user.uid : null;
  }
}

/**
 * The account behind a proven address.
 *
 * An existing account whose e-mail was never verified may belong to someone else: anyone
 * can register your address with their own password and wait for you to arrive. Marking it
 * verified would share the account with them. Unless the caller is signed in to that very
 * account, it is replaced: its sessions stop at once, also in Firestore rules (which do not
 * see revoked tokens for up to an hour), and the proven owner starts a fresh account. Its
 * profile document is kept, unreachable. An unverified account can never have ordered.
 */
async function accountForProvenEmail(email: string, callerUid: string | null): Promise<{ uid: string } | EmailCodeResult> {
  const auth = getAuth(getAdminApp());
  const db = getFirestore();
  const user = await findUser(email);
  if (!user) {
    const uid = await createVerifiedUser(email);
    return uid ? { uid } : { status: 'blocked' };
  }
  if (user.disabled || user.customClaims?.admin === true) return { status: 'blocked' };
  if (user.emailVerified) {
    const deleting = await db.collection('account_deletions').doc(user.uid).get();
    return deleting.exists ? { status: 'blocked' } : { uid: user.uid };
  }
  if (callerUid === user.uid) {
    await auth.updateUser(user.uid, { emailVerified: true });
    return { uid: user.uid };
  }
  // Only possible for an account older than the verified-e-mail rule. Never orphan orders.
  for (const field of ['userId', 'uid'] as const) {
    if (!(await db.collection('orders').where(field, '==', user.uid).limit(1).get()).empty) return { status: 'use_password' };
  }
  await db.collection('account_deletions').doc(user.uid).set({ status: 'replaced', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  const profile = db.collection('users').doc(user.uid);
  if ((await profile.get()).exists) await profile.update({ fcmToken: FieldValue.delete(), fcmApp: FieldValue.delete() });
  await auth.deleteUser(user.uid);
  const uid = await createVerifiedUser(email);
  return uid ? { uid } : { status: 'blocked' };
}

export async function finishEmailCodeSignIn(
  input: { requestId: unknown; email: unknown; code: unknown; callerUid?: string | null },
  now = Date.now(),
): Promise<EmailCodeResult> {
  const email = normalizeSignInEmail(input.email);
  const code = typeof input.code === 'string' ? input.code.replace(/[\s-]/g, '') : '';
  if (!email || typeof input.requestId !== 'string' || !REQUEST_ID_RE.test(input.requestId)) return { status: 'expired' };
  // Not six digits is a typing slip, not a guess: it costs no try.
  if (!CODE_RE.test(code)) return { status: 'invalid', attemptsLeft: EMAIL_CODE_MAX_ATTEMPTS };
  const refused = await spendCode(input.requestId, email, code, now);
  if (refused) return refused;
  // ADMIN_EMAILS may have changed since the code was sent.
  if (isAdminSignInEmail(email)) return { status: 'blocked' };
  const account = await accountForProvenEmail(email, input.callerUid ?? null);
  if (!('uid' in account)) return account;
  return { status: 'signed_in', uid: account.uid, customToken: await getAuth(getAdminApp()).createCustomToken(account.uid) };
}
