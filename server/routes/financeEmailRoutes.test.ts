import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeUser { uid: string; email: string; email_verified: boolean }
const h = vi.hoisted(() => ({
  users: new Map<string, unknown>(),
  sent: [] as Array<{ to: { address: string }; subject: string; text: string; html: string }>,
  failMail: false,
}));

vi.mock('../config.js', async importOriginal => {
  const config = await importOriginal<typeof import('../config.js')>();
  return { ...config, firebaseConfig: { ...config.firebaseConfig, projectId: 'wawasan-staging-test' } };
});
vi.mock('firebase-admin/app', async importOriginal => ({
  ...await importOriginal<typeof import('firebase-admin/app')>(),
  getApps: () => [{}],
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: async (token: string) => {
      const user = h.users.get(token);
      if (!user) throw Object.assign(new Error('bad token'), { code: 'auth/argument-error' });
      return { ...user, auth_time: 1 };
    },
  }),
}));
vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ sendMail: async (mail: (typeof h.sent)[number]) => {
    if (h.failMail) throw new Error('SMTP down');
    h.sent.push(mail);
  } }) },
}));

import { getFirestore } from '../firebaseAdmin.js';
import { FINANCE_REQUEST_TTL_MS, financeEmailState } from '../../src/lib/financeEmailApproval.js';
import { FINANCE_REQUESTS, REMIND_AFTER_MS, plainMailName, remindFinanceOffices, saveFinanceEmail, answerFinanceRequest } from '../services/financeEmail.js';
import financeEmailRoutes from './financeEmailRoutes.js';

const db = () => getFirestore();
let server: Server;
let base: string;
let count = 0;

/** Every test has its own customer and finance office: limits are counted per address. */
async function customer(profile: Record<string, unknown> = { to: 'Contoh Sdn Bhd' }) {
  const n = ++count;
  const user: FakeUser = { uid: `cust_${n}`, email: `ahmad${n}@example.com`, email_verified: true };
  h.users.set(`token_${n}`, user);
  await db().collection('users').doc(user.uid).set({ uid: user.uid, name: 'Ahmad', email: user.email, ...profile });
  return { ...user, token: `token_${n}`, finance: `kewangan${n}@example.com`, profile: async () => (await db().collection('users').doc(user.uid).get()).data() as Record<string, any> };
}
async function call(path: string, body: unknown, token?: string) {
  const res = await fetch(`${base}/api/finance-email${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() as Record<string, any> };
}
const linkToken = (mail = h.sent.at(-1)) => /#\/kewangan\?t=([A-Za-z0-9_-]{43})&l=(bm|en)/.exec(mail?.text ?? '')?.[1] ?? '';
const order = (id: string, data: Record<string, unknown>) => db().collection('orders').doc(id).set({ to: 'Contoh Sdn Bhd', status: 'pending', ...data });
const financeOf = async (id: string) => (await db().collection('orders').doc(id).get()).data()?.financeEmail;

describe('finance e-mail request', () => {
  beforeAll(async () => {
    vi.stubEnv('SMTP_USER', 'test');
    vi.stubEnv('SMTP_PASS', 'test');
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', '/unused-test-credential');
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    vi.stubEnv('ADMIN_JWT_SECRET', 'test-finance-email-secret');
    const app = express().use(express.json()).use('/api', financeEmailRoutes);
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => { server.close(); vi.unstubAllEnvs(); });
  beforeEach(async () => {
    h.sent.length = 0;
    h.failMail = false;
    // The limit for everyone is tested on its own.
    for (const doc of (await db().collection(FINANCE_REQUESTS).get()).docs) await doc.ref.delete();
  });

  it('asks once, waits, and turns accepted only by a press on the page', async () => {
    const c = await customer();
    await order(`${c.uid}_open`, { userId: c.uid });
    await order(`${c.uid}_billed`, { userId: c.uid, status: 'billed', officialInvoiceNo: 'RW260001' });
    await order(`${c.uid}_other`, { userId: c.uid, to: 'Lain Sdn Bhd' });
    await order(`${c.uid}_stranger`, { userId: 'someone_else' });

    const saved = await call('', { email: ` ${c.finance.toUpperCase()} `, company: 'Contoh Sdn Bhd', lang: 'bm' }, c.token);
    expect(saved).toMatchObject({ status: 200, body: { financeEmail: c.finance, state: 'waiting', canAskAgain: false } });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ to: { name: '', address: c.finance }, subject: 'Boleh kami hantar invois Contoh Sdn Bhd ke e-mel ini?' });
    expect(h.sent[0].text).toContain('Ahmad dari Contoh Sdn Bhd');
    // Saving the profile again sends nothing new.
    await call('', { email: c.finance, company: 'Contoh Sdn Bhd' }, c.token);
    await call('', { email: c.finance, company: 'Contoh Sdn Bhd', resend: true }, c.token);
    expect(h.sent).toHaveLength(1);

    const token = linkToken();
    // A mail scanner opens the link: nothing changes.
    expect((await call('/view', { token })).body).toMatchObject({ state: 'open', email: c.finance, company: 'Contoh Sdn Bhd', requester: 'Ahmad' });
    expect(financeEmailState(await c.profile())).toBe('waiting');
    expect(await financeOf(`${c.uid}_open`)).toBeUndefined();

    expect((await call('/answer', { token, accept: true })).body.state).toBe('accepted');
    expect(financeEmailState(await c.profile())).toBe('accepted');
    expect(await financeOf(`${c.uid}_open`)).toBe(c.finance);
    for (const id of ['billed', 'other', 'stranger']) expect(await financeOf(`${c.uid}_${id}`)).toBeUndefined();
    // The first answer counts.
    expect((await call('/answer', { token, accept: false })).body.state).toBe('accepted');
    expect(financeEmailState(await c.profile())).toBe('accepted');
  });

  it('never keeps the token, and the sign-in address stays as it was', async () => {
    const c = await customer();
    await call('', { email: c.finance }, c.token);
    const stored = JSON.stringify([(await db().collection(FINANCE_REQUESTS).get()).docs.map((d) => [d.id, d.data()]), await c.profile()]);
    expect(linkToken()).toHaveLength(43);
    expect(stored).not.toContain(linkToken());
    expect((await c.profile()).email).toBe(c.email);
  });

  it('is not asked again after a no', async () => {
    const c = await customer();
    await call('', { email: c.finance }, c.token);
    expect((await call('/answer', { token: linkToken(), accept: false })).body.state).toBe('declined');
    expect(financeEmailState(await c.profile())).toBe('declined');
    expect(await call('', { email: c.finance, resend: true }, c.token)).toMatchObject({ status: 409, body: { code: 'DECLINED' } });
    expect(h.sent).toHaveLength(1);
  });

  it('a new address closes the old link and takes the old address off open orders', async () => {
    const c = await customer();
    await order(`${c.uid}_open`, { userId: c.uid });
    await call('', { email: c.finance }, c.token);
    const first = linkToken();
    await call('/answer', { token: first, accept: true });
    expect(await financeOf(`${c.uid}_open`)).toBe(c.finance);

    expect((await call('', { email: `baru.${c.finance}` }, c.token)).body.state).toBe('waiting');
    expect(await financeOf(`${c.uid}_open`)).toBeUndefined();
    const second = linkToken();
    await call('', { email: `lagi.${c.finance}` }, c.token);
    expect((await call('/answer', { token: second, accept: true })).body.state).toBe('closed');
    expect(financeEmailState(await c.profile())).toBe('waiting');

    expect((await call('', { email: '' }, c.token)).body).toMatchObject({ financeEmail: '', state: 'none' });
    expect(await c.profile()).not.toHaveProperty('financeEmailApproval');
  });

  it('refuses what is not one plain address, the own address, and anyone not signed in', async () => {
    const c = await customer();
    for (const email of ['a@b.com,c@d.com', 'Bos <a@b.com>', 'a@b.com\r\nBcc: c@d.com', 'kewangan'])
      expect(await call('', { email }, c.token)).toMatchObject({ status: 400, body: { code: 'INVALID_EMAIL' } });
    expect((await call('', { email: c.email }, c.token)).body.code).toBe('OWN_EMAIL');
    expect((await call('', { email: c.finance })).status).toBe(401);
    h.users.set('unverified', { uid: 'u', email: 'u@example.com', email_verified: false });
    expect((await call('', { email: c.finance }, 'unverified')).status).toBe(403);
    const none = await customer({});
    expect((await call('', { email: none.finance }, none.token)).body.code).toBe('NO_COMPANY');
    expect((await call('/view', { token: 'x'.repeat(43) })).body.state).toBe('closed');
    expect((await call('/answer', { token: ['a'], accept: true })).body.state).toBe('closed');
    expect((await call('/answer', { token: 'x', accept: 'yes' })).status).toBe(400);
    expect(h.sent).toHaveLength(0);
  });

  it('counts requests per customer, per address and for everyone', async () => {
    const c = await customer();
    for (let i = 0; i < 5; i += 1) expect((await call('', { email: `k${i}.${c.finance}` }, c.token)).status).toBe(200);
    expect(await call('', { email: `k9.${c.finance}` }, c.token)).toMatchObject({ status: 429, body: { code: 'TOO_MANY' } });
    const shared = 'kongsi@example.com';
    for (let i = 0; i < 3; i += 1) expect((await call('', { email: shared }, (await customer()).token)).status).toBe(200);
    expect((await call('', { email: shared }, (await customer()).token)).status).toBe(429);
    for (let i = 0; i < 32; i += 1) await db().collection(FINANCE_REQUESTS).doc(`fill_${i}`).set({ uid: 'x', email: 'x', createdAtMs: Date.now() });
    const last = await customer();
    expect((await call('', { email: last.finance }, last.token)).status).toBe(429);
    expect(h.sent).toHaveLength(8);
  });

  it('says that nothing was sent when the mail server fails, and can be asked again', async () => {
    const c = await customer();
    h.failMail = true;
    expect((await call('', { email: c.finance }, c.token)).body).toMatchObject({ financeEmail: c.finance, state: 'unanswered', canAskAgain: true });
    h.failMail = false;
    expect((await call('', { email: c.finance, resend: true }, c.token)).body.state).toBe('waiting');
    expect(h.sent).toHaveLength(1);
  });

  it('reminds once after two days with the same link, and never after an answer', async () => {
    const send = vi.fn<(mail: { to: string; token: string; isReminder: boolean }) => Promise<void>>(async () => undefined);
    const now = Date.now();
    const ask = async () => {
      const c = await customer();
      await saveFinanceEmail(c.uid, { email: c.finance, company: '', accountEmail: c.email }, send, now);
      return { ...c, link: send.mock.calls.at(-1)![0].token };
    };
    const silent = await ask();
    const answered = await ask();
    const changed = await ask();
    await answerFinanceRequest(answered.link, false, now);
    await saveFinanceEmail(changed.uid, { email: '', company: '', accountEmail: changed.email }, send, now);
    send.mockClear();

    expect(await remindFinanceOffices(send, now + REMIND_AFTER_MS - 1)).toBe(0);
    await Promise.all([remindFinanceOffices(send, now + REMIND_AFTER_MS), remindFinanceOffices(send, now + REMIND_AFTER_MS)]);
    await remindFinanceOffices(send, now + 2 * REMIND_AFTER_MS);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ to: silent.finance, token: silent.link, isReminder: true });
    expect((await answerFinanceRequest(silent.link, true, now + FINANCE_REQUEST_TTL_MS)).state).toBe('closed');
    expect((await answerFinanceRequest(silent.link, true, now + FINANCE_REQUEST_TTL_MS - 1)).state).toBe('accepted');

    // Sent again by the customer after the reminder: the request goes out, a second reminder does not.
    const again = await ask();
    await remindFinanceOffices(send, now + REMIND_AFTER_MS);
    const later = now + 2 * REMIND_AFTER_MS;
    await saveFinanceEmail(again.uid, { email: again.finance, company: '', accountEmail: again.email, resend: true }, send, later);
    send.mockClear();
    await remindFinanceOffices(send, later + 2 * REMIND_AFTER_MS);
    expect(send).not.toHaveBeenCalled();
  });

  it('puts no link and no line break of a stranger into the mail', () => {
    expect(plainMailName('PETRONAS Dagangan Sdn. Bhd.', '')).toBe('PETRONAS Dagangan Sdn. Bhd.');
    expect(plainMailName('Contoh Sdn.Bhd', '')).toBe('Contoh Sdn.Bhd');
    expect(plainMailName(' Unit A\r\nBcc: x ', '')).toBe('Unit A Bcc: x');
    for (const bad of ['Menang di hadiah.com', 'https://x.my/a', 'www.x', 'a@b.my', 'x'.repeat(121), 7])
      expect(plainMailName(bad, 'pelanggan')).toBe('pelanggan');
  });
});
