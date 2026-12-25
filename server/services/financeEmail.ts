import { createHash, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getJwtSecret } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import { normalizeFinanceEmail, sameCompany } from '../../src/lib/invoiceRecipients.js';
import {
  canAskFinanceAgain, FINANCE_REQUEST_TTL_MS, financeEmailState,
  type FinanceEmailApproval, type FinanceEmailState,
} from '../../src/lib/financeEmailApproval.js';

/**
 * Asks a finance office whether invoices may come to its inbox (owner, 2026-12-25).
 *
 * What keeps a typed address safe:
 * - Nothing but one short request goes to it before it accepts. An unanswered request never
 *   holds an invoice back: the customer keeps getting it.
 * - The link holds a 256-bit token. The database keeps only its hash and a random seed that is
 *   useless without the server's secret. The link opens a page; mail scanners open links by
 *   themselves, so only a press on that page answers, and the first answer counts.
 * - The answer is bound to the customer, the address and the company it was asked for. A new
 *   address or company replaces the request, and the old link stops working.
 * - A declined address is not asked again for the same customer.
 * - One reminder after two days without an answer, never more (owner, 2026-12-25).
 * - Requests are counted per customer, per address and for everyone, so the form cannot be
 *   used to send mail at strangers or to use up the invoices' share of the mail quota.
 */
export const FINANCE_REQUESTS = 'finance_email_requests';
const DAY = 24 * 60 * 60 * 1000;
const PER_CUSTOMER_A_DAY = 5;
const PER_ADDRESS_A_DAY = 3;
const FOR_EVERYONE_A_DAY = 40;
const FORGET_AFTER_MS = 180 * DAY;
export const REMIND_AFTER_MS = 2 * DAY;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export interface FinanceRequestMail {
  to: string;
  token: string;
  company: string;
  requester: string;
  isReminder: boolean;
  lang: 'bm' | 'en';
}

export interface FinanceEmailView {
  financeEmail: string;
  state: FinanceEmailState;
  canAskAgain: boolean;
}

export type SaveFinanceEmailResult =
  | ({ ok: true } & FinanceEmailView)
  | { ok: false; code: 'INVALID_EMAIL' | 'OWN_EMAIL' | 'NO_COMPANY' | 'DECLINED' | 'TOO_MANY' };

// The reminder has to carry the same link, so the token is made again from the seed.
function tokenOf(seed: string): string {
  const key = Buffer.from(hkdfSync('sha256', getJwtSecret(), '', 'wawasan-finance-email:v1', 32));
  return createHmac('sha256', key).update(seed).digest('base64url');
}
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const users = () => getFirestore().collection('users');
const requests = () => getFirestore().collection(FINANCE_REQUESTS);

/** A name typed by a stranger goes into a mail to another stranger: one line, no links. */
export function plainMailName(value: unknown, fallback: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is removed
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
  const looksLikeLink = /:\/\/|www\.|@/i.test(text) || (text.match(/[a-z0-9-]+\.[a-z]{2,}/gi) ?? []).some((part) => !/^(sdn|bhd)\./i.test(part) && !/\.(bhd|sdn)$/i.test(part));
  return !text || text.length > 120 || looksLikeLink ? fallback : text;
}

function viewOf(profile: FirebaseFirestore.DocumentData | undefined, now: number): FinanceEmailView {
  return {
    financeEmail: normalizeFinanceEmail(profile?.financeEmail),
    state: financeEmailState(profile, now),
    canAskAgain: canAskFinanceAgain(profile, now),
  };
}

async function overLimit(uid: string, email: string, now: number): Promise<boolean> {
  const since = now - DAY;
  const recent = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => docs.filter((doc) => Number(doc.data().createdAtMs) > since).length;
  const [mine, theirs, all] = await Promise.all([
    requests().where('uid', '==', uid).get(),
    requests().where('email', '==', email).get(),
    requests().where('createdAtMs', '>', since).limit(FOR_EVERYONE_A_DAY).get(),
  ]);
  if (all.size >= FOR_EVERYONE_A_DAY) console.error('[FinanceEmail] Daily limit for finance requests reached; invoices keep the rest of the mail quota.');
  return recent(mine.docs) >= PER_CUSTOMER_A_DAY || recent(theirs.docs) >= PER_ADDRESS_A_DAY || all.size >= FOR_EVERYONE_A_DAY;
}

/** Orders of this customer whose invoice does not exist yet. */
async function openOrders(uid: string) {
  const mine = await getFirestore().collection('orders').where('userId', '==', uid).get();
  return mine.docs.filter((doc) => isOpen(doc.data())).map((doc) => doc.ref);
}

function isOpen(order: FirebaseFirestore.DocumentData | undefined): boolean {
  if (!order || order.officialInvoiceNo || order.invoiceDocumentId || order.invoiceBatchNo) return false;
  return ['pending', 'approved', 'cancel_requested'].includes(order.status) ||
    (order.status === 'billed' && order.billingMode === 'consolidated');
}

/** Puts the accepted address on the open orders of its company, or takes the old one off. */
async function updateOpenOrders(uid: string, change: { company: string; add?: string; remove?: string }) {
  for (const ref of await openOrders(uid)) {
    await getFirestore().runTransaction(async (tx) => {
      const order = (await tx.get(ref)).data();
      if (!isOpen(order) || !sameCompany(order!.to, change.company)) return;
      if (change.add && order!.financeEmail !== change.add) tx.update(ref, { financeEmail: change.add });
      if (change.remove && order!.financeEmail === change.remove) tx.update(ref, { financeEmail: FieldValue.delete() });
    });
  }
}

export async function readFinanceEmail(uid: string, now = Date.now()): Promise<FinanceEmailView> {
  return viewOf((await users().doc(uid).get()).data(), now);
}

/**
 * Keeps the address in the customer's profile and asks it, once. Saving the same address again
 * sends nothing; `resend` asks again when that is allowed. '' removes it.
 */
export async function saveFinanceEmail(
  uid: string,
  input: { email: unknown; company: unknown; resend?: unknown; accountEmail: string; lang?: 'bm' | 'en' },
  sendRequest: (mail: FinanceRequestMail) => Promise<void>,
  now = Date.now(),
): Promise<SaveFinanceEmailResult> {
  const ref = users().doc(uid);
  const before = (await ref.get()).data();
  const previous = before?.financeEmailApproval as FinanceEmailApproval | undefined;
  // Only an empty text takes the address off, never a request without the field.
  if (typeof input.email !== 'string') return { ok: false, code: 'INVALID_EMAIL' };
  const typed = input.email.trim();
  const email = normalizeFinanceEmail(typed);
  if (typed && !email) return { ok: false, code: 'INVALID_EMAIL' };

  const takeOldOff = async () => {
    if (previous?.status === 'accepted') await updateOpenOrders(uid, { company: previous.company, remove: previous.email });
  };
  if (!email) {
    if (before) await ref.update({ financeEmail: FieldValue.delete(), financeEmailApproval: FieldValue.delete() });
    await takeOldOff();
    return { ok: true, financeEmail: '', state: 'none', canAskAgain: false };
  }
  // The customer already gets every invoice.
  if (email === input.accountEmail.trim().toLowerCase()) return { ok: false, code: 'OWN_EMAIL' };
  const company = (typeof input.company === 'string' ? input.company.trim() : '').slice(0, 200) || String(before?.to || '').trim();
  if (!company || company === 'Majlis Persendirian') return { ok: false, code: 'NO_COMPANY' };

  const asked = { to: company, financeEmail: email, financeEmailApproval: previous };
  const state = financeEmailState(asked, now);
  if (state === 'accepted' || (state === 'waiting' && !(input.resend === true && canAskFinanceAgain(asked, now))))
    return { ok: true, ...viewOf(before, now) };
  const earlier = await requests().where('uid', '==', uid).where('email', '==', email).get();
  if (earlier.docs.some((doc) => doc.data().status === 'declined')) return { ok: false, code: 'DECLINED' };
  if (await overLimit(uid, email, now)) return { ok: false, code: 'TOO_MANY' };

  const lang = input.lang === 'en' ? 'en' as const : 'bm' as const;
  // One reminder for an address, also when the customer sends the request again.
  const isReminded = earlier.docs.some((doc) => doc.data().remindedAtMs);
  const seed = randomBytes(32).toString('base64url');
  const token = tokenOf(seed);
  const requestId = hashOf(token);
  const requester = plainMailName(before?.name, '');
  const approval = { email, company, status: 'waiting' as const, requestedAtMs: now, requestId };
  const batch = getFirestore().batch();
  batch.set(requests().doc(requestId), {
    uid, email, company: plainMailName(company, ''), requester, status: 'waiting', seed, lang,
    createdAtMs: now, expiresAtMs: now + FINANCE_REQUEST_TTL_MS, ...(isReminded ? {} : { remindAtMs: now + REMIND_AFTER_MS }),
  });
  // The company is filled in only where the profile has none, like after a first order.
  batch.set(ref, { ...(before ? {} : { uid, name: '', email: input.accountEmail }), ...(before?.to ? {} : { to: company }), financeEmail: email, financeEmailApproval: approval }, { merge: true });
  await batch.commit();
  await takeOldOff();
  try {
    await sendRequest({ to: email, token, company: plainMailName(company, ''), requester, isReminder: false, lang });
  } catch (error) {
    console.error('[FinanceEmail] Could not send a request:', error instanceof Error ? error.message : 'unknown error');
    await requests().doc(requestId).delete().catch(() => undefined);
    await getFirestore().runTransaction(async (tx) => {
      if ((await tx.get(ref)).data()?.financeEmailApproval?.requestId === requestId)
        tx.update(ref, { financeEmailApproval: { ...approval, status: 'unsent' } });
    });
  }
  void forgetOldRequests(now).catch(() => console.warn('[FinanceEmail] Old request cleanup failed.'));
  return { ok: true, ...viewOf((await ref.get()).data(), now) };
}

/**
 * Sends the one reminder of every request that is still unanswered after two days. The mark is
 * taken off before the mail leaves, so two servers or a crash can never send it twice.
 */
export async function remindFinanceOffices(sendRequest: (mail: FinanceRequestMail) => Promise<void>, now = Date.now()): Promise<number> {
  const due = await requests().where('remindAtMs', '<=', now).limit(20).get();
  let sent = 0;
  for (const { ref } of due.docs) {
    const request = await getFirestore().runTransaction(async (tx) => {
      const data = (await tx.get(ref)).data();
      if (!data || !(Number(data.remindAtMs) <= now)) return null;
      const profile = (await tx.get(users().doc(data.uid))).data();
      const isOpenRequest = shownRequest(data, profile, ref.id, now).state === 'open';
      tx.update(ref, { remindAtMs: FieldValue.delete(), ...(isOpenRequest ? { remindedAtMs: now } : {}) });
      return isOpenRequest ? data : null;
    });
    if (!request) continue;
    try {
      await sendRequest({ to: request.email, token: tokenOf(request.seed), company: request.company, requester: request.requester, isReminder: true, lang: request.lang === 'en' ? 'en' : 'bm' });
      sent += 1;
    } catch (error) {
      console.error('[FinanceEmail] Could not send a reminder:', error instanceof Error ? error.message : 'unknown error');
    }
  }
  return sent;
}

export async function forgetOldRequests(now = Date.now()): Promise<number> {
  const old = await requests().where('createdAtMs', '<', now - FORGET_AFTER_MS).limit(20).get();
  if (old.empty) return 0;
  const batch = getFirestore().batch();
  for (const doc of old.docs) batch.delete(doc.ref);
  await batch.commit();
  return old.size;
}

export type FinanceRequestView =
  | { state: 'open' | 'accepted' | 'declined'; email: string; company: string; requester: string }
  | { state: 'closed' };

/** What the page behind the link shows. Opening it changes nothing. */
export async function viewFinanceRequest(token: unknown, now = Date.now()): Promise<FinanceRequestView> {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return { state: 'closed' };
  const request = (await requests().doc(hashOf(token)).get()).data();
  if (!request) return { state: 'closed' };
  const profile = (await users().doc(request.uid).get()).data();
  return shownRequest(request, profile, hashOf(token), now);
}

function shownRequest(request: FirebaseFirestore.DocumentData, profile: FirebaseFirestore.DocumentData | undefined, requestId: string, now: number): FinanceRequestView {
  const details = { email: request.email, company: request.company, requester: request.requester };
  if (request.status === 'accepted' || request.status === 'declined') return { state: request.status, ...details };
  const isCurrent = profile?.financeEmailApproval?.requestId === requestId && normalizeFinanceEmail(profile?.financeEmail) === request.email;
  return isCurrent && Number(request.expiresAtMs) > now ? { state: 'open', ...details } : { state: 'closed' };
}

/** The press on the page. The first answer counts; a second press shows it again. */
export async function answerFinanceRequest(token: unknown, accept: boolean, now = Date.now()): Promise<FinanceRequestView> {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return { state: 'closed' };
  const requestId = hashOf(token);
  const requestRef = requests().doc(requestId);
  const status = accept ? 'accepted' as const : 'declined' as const;
  const result = await getFirestore().runTransaction(async (tx) => {
    const request = (await tx.get(requestRef)).data();
    if (!request) return { view: { state: 'closed' } as FinanceRequestView };
    const profileRef = users().doc(request.uid);
    const profile = (await tx.get(profileRef)).data();
    const shown = shownRequest(request, profile, requestId, now);
    if (shown.state !== 'open') return { view: shown };
    tx.update(requestRef, { status, answeredAtMs: now, remindAtMs: FieldValue.delete() });
    tx.update(profileRef, { financeEmailApproval: { ...profile!.financeEmailApproval, status, answeredAtMs: now } });
    return { view: { ...shown, state: status } as FinanceRequestView, uid: String(request.uid), approval: profile!.financeEmailApproval as FinanceEmailApproval };
  });
  if (accept && 'uid' in result && result.uid && result.approval)
    await updateOpenOrders(result.uid, { company: result.approval.company, add: result.approval.email });
  return result.view;
}
