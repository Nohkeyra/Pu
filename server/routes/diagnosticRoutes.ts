import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirestore } from '../firebaseAdmin.js';
import { verifyAdminToken } from '../adminAuth.js';
import { isFirebaseAdminIdentity, verifyFirebaseIdToken } from '../firebaseAdmin.js';
import { accountOrIpRateLimitKey } from '../accountRateLimitKey.js';
import { alertNewFailure, checkOwnPush, listDiagnosticReports, parseDiagnosticReport, saveDiagnosticReport } from '../services/diagnosticReports.js';
import { createBrevoTransporter } from '../emailService.js';
import { retryFailedBookingEffect } from '../services/bookingOutbox.js';
import rateLimit from 'express-rate-limit';
import { createDistributedRateLimiter, rateLimitKeyGenerator } from '../distributedRateLimit.js';
import { runHealthChecks, sampleInvoicePdf } from '../services/healthChecks.js';
import { listClientErrors, parseClientErrorReport, recordClientError } from '../services/clientErrors.js';

const router = Router();

router.post('/diagnostics/booking-jobs/:id/retry', verifyAdminToken, async (req, res) => {
  const actor = (req as typeof req & { user?: { uid?: string } }).user?.uid;
  const { reason, reconciled } = req.body || {};
  if (!actor || reconciled !== true || typeof reason !== 'string' || !reason.trim() || reason.length > 500)
    return res.status(400).json({ error: 'Confirm provider reconciliation and provide a retry reason.' });
  const jobId = typeof req.params.id === 'string' ? req.params.id : '';
  try {
    if (!jobId || !(await retryFailedBookingEffect(jobId, actor, reason)))
      return res.status(409).json({ error: 'Job is unavailable or cannot be retried.' });
    return res.status(202).json({ status: 'queued' });
  } catch {
    return res.status(503).json({ error: 'Unable to queue retry.' });
  }
});

router.get('/diagnostics/booking-jobs/failed', verifyAdminToken, async (_req, res) => {
  try {
    const snapshot = await getFirestore().collection('booking_outbox').where('status', '==', 'failed').limit(21).get();
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({
      jobs: snapshot.docs.slice(0, 20).map(doc => {
        const row = doc.data();
        return { id: doc.id, orderId: String(row.orderId || ''), kind: String(row.kind || ''), attempts: Number(row.attempts || 0) };
      }),
      truncated: snapshot.size > 20,
    });
  } catch {
    return res.status(503).json({ error: 'Unable to list failed jobs.' });
  }
});

const limiter = (max: number, windowMs: number) =>
  rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, keyGenerator: rateLimitKeyGenerator });

/** Open to every install: an app that crashes may not be signed in. What it sends is cut and cleaned. */
router.post('/client-errors', limiter(10, 10 * 60_000), async (req, res) => {
  const report = parseClientErrorReport(req.body);
  if (!report) return res.status(400).json({ error: 'Invalid error report.' });
  try {
    await recordClientError(report);
    return res.status(202).json({ status: 'received' });
  } catch {
    return res.status(503).json({ error: 'Unable to keep the report.' });
  }
});

router.get('/diagnostics/client-errors', verifyAdminToken, async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({ errors: await listClientErrors() });
  } catch {
    return res.status(503).json({ error: 'Unable to list app errors.' });
  }
});

router.get('/diagnostics/health', verifyAdminToken, async (_req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  return res.json({ checks: await runHealthChecks() });
});

/** A sample invoice to the signed-in admin's own address, and to no other. */
router.post('/diagnostics/email', verifyAdminToken, limiter(5, 10 * 60_000), async (req, res) => {
  const to = (req as typeof req & { user?: { email?: string } }).user?.email?.trim();
  if (!to) return res.status(400).json({ error: 'This sign-in has no email address.' });
  const from = process.env.SENDER_EMAIL || process.env.SMTP_USER;
  if (!from || !process.env.SMTP_PASS) return res.status(503).json({ error: 'Email is not set up on the server.' });
  try {
    const info = await createBrevoTransporter().sendMail({
      from: `"Restoran Wawasan" <${from}>`,
      to,
      subject: 'Ujian e-mel Wawasan (contoh sahaja)',
      text: 'Ini ujian dari Kesihatan sistem. PDF yang dilampirkan hanya contoh, bukan invois.',
      attachments: [{ filename: 'contoh.pdf', content: await sampleInvoicePdf(), contentType: 'application/pdf' }],
    });
    return res.json({ status: 'sent', to, messageId: info.messageId });
  } catch (error) {
    console.error('[Diagnostics] Test email failed:', error);
    return res.status(502).json({ error: 'The mail server did not accept the test email.' });
  }
});

/** The signed-in person behind a self-test, or null. A revoked session is not signed in. */
async function signedIn(req: { headers: { authorization?: string } }) {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? verifyFirebaseIdToken(header.slice(7).trim()) : null;
}

const selfLimiter = createDistributedRateLimiter({ prefix: 'diag_self', windowMs: 10 * 60_000, limit: 20, keyGenerator: accountOrIpRateLimitKey });
const reportLimiter = createDistributedRateLimiter({ prefix: 'diag_report', windowMs: 10 * 60_000, limit: 12, keyGenerator: accountOrIpRateLimitKey });

/** What only the server can answer for one account. Reads only; nothing of anyone else's. */
router.get('/diagnostics/self', selfLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const identity = await signedIn(req);
  if (!identity) return res.status(401).json({ error: 'Sign in again to run the test.' });
  try {
    const user = (await getFirestore().collection('users').doc(identity.uid).get()).data();
    // A hash of the asking phone's own notification address, to tell it from another one's.
    const device = typeof req.query.device === 'string' ? req.query.device : '';
    return res.json({ session: 'ok', database: 'ok', push: await checkOwnPush(user?.fcmToken, undefined, device) });
  } catch (error) {
    console.error('[Diagnostics] Self check failed:', error);
    return res.json({ session: 'ok', database: 'fail', push: 'unavailable' });
  }
});

router.post('/diagnostics/reports', reportLimiter, async (req, res) => {
  const identity = await signedIn(req);
  if (!identity) return res.status(401).json({ error: 'Sign in again to send the report.' });
  const report = parseDiagnosticReport(req.body);
  if (!report) return res.status(400).json({ error: 'Invalid diagnostic report.' });
  const role = isFirebaseAdminIdentity(identity) ? 'admin' : 'customer';
  try {
    const saved = await saveDiagnosticReport(identity.uid, role, report);
    // The admin who ran the test is looking at the result already.
    if (!saved.duplicate && role === 'customer') {
      void alertNewFailure(report).catch(error => console.error('[Diagnostics] Alert failed:', error));
    }
    return res.status(saved.duplicate ? 200 : 201).json({ status: 'received', ...saved });
  } catch (error) {
    console.error('[Diagnostics] Report not saved:', error);
    return res.status(503).json({ error: 'Unable to keep the report.' });
  }
});

router.get('/diagnostics/reports', verifyAdminToken, async (_req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    return res.json(await listDiagnosticReports());
  } catch (error) {
    console.error('[Diagnostics] Reports not read:', error);
    return res.status(503).json({ error: 'Unable to list reports.' });
  }
});

router.get('/diagnostics/:type', verifyAdminToken, async (req, res) => {
  const { type } = req.params;
  try {
    if (type === 'queues') {
      const db = getFirestore();
      const groups = [
        { name: 'invoice', collection: 'invoice_outbox', statuses: ['pending','processing','failed','uncertain'] },
        { name: 'booking', collection: 'booking_outbox', statuses: ['pending','processing','failed'] },
      ];
      const queues = Object.fromEntries(await Promise.all(groups.map(async group => {
        const counts = Object.fromEntries(await Promise.all(group.statuses.map(async status => {
          const snapshot = await db.collection(group.collection).where('status', '==', status).limit(101).get();
          const times = snapshot.docs.map(doc => {
            const value = doc.data().createdAt;
            if (typeof value === 'string') return Date.parse(value);
            if (typeof value?.toMillis === 'function') return value.toMillis();
            return NaN;
          }).filter(Number.isFinite);
          const truncated = snapshot.size > 100;
          return [status, {
            count: Math.min(snapshot.size, 100), truncated,
            oldestObservedAgeMs: times.length ? Math.max(0, Date.now() - Math.min(...times)) : null,
            ageComplete: !truncated && times.length === snapshot.size,
          }];
        })));
        return [group.name, counts];
      })));
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({ status: 'available', queues, checkedAt: new Date().toISOString(), note: 'Counts are capped at 100 per state. Provider acceptance is not handset or inbox delivery.' });
    }

    if (type === 'firebase') {
      const db = getFirestore();
      await db.collection('meta').doc('health').set({ lastCheck: FieldValue.serverTimestamp() });
      return res.json({ status: 'healthy', service: 'Firestore' });
    }

    if (type === 'email') {
      if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
        return res.json({ status: 'unconfigured', service: 'SMTP' });
      }
      const transporter = createBrevoTransporter();
      await transporter.verify();
      return res.json({ status: 'healthy', service: 'SMTP' });
    }

    if (type === 'pdf') {
      // Non-destructive smoke test of the same jsPDF engine used for invoices.
      // It does not claim an actual order invoice has been generated or sent.
      const { jsPDF } = await import('jspdf');
      const document = new jsPDF();
      document.text('Wawasan PDF engine diagnostic', 12, 16);
      const pdfBytes = document.output('arraybuffer');
      if (pdfBytes.byteLength < 100) {
        return res.status(500).json({ status: 'fail', message: 'PDF engine returned an empty document.' });
      }
      return res.json({ status: 'healthy', service: 'Server PDF engine', message: 'Sample PDF generated in memory successfully.' });
    }

    if (type === 'fcm') {
      const { getMessaging } = await import('firebase-admin/messaging');
      const { getAdminApp } = await import('../firebaseAdmin.js');
      const app = getAdminApp();
      const messaging = getMessaging(app);
      if (!messaging) {
        return res.status(500).json({ status: 'fail', service: 'FCM', message: 'Failed to obtain FCM messaging service.' });
      }
      return res.json({
        status: 'healthy',
        service: 'Firebase Cloud Messaging (FCM)',
        app: app.name,
        channels: ['order_status', 'new_orders', 'promotions'],
        message: 'FCM SDK initialized; device receipt has not been tested.'
      });
    }

    if (type === 'calendar') {
      const { getGoogleCalendarClient } = await import('../calendarService.js');

      const hasEmail = Boolean(
        process.env.GOOGLE_CALENDAR_CLIENT_EMAIL ||
        process.env.FIREBASE_CLIENT_EMAIL ||
        process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ||
        process.env.GOOGLE_CLIENT_EMAIL
      );
      const hasKey = Boolean(
        process.env.GOOGLE_CALENDAR_PRIVATE_KEY ||
        process.env.FIREBASE_PRIVATE_KEY ||
        process.env.GOOGLE_PRIVATE_KEY ||
        process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
      );

      if (!hasEmail || !hasKey) {
        return res.status(200).json({
          ok: false,
          status: 'unconfigured',
          service: 'Google Calendar',
          message: 'Google Calendar service account credentials are not configured.'
        });
      }

      const calendar = getGoogleCalendarClient();
      if (!calendar) {
        return res.status(200).json({
          ok: false,
          status: 'fail',
          service: 'Google Calendar',
          message: 'Failed to initialize Calendar client. Check private key format.'
        });
      }

      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        const listResp = await Promise.race([
          calendar.calendarList.list(),
          new Promise<never>((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error('Google Calendar API timeout')), 8000);
          })
        ]);
        const calendarsReturned = listResp.data.items?.length || 0;
        return res.json({
          ok: true,
          status: 'healthy',
          service: 'Google Calendar',
          calendarsReturned,
          message: `Connected successfully. Found ${calendarsReturned} accessible calendars.`
        });
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }

    return res.status(400).json({ error: 'Unknown diagnostic type' });
  } catch (err) {
    console.error('[Diagnostics:%s] Check failed:', type, err);
    return res.status(500).json({ status: 'error', error: 'Diagnostic check failed' });
  }
});

export default router;
