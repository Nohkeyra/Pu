import { Router, type Request, type Response } from 'express';
import { createDistributedRateLimiter } from '../distributedRateLimit.js';
import { createBrevoTransporter } from '../emailService.js';
import { hasAdminCredentials, verifyFirebaseIdToken } from '../firebaseAdmin.js';
import { maskEmail } from '../telemetry.js';
import { buildEmailCodeMessage } from '../services/emailCodeTemplate.js';
import {
  EMAIL_CODE_RESEND_SECONDS,
  EMAIL_CODE_TTL_MS,
  finishEmailCodeSignIn,
  normalizeSignInEmail,
  startEmailCodeSignIn,
} from '../services/emailCodeSignIn.js';

/**
 * POST /api/auth/email-code          { email, lang }            -> { requestId, ... }
 * POST /api/auth/email-code/verify   { requestId, email, code } -> { customToken }
 *
 * Shared by the web app, its APK and PakHub. See server/services/emailCodeSignIn.ts.
 */
const router = Router();
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Brevo's free plan sends 300 mails a day and invoices use the same account. Codes stop
 *  at this number, so a flood of code requests can never use up the invoices' share. */
export function emailCodeDailyLimit(): number {
  const configured = Number(process.env.EMAIL_CODE_DAILY_LIMIT);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 100;
}

function tooMany(code: string, status = 429) {
  return (_req: Request, res: Response) =>
    res.status(status).json({ success: false, code, error: 'Too many sign-in code requests. Please try again later.' });
}

const emailKey = (_req: Request, res: Response): string => res.locals.signInEmail;
// No rate-limit headers on the per-address limits: they would show how often an address was used.
const quiet = { standardHeaders: false, legacyHeaders: false } as const;

const requestIpLimiter = createDistributedRateLimiter({
  prefix: 'email_code_ip', windowMs: 15 * MINUTE, limit: 10, handler: tooMany('TOO_MANY_REQUESTS'),
});
// Without a daily limit one connection could use up everyone's codes for the day. A whole office
// often shares one connection, so this is well above what its people need.
const requestIpDayLimiter = createDistributedRateLimiter({
  prefix: 'email_code_ip_day', windowMs: DAY, limit: 30, handler: tooMany('TOO_MANY_REQUESTS'),
});
const emailHourLimiter = createDistributedRateLimiter({
  prefix: 'email_code_hour', windowMs: HOUR, limit: 5, keyGenerator: emailKey, handler: tooMany('TOO_MANY_REQUESTS'), ...quiet,
});
const emailDayLimiter = createDistributedRateLimiter({
  prefix: 'email_code_day', windowMs: DAY, limit: 10, keyGenerator: emailKey, handler: tooMany('TOO_MANY_REQUESTS'), ...quiet,
});
const everyoneDayLimiter = createDistributedRateLimiter({
  prefix: 'email_code_all', windowMs: DAY, limit: () => emailCodeDailyLimit(), keyGenerator: () => 'everyone',
  handler: (req, res) => {
    console.error('[EmailCode] Daily limit for sign-in codes reached; invoices keep the rest of the mail quota.');
    return tooMany('EMAIL_CODE_UNAVAILABLE', 503)(req, res);
  },
  ...quiet,
});
const verifyIpLimiter = createDistributedRateLimiter({
  prefix: 'email_code_verify', windowMs: 15 * MINUTE, limit: 30, handler: tooMany('TOO_MANY_REQUESTS'),
});

const unavailable = (res: Response) =>
  res.status(503).json({ success: false, code: 'EMAIL_CODE_UNAVAILABLE', error: 'Sign-in codes are unavailable right now.' });

router.post(
  '/auth/email-code',
  requestIpLimiter,
  requestIpDayLimiter,
  (req, res, next) => {
    const email = normalizeSignInEmail(req.body?.email);
    if (!email) return res.status(400).json({ success: false, code: 'INVALID_EMAIL', error: 'Enter a valid email address.' });
    if (!hasAdminCredentials() || !process.env.SMTP_USER || !process.env.SMTP_PASS) return unavailable(res);
    res.locals.signInEmail = email;
    return next();
  },
  emailHourLimiter,
  emailDayLimiter,
  everyoneDayLimiter,
  async (req, res) => {
    const email: string = res.locals.signInEmail;
    const lang = req.body?.lang === 'bm' ? 'bm' : 'en';
    try {
      const { requestId } = await startEmailCodeSignIn(email, async ({ to, code }) => {
        const message = buildEmailCodeMessage(code, lang, EMAIL_CODE_TTL_MS / MINUTE);
        await createBrevoTransporter().sendMail({
          from: `"Restoran Wawasan" <${process.env.SENDER_EMAIL || process.env.SMTP_USER}>`,
          // An object, never a string: nodemailer must not parse this as a list.
          to: { name: '', address: to },
          ...message,
        });
      });
      return res.status(202).json({
        success: true,
        requestId,
        expiresInSeconds: EMAIL_CODE_TTL_MS / 1000,
        resendAfterSeconds: EMAIL_CODE_RESEND_SECONDS,
      });
    } catch (error) {
      console.error('[EmailCode] Could not send a code to %s:', maskEmail(email), error instanceof Error ? error.message : 'unknown error');
      return unavailable(res);
    }
  },
);

router.post('/auth/email-code/verify', verifyIpLimiter, async (req, res) => {
  if (!hasAdminCredentials()) return unavailable(res);
  try {
    // Someone already signed in to an unverified account proves its address with the code
    // and keeps that account. Anything but a valid token simply counts as signed out.
    const header = req.headers.authorization;
    const caller = header?.startsWith('Bearer ') ? await verifyFirebaseIdToken(header.slice(7).trim()) : null;
    const { requestId, email, code } = req.body ?? {};
    const result = await finishEmailCodeSignIn({ requestId, email, code, callerUid: caller?.uid ?? null });
    res.setHeader('Cache-Control', 'no-store');
    switch (result.status) {
      case 'signed_in':
        return res.json({ success: true, customToken: result.customToken });
      case 'invalid':
        return res.status(400).json({ success: false, code: 'CODE_INVALID', attemptsLeft: result.attemptsLeft, error: 'That code is not right.' });
      case 'expired':
        return res.status(410).json({ success: false, code: 'CODE_EXPIRED', error: 'This code no longer works. Ask for a new one.' });
      case 'use_password':
        return res.status(409).json({ success: false, code: 'USE_PASSWORD', error: 'Sign in to this account with its password.' });
      case 'blocked':
        return res.status(403).json({ success: false, code: 'ACCOUNT_BLOCKED', error: 'This account cannot sign in with a code.' });
    }
  } catch (error) {
    console.error('[EmailCode] Could not finish a code sign-in:', error instanceof Error ? error.message : 'unknown error');
    return unavailable(res);
  }
});

export default router;
