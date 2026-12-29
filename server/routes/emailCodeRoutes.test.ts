import type { Server } from 'node:http';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeUser { uid: string; email: string; emailVerified: boolean; disabled?: boolean; customClaims?: Record<string, unknown> }

const h = vi.hoisted(() => ({
  users: new Map<string, unknown>(),
  tokens: new Map<string, string>(),
  sent: [] as Array<{ to: { address: string }; subject: string; text: string; html: string }>,
  failMail: false,
  createCustomToken: vi.fn(),
}));

vi.mock('../config.js', async importOriginal => {
  const config = await importOriginal<typeof import('../config.js')>();
  return { ...config, firebaseConfig: { ...config.firebaseConfig, projectId: 'wawasan-staging-test' } };
});
vi.mock('firebase-admin/app', async importOriginal => ({
  ...await importOriginal<typeof import('firebase-admin/app')>(),
  getApps: () => [{}],
}));
vi.mock('firebase-admin/auth', () => {
  const users = h.users as Map<string, FakeUser>;
  const fail = (code: string) => Object.assign(new Error(code), { code });
  let created = 0;
  return {
    getAuth: () => ({
      getUserByEmail: async (email: string) => {
        const user = [...users.values()].find(u => u.email === email);
        if (!user) throw fail('auth/user-not-found');
        return user;
      },
      createUser: async ({ email, emailVerified }: FakeUser) => {
        if ([...users.values()].some(u => u.email === email)) throw fail('auth/email-already-exists');
        const user = { uid: `new_${++created}`, email, emailVerified };
        users.set(user.uid, user);
        return user;
      },
      updateUser: async (uid: string, change: Partial<FakeUser>) => { users.set(uid, { ...users.get(uid)!, ...change }); },
      deleteUser: async (uid: string) => { users.delete(uid); },
      createCustomToken: h.createCustomToken,
      verifyIdToken: async (token: string) => {
        const user = users.get(h.tokens.get(token) ?? '');
        if (!user) throw fail('auth/argument-error');
        return { uid: user.uid, email: user.email, email_verified: user.emailVerified, auth_time: 1 };
      },
    }),
  };
});
vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ sendMail: async (mail: (typeof h.sent)[number]) => {
    if (h.failMail) throw new Error('SMTP down');
    h.sent.push(mail);
  } }) },
}));

import { getFirestore, isFirebaseAdminIdentity } from '../firebaseAdmin.js';
import { evaluateVerifiedOrderAccess } from '../../src/lib/verifiedOrdering.js';
import {
  EMAIL_CODE_COLLECTION, EMAIL_CODE_MAX_ATTEMPTS, EMAIL_CODE_TTL_MS,
  finishEmailCodeSignIn, normalizeSignInEmail, removeExpiredEmailCodes,
} from '../services/emailCodeSignIn.js';
import { cleanupExpiredRateLimits } from '../distributedRateLimit.js';
import emailCodeRoutes, { emailCodeDailyLimit } from './emailCodeRoutes.js';

const users = h.users as Map<string, FakeUser>;
const db = () => getFirestore();
let server: Server;
let base: string;
let address = 0;
/** Limits are per address and live in the shared in-memory store, so each test uses its own. */
const freshEmail = () => `pelanggan${++address}@example.com`;

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${base}/api/auth/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, body: await res.json() as Record<string, any> };
}
const lastCode = () => /\b(\d{6})\b/.exec(h.sent.at(-1)?.subject ?? '')?.[1] ?? '';
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');
async function askForCode(email: string, lang = 'bm') {
  const res = await post('email-code', { email, lang });
  expect(res.status).toBe(202);
  return { requestId: res.body.requestId as string, code: lastCode(), res };
}

describe('sign-in with an e-mailed code', () => {
  beforeEach(async () => {
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    vi.stubEnv('ADMIN_JWT_SECRET', 'test-email-code-secret');
    vi.stubEnv('SMTP_USER', 'smtp-user');
    vi.stubEnv('SMTP_PASS', 'smtp-pass');
    vi.stubEnv('EMAIL_CODE_DAILY_LIMIT', '10000');
    users.clear(); h.tokens.clear(); h.sent.length = 0; h.failMail = false;
    h.createCustomToken.mockReset().mockImplementation(async (uid: string) => `custom:${uid}`);
    // The per-IP limits count every test's requests together; start each test from zero.
    await cleanupExpiredRateLimits(Date.now() + 48 * 60 * 60 * 1000);
    const app = express();
    app.use(express.json());
    app.use('/api', emailCodeRoutes);
    await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterEach(async () => {
    await new Promise(resolve => server.close(resolve));
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('signs a new customer in with a verified e-mail that satisfies the order rule', async () => {
    const email = freshEmail();
    const { requestId, code } = await askForCode(`  ${email.toUpperCase()} `);
    expect(h.sent[0].to.address).toBe(email);
    const done = await post('email-code/verify', { requestId, email, code });
    expect(done.status).toBe(200);
    const user = [...users.values()].find(u => u.email === email)!;
    expect(done.body).toEqual({ success: true, customToken: `custom:${user.uid}` });
    expect(evaluateVerifiedOrderAccess({ uid: user.uid, emailVerified: user.emailVerified })).toMatchObject({ allowed: true });
    // No claims travel in the token: it can never carry a role.
    expect(h.createCustomToken).toHaveBeenCalledWith(user.uid);
  });

  it('opens the existing account when the address was already verified, and accepts a spaced code', async () => {
    const email = freshEmail();
    users.set('known', { uid: 'known', email, emailVerified: true });
    const { requestId, code } = await askForCode(email);
    const done = await post('email-code/verify', { requestId, email, code: ` ${code.slice(0, 3)} ${code.slice(3)}` });
    expect(done.body.customToken).toBe('custom:known');
    expect(users.size).toBe(1);
  });

  it('works once only', async () => {
    const email = freshEmail();
    const { requestId, code } = await askForCode(email);
    expect((await post('email-code/verify', { requestId, email, code })).status).toBe(200);
    expect(await post('email-code/verify', { requestId, email, code })).toMatchObject({ status: 410, body: { code: 'CODE_EXPIRED' } });
    expect(h.createCustomToken).toHaveBeenCalledTimes(1);
  });

  it('signs in once when the same code arrives twice at the same moment', async () => {
    const email = freshEmail();
    const { requestId, code } = await askForCode(email);
    const both = await Promise.all([1, 2].map(() => post('email-code/verify', { requestId, email, code })));
    expect(both.map(r => r.status).sort()).toEqual([200, 410]);
  });

  it('ends after five wrong tries, even with the right code or in parallel', async () => {
    const email = freshEmail();
    const { requestId, code } = await askForCode(email);
    const tries = await Promise.all(Array.from({ length: EMAIL_CODE_MAX_ATTEMPTS }, () =>
      post('email-code/verify', { requestId, email, code: wrong(code) })));
    expect(tries.map(r => r.body.attemptsLeft).filter(n => n !== undefined).sort()).toEqual([1, 2, 3, 4]);
    expect(tries.filter(r => r.status === 410)).toHaveLength(1);
    expect((await post('email-code/verify', { requestId, email, code })).status).toBe(410);
    expect(h.createCustomToken).not.toHaveBeenCalled();
  });

  it('does not spend a try on something that is not six digits', async () => {
    const email = freshEmail();
    const { requestId, code } = await askForCode(email);
    for (const slip of ['', '12345', '1234567', 'abcdef', 123456, null])
      expect((await post('email-code/verify', { requestId, email, code: slip })).body).toMatchObject({ code: 'CODE_INVALID', attemptsLeft: 5 });
    expect((await post('email-code/verify', { requestId, email, code })).status).toBe(200);
  });

  it('expires after ten minutes', async () => {
    const email = freshEmail();
    const { requestId, code } = await askForCode(email);
    expect(await finishEmailCodeSignIn({ requestId, email, code }, Date.now() + EMAIL_CODE_TTL_MS + 1)).toEqual({ status: 'expired' });
  });

  it('only works on the device that asked, and only for the address it was sent to', async () => {
    const victim = freshEmail();
    const attacker = freshEmail();
    const forVictim = await askForCode(victim);
    const forAttacker = await askForCode(attacker);
    // The attacker has the victim's code but another request.
    expect((await post('email-code/verify', { requestId: forAttacker.requestId, email: victim, code: forVictim.code })).status).toBe(400);
    // The attacker's own proven code cannot be spent on the victim's address.
    expect((await post('email-code/verify', { requestId: forAttacker.requestId, email: victim, code: forAttacker.code })).status).toBe(400);
    expect((await post('email-code/verify', { requestId: 'x'.repeat(32), email: victim, code: forVictim.code })).status).toBe(410);
    expect(h.createCustomToken).not.toHaveBeenCalled();
    // None of this used up the victim's code.
    expect((await post('email-code/verify', { requestId: forVictim.requestId, email: victim, code: forVictim.code })).status).toBe(200);
  });

  it('answers the same whether or not the address has an account', async () => {
    const known = freshEmail();
    users.set('known', { uid: 'known', email: known, emailVerified: true });
    const a = await askForCode(known);
    const mailA = h.sent.at(-1)!;
    const b = await askForCode(freshEmail());
    const mailB = h.sent.at(-1)!;
    const shape = (body: Record<string, unknown>) => ({ ...body, requestId: String(body.requestId).length });
    expect(shape(a.res.body)).toEqual(shape(b.res.body));
    expect(mailA.text.replace(a.code, '')).toBe(mailB.text.replace(b.code, ''));
  });

  it('stores neither the code nor the address', async () => {
    const email = freshEmail();
    const { requestId, code } = await askForCode(email);
    const stored = JSON.stringify((await db().collection(EMAIL_CODE_COLLECTION).doc(requestId).get()).data());
    expect(stored).not.toContain(code);
    expect(stored).not.toContain(email);
  });

  it('never logs a code or a full address', async () => {
    const logged: unknown[] = [];
    for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...args) => { logged.push(args); });
    const email = freshEmail();
    const { requestId, code } = await askForCode(email);
    await post('email-code/verify', { requestId, email, code: wrong(code) });
    h.failMail = true;
    await post('email-code', { email });
    const text = JSON.stringify(logged);
    expect(text).not.toContain(code);
    expect(text).not.toContain(email);
  });

  describe('an administrator address', () => {
    it('gets no code, looks like any other address, and nothing can sign in to it', async () => {
      users.set('noh', { uid: 'noh', email: 'admin@wawasan.test', emailVerified: true, customClaims: { admin: true } });
      const res = await post('email-code', { email: 'Admin@Wawasan.test', lang: 'bm' });
      expect(res.status).toBe(202);
      expect(Object.keys(res.body).sort()).toEqual(['expiresInSeconds', 'requestId', 'resendAfterSeconds', 'success']);
      expect(lastCode()).toBe('');
      expect(h.sent[0].text).toContain('Tiada kod dikeluarkan');
      for (let i = 0; i < 6; i++) await post('email-code/verify', { requestId: res.body.requestId, email: 'admin@wawasan.test', code: `00000${i}` });
      expect(h.createCustomToken).not.toHaveBeenCalled();
    });

    it('is refused even if it became an administrator after the code was sent', async () => {
      const email = freshEmail();
      const { requestId, code } = await askForCode(email);
      vi.stubEnv('ADMIN_EMAILS', email);
      expect((await post('email-code/verify', { requestId, email, code })).body.code).toBe('ACCOUNT_BLOCKED');
      expect(isFirebaseAdminIdentity({ email, email_verified: true })).toBe(true);
      expect(h.createCustomToken).not.toHaveBeenCalled();
    });

    it('is refused when the account still carries the admin role', async () => {
      const email = freshEmail();
      users.set('was_admin', { uid: 'was_admin', email, emailVerified: true, customClaims: { admin: true } });
      const { requestId, code } = await askForCode(email);
      expect((await post('email-code/verify', { requestId, email, code })).status).toBe(403);
    });
  });

  describe('an account whose address was never verified', () => {
    it('is replaced, so whoever registered it first is shut out of the real owner’s account', async () => {
      const email = freshEmail();
      users.set('squatter', { uid: 'squatter', email, emailVerified: false });
      h.tokens.set('squatter-token', 'squatter');
      await db().collection('users').doc('squatter').set({ email, name: 'Squatter', fcmToken: 'squatter-phone', fcmApp: 'pakhub' });
      const { requestId, code } = await askForCode(email);
      const done = await post('email-code/verify', { requestId, email, code });
      expect(done.status).toBe(200);
      expect(done.body.customToken).not.toBe('custom:squatter');
      expect(users.has('squatter')).toBe(false);
      // Firestore rules read this marker, so the old session loses access at once.
      expect((await db().collection('account_deletions').doc('squatter').get()).data()?.status).toBe('replaced');
      // The profile document is kept, but its phone no longer gets this address's updates.
      const profile = (await db().collection('users').doc('squatter').get()).data()!;
      expect(profile.name).toBe('Squatter');
      expect(profile).not.toHaveProperty('fcmToken');
    });

    it('is kept and verified when the caller is signed in to that same account', async () => {
      const email = freshEmail();
      users.set('mine', { uid: 'mine', email, emailVerified: false });
      h.tokens.set('my-token', 'mine');
      const { requestId, code } = await askForCode(email);
      const done = await post('email-code/verify', { requestId, email, code }, { Authorization: 'Bearer my-token' });
      expect(done.body.customToken).toBe('custom:mine');
      expect(users.get('mine')!.emailVerified).toBe(true);
    });

    it('is not kept for a session of some other account', async () => {
      const email = freshEmail();
      users.set('squatter', { uid: 'squatter', email, emailVerified: false });
      users.set('other', { uid: 'other', email: freshEmail(), emailVerified: true });
      h.tokens.set('other-token', 'other');
      const { requestId, code } = await askForCode(email);
      const done = await post('email-code/verify', { requestId, email, code }, { Authorization: 'Bearer other-token' });
      expect(done.body.customToken).toMatch(/^custom:new_/);
    });

    it('asks for the password instead when that old account has orders', async () => {
      const email = freshEmail();
      const uid = `legacy_${address}`;
      users.set(uid, { uid, email, emailVerified: false });
      await db().collection('orders').doc(`order_${uid}`).set({ userId: uid });
      const { requestId, code } = await askForCode(email);
      expect((await post('email-code/verify', { requestId, email, code })).body.code).toBe('USE_PASSWORD');
      expect(users.has(uid)).toBe(true);
    });
  });

  it('refuses disabled accounts and accounts being deleted', async () => {
    const disabled = freshEmail();
    users.set('off', { uid: 'off', email: disabled, emailVerified: true, disabled: true });
    const one = await askForCode(disabled);
    expect((await post('email-code/verify', { requestId: one.requestId, email: disabled, code: one.code })).status).toBe(403);
    const leaving = freshEmail();
    users.set('leaving', { uid: 'leaving', email: leaving, emailVerified: true });
    await db().collection('account_deletions').doc('leaving').set({ status: 'deleting' });
    const two = await askForCode(leaving);
    expect((await post('email-code/verify', { requestId: two.requestId, email: leaving, code: two.code })).status).toBe(403);
  });

  it('sends at most five codes an hour to one address, without saying how many were used', async () => {
    const email = freshEmail();
    for (let i = 0; i < 5; i++) {
      const res = await post('email-code', { email });
      expect(res.status).toBe(202);
    }
    const sixth = await post('email-code', { email: email.toUpperCase() });
    expect(sixth).toMatchObject({ status: 429, body: { code: 'TOO_MANY_REQUESTS' } });
    expect(h.sent).toHaveLength(5);
  });

  it('stops at the daily total so invoices keep their share of the mail quota', async () => {
    vi.stubEnv('EMAIL_CODE_DAILY_LIMIT', '2');
    await askForCode(freshEmail());
    await askForCode(freshEmail());
    expect(await post('email-code', { email: freshEmail() })).toMatchObject({ status: 503, body: { code: 'EMAIL_CODE_UNAVAILABLE' } });
    expect(h.sent).toHaveLength(2);
    vi.stubEnv('EMAIL_CODE_DAILY_LIMIT', 'abc');
    expect(emailCodeDailyLimit()).toBe(100);
  });

  it('limits requests and guesses from one connection', async () => {
    for (let i = 0; i < 10; i++) await post('email-code', { email: freshEmail() });
    expect((await post('email-code', { email: freshEmail() })).status).toBe(429);
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await post('email-code/verify', { requestId: 'y'.repeat(32), email: freshEmail(), code: '123456' })).status;
    expect(last).toBe(429);
  });

  it('limits one connection for the day, so it cannot use up everyone\'s codes', async () => {
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 10; i++) await askForCode(freshEmail());
      // The fifteen minutes pass; the day does not.
      await cleanupExpiredRateLimits(Date.now() + 16 * 60 * 1000, { gracePeriodMs: 0 });
    }
    expect(await post('email-code', { email: freshEmail() })).toMatchObject({ status: 429, body: { code: 'TOO_MANY_REQUESTS' } });
    expect(h.sent).toHaveLength(30);
  });

  it('leaves nothing behind when the mail cannot be sent, and says so', async () => {
    h.failMail = true;
    const before = (await db().collection(EMAIL_CODE_COLLECTION).get()).size;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await post('email-code', { email: freshEmail() })).toMatchObject({ status: 503, body: { code: 'EMAIL_CODE_UNAVAILABLE' } });
    expect((await db().collection(EMAIL_CODE_COLLECTION).get()).size).toBe(before);
  });

  it('is off, not open, without mail settings', async () => {
    vi.stubEnv('SMTP_PASS', '');
    expect((await post('email-code', { email: freshEmail() })).status).toBe(503);
  });

  it.each(['', 'aina', 'a@b', 'a@b.com,c@d.com', 'Aina <a@b.com>', 'a b@c.com', 'a@b.com\r\nBcc: x@y.com', 'a@-b.com', `${'a'.repeat(65)}@b.com`, 5, null, ['a@b.com']])(
    'refuses %j as an address', async (value) => {
      expect(normalizeSignInEmail(value)).toBeNull();
      expect((await post('email-code', { email: value })).status).toBe(400);
      expect(h.sent).toHaveLength(0);
    });

  it('removes challenges a day after they expired', async () => {
    const { requestId } = await askForCode(freshEmail());
    // Twenty at a time, so a sign-in never waits on a long clean-up.
    const later = Date.now() + EMAIL_CODE_TTL_MS + 25 * 60 * 60 * 1000;
    while (await removeExpiredEmailCodes(later) > 0);
    expect((await db().collection(EMAIL_CODE_COLLECTION).doc(requestId).get()).exists).toBe(false);
  });
});
