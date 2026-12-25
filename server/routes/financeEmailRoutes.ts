import { Router, type Request, type Response } from 'express';
import { createDistributedRateLimiter } from '../distributedRateLimit.js';
import { createBrevoTransporter } from '../emailService.js';
import { hasAdminCredentials } from '../firebaseAdmin.js';
import {
  answerFinanceRequest, readFinanceEmail, remindFinanceOffices, saveFinanceEmail, viewFinanceRequest,
  type FinanceRequestMail,
} from '../services/financeEmail.js';
import { buildFinanceRequestMessage } from '../services/financeEmailTemplate.js';
import { requireVerifiedCustomerOrder } from './orderRoutes.js';

/**
 * GET  /api/finance-email                                    -> { financeEmail, state, canAskAgain }
 * POST /api/finance-email         { email, company, lang, resend } -> the same, after asking finance
 * POST /api/finance-email/view    { token }                  -> { state, email, company, requester }
 * POST /api/finance-email/answer  { token, accept }          -> the same
 *
 * The first two are the signed-in customer's, from the web app, its APK and PakHub. The last two
 * are the finance office's page, without an account. See server/services/financeEmail.ts.
 */
const router = Router();
const MINUTE = 60 * 1000;

const tooMany = (_req: Request, res: Response) =>
  res.status(429).json({ success: false, code: 'TOO_MANY', error: 'Too many requests. Please try again later.' });
const saveLimiter = createDistributedRateLimiter({
  prefix: 'finance_email', windowMs: 60 * MINUTE, limit: 20, handler: tooMany,
  keyGenerator: (_req, res) => res.locals.verifiedCustomerUid,
});
const answerLimiter = createDistributedRateLimiter({ prefix: 'finance_answer', windowMs: 15 * MINUTE, limit: 40, handler: tooMany });

async function sendRequest(mail: FinanceRequestMail) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) throw new Error('E-mail is not set up on this server.');
  await createBrevoTransporter().sendMail({
    from: `"Restoran Wawasan" <${process.env.SENDER_EMAIL || process.env.SMTP_USER}>`,
    // An object, never a string: nodemailer must not parse this as a list.
    to: { name: '', address: mail.to },
    ...buildFinanceRequestMessage(mail),
  });
}

const failed = (res: Response, error: unknown) => {
  console.error('[FinanceEmail]', error instanceof Error ? error.message : 'unknown error');
  return res.status(503).json({ success: false, code: 'UNAVAILABLE', error: 'This is unavailable right now. Please try again.' });
};

const STATUS = { INVALID_EMAIL: 400, OWN_EMAIL: 400, NO_COMPANY: 400, DECLINED: 409, TOO_MANY: 429 } as const;

router.get('/finance-email', requireVerifiedCustomerOrder, async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, ...(await readFinanceEmail(res.locals.verifiedCustomerUid)) });
  } catch (error) {
    return failed(res, error);
  }
});

router.post('/finance-email', requireVerifiedCustomerOrder, saveLimiter, async (req, res) => {
  try {
    const { email, company, resend } = req.body ?? {};
    const result = await saveFinanceEmail(
      res.locals.verifiedCustomerUid,
      { email, company, resend, accountEmail: res.locals.verifiedCustomerEmail || '', lang: req.body?.lang === 'en' ? 'en' : 'bm' },
      sendRequest,
    );
    if (!result.ok) return res.status(STATUS[result.code]).json({ success: false, code: result.code, error: 'This finance email cannot be used.' });
    return res.json({ success: true, financeEmail: result.financeEmail, state: result.state, canAskAgain: result.canAskAgain });
  } catch (error) {
    return failed(res, error);
  }
});

router.post('/finance-email/view', answerLimiter, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, ...(await viewFinanceRequest(req.body?.token)) });
  } catch (error) {
    return failed(res, error);
  }
});

router.post('/finance-email/answer', answerLimiter, async (req, res) => {
  if (typeof req.body?.accept !== 'boolean') return res.status(400).json({ success: false, code: 'INVALID', error: 'An answer is required.' });
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, ...(await answerFinanceRequest(req.body.token, req.body.accept)) });
  } catch (error) {
    return failed(res, error);
  }
});

/** Looks every hour for requests without an answer after two days. */
export function startFinanceReminderWorker(): () => void {
  let isBusy = false;
  const run = () => {
    if (isBusy || !hasAdminCredentials() || !process.env.SMTP_USER) return;
    isBusy = true;
    void remindFinanceOffices(sendRequest)
      .catch((error) => console.error('[FinanceEmail] Reminder worker failed:', error instanceof Error ? error.message : 'unknown error'))
      .finally(() => { isBusy = false; });
  };
  const first = setTimeout(run, 90_000);
  const timer = setInterval(run, 60 * MINUTE);
  first.unref?.();
  timer.unref?.();
  return () => { clearTimeout(first); clearInterval(timer); };
}

export default router;
