import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { FieldValue, type DocumentReference } from 'firebase-admin/firestore';
import { getFirestore, sendNotificationToTopic } from '../firebaseAdmin.js';
import { verifyAdminToken } from '../adminAuth.js';
import {
  adviceInvoiceForOrder,
  adviceIssuedInvoice,
  canRecordOrderPayment,
  extractAdviceAmounts,
  extractInvoiceNumbers,
  hasPaymentAdviceWording,
  invoicesWithMatchingAmount,
  orderTotalSen,
  stripQuotedReply,
  isAllowedSender,
  isUnreviewedAdvice,
  parseAllowedDomains,
  type PaymentAdviceReviewReason,
  type PaymentAdviceStatus,
} from '../../src/lib/paymentAdvice.js';

const router = Router();
const MAX_SUBJECT_LENGTH = 240;
const MAX_FROM_LENGTH = 240;
const MAX_EXCERPT_LENGTH = 280;
const ADVICE_ID = /^[a-f0-9]{64}$/;
const ORDER_ID = /^[A-Za-z0-9_-]{1,128}$/;
const INVOICE_FIELDS = ['invoiceNo', 'officialInvoiceNo', 'consolidatedInvoiceNo'] as const;

function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value));
}

function matchesWebhookSecret(provided: string, configured: string): boolean {
  const left = Buffer.from(provided);
  const right = Buffer.from(configured);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Runs before the body is read, so an unauthenticated caller cannot make the
 *  server parse a large body (audit M11). The route checks the secret again. */
export function requirePaymentWebhookSecret(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) {
  const configuredSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  const providedSecret = req.header('x-payment-webhook-secret') || '';
  if (!configuredSecret) {
    return res.status(503).json({ success: false, error: 'Payment advice webhook is not configured.' });
  }
  if (!providedSecret || !matchesWebhookSecret(providedSecret, configuredSecret)) {
    return res.status(401).json({ success: false, error: 'Unauthorized webhook request.' });
  }
  return next();
}

function adminActor(req: unknown): string {
  const payload = (req as { adminPayload?: { uid?: unknown; email?: unknown } }).adminPayload;
  const actor = typeof payload?.email === 'string' ? payload.email : typeof payload?.uid === 'string' ? payload.uid : '';
  return actor.slice(0, 120) || 'admin';
}

interface AdviceOutcome {
  result: 'duplicate' | 'stored';
  status?: PaymentAdviceStatus;
  reviewReason?: PaymentAdviceReviewReason;
  matchedInvoices: string[];
  matchedOrderIds: string[];
}

// Records a Payment Advice / Remittance Advice email. An order is marked paid only when the
// sender's domain is allowed, the email's own text reads as a payment advice, names the RW
// number actually issued for it and states that invoice's amount (src/lib/paymentAdvice.ts).
// Every other email is recorded for review and changes no order.
router.post('/payments/inbound-advice', async (req, res) => {
  const configuredSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  const providedSecret = req.header('x-payment-webhook-secret') || '';

  if (!configuredSecret) {
    return res.status(503).json({ success: false, error: 'Payment advice webhook is not configured.' });
  }
  if (!providedSecret || !matchesWebhookSecret(providedSecret, configuredSecret)) {
    return res.status(401).json({ success: false, error: 'Unauthorized webhook request.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
  const messageId = typeof body.messageId === 'string' ? body.messageId.trim().slice(0, 180) : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, MAX_SUBJECT_LENGTH) : '';
  const from = typeof body.from === 'string' ? body.from.trim().slice(0, MAX_FROM_LENGTH) : '';
  const text = typeof body.text === 'string' ? body.text : '';
  const receivedAt = isValidIsoDate(body.receivedAt) ? new Date(body.receivedAt).toISOString() : '';

  if (!messageId || !subject || !from || !receivedAt || text.length > 50_000) {
    return res.status(400).json({ success: false, error: 'Invalid payment advice email payload.' });
  }

  const senderAllowed = isAllowedSender(from, parseAllowedDomains(process.env.PAYMENT_ADVICE_ALLOWED_DOMAINS));
  // Only the sender's own words count: a reply quoting our invoice email must not pay it.
  const ownText = `${subject}\n${stripQuotedReply(text)}`;
  const invoiceNumbers = extractInvoiceNumbers(ownText);
  const adviceWording = hasPaymentAdviceWording(ownText);
  const amounts = extractAdviceAmounts(ownText);
  const db = getFirestore();
  const id = createHash('sha256').update(messageId).digest('hex');
  const adviceRef = db.collection('payment_advice_inbox').doc(id);

  let outcome: AdviceOutcome;
  try {
    outcome = await db.runTransaction(async (tx): Promise<AdviceOutcome> => {
      const existing = await tx.get(adviceRef);
      if (existing.exists) return { result: 'duplicate', matchedInvoices: [], matchedOrderIds: [] };

      // Reads first (Firestore transactions require every read before any write).
      const unpaid = new Map<string, { ref: DocumentReference; invoiceNo: string }>();
      const invoiceTotals = new Map<string, number>();
      if (senderAllowed && invoiceNumbers.length > 0) {
        const seen = new Set<string>();
        for (const invoiceNo of invoiceNumbers) {
          for (const field of INVOICE_FIELDS) {
            const snapshot = await tx.get(db.collection('orders').where(field, '==', invoiceNo).limit(50));
            for (const doc of snapshot.docs) {
              if (seen.has(doc.id)) continue;
              seen.add(doc.id);
              const order = doc.data();
              // The invoice's worth counts every order on it, so a consolidated page adds up.
              const issued = adviceIssuedInvoice(order, invoiceNumbers);
              if (issued) invoiceTotals.set(issued, (invoiceTotals.get(issued) || 0) + orderTotalSen(order));
              const matched = adviceInvoiceForOrder(order, invoiceNumbers);
              if (matched) unpaid.set(doc.id, { ref: doc.ref, invoiceNo: matched });
            }
          }
        }
      }

      const unpaidInvoices = new Set([...unpaid.values()].map((entry) => entry.invoiceNo));
      const verified = new Set(adviceWording && unpaid.size > 0 ? invoicesWithMatchingAmount(invoiceTotals, amounts) : []);
      const toMark = new Map([...unpaid].filter(([, entry]) => verified.has(entry.invoiceNo)));
      const matchedOrderIds = [...toMark.keys()];
      const matchedInvoices = [...new Set([...toMark.values()].map((entry) => entry.invoiceNo))];
      const reviewReason: PaymentAdviceReviewReason | undefined = !senderAllowed
        ? 'sender_not_allowed'
        : invoiceNumbers.length === 0
          ? 'no_invoice_number'
          : unpaid.size === 0
            ? 'no_matching_order'
            : !adviceWording
              ? 'not_payment_advice'
              : matchedOrderIds.length === 0
                ? 'amount_mismatch'
                // Some invoices it names were left as they are: someone should look at the rest.
                : matchedInvoices.length < invoiceNumbers.length || [...unpaidInvoices].some((invoiceNo) => !verified.has(invoiceNo))
                  ? 'partly_matched'
                  : undefined;
      const status: PaymentAdviceStatus = reviewReason ? 'needs_review' : 'matched';
      const nowIso = new Date().toISOString();

      for (const [orderId, { ref, invoiceNo }] of toMark) {
        tx.update(ref, {
          paymentStatus: 'paid',
          paidAt: receivedAt,
          paymentVerifiedBy: 'payment_advice',
          paymentAdviceId: id,
        });
        tx.create(db.collection('audit_logs').doc(), {
          action: 'payment_advice_marked_paid',
          orderId,
          invoiceNo,
          paymentAdviceId: id,
          previousPaymentStatus: 'unpaid',
          paymentStatus: 'paid',
          actor: 'payment_advice',
          createdAt: nowIso,
        });
      }

      tx.create(adviceRef, {
        messageId,
        subject,
        from,
        receivedAt,
        excerpt: text.replace(/\s+/g, ' ').trim().slice(0, MAX_EXCERPT_LENGTH),
        status,
        ...(reviewReason ? { reviewReason } : {}),
        invoiceNumbers,
        amountsFound: amounts.slice(0, 20),
        matchedInvoices,
        matchedOrderIds,
        source: 'gmail',
        createdAt: FieldValue.serverTimestamp(),
      });
      return { result: 'stored', status, reviewReason, matchedInvoices, matchedOrderIds };
    });
  } catch (error) {
    console.error('[PaymentAdvice] Unable to record payment advice:', error instanceof Error ? error.message : error);
    return res.status(503).json({ success: false, error: 'Unable to record payment advice email.' });
  }

  if (outcome.result === 'stored') {
    const title = outcome.status === 'matched'
      ? `Payment Advice: ${outcome.matchedInvoices.join(', ')} ditanda dibayar`
      : outcome.matchedInvoices.length > 0
        ? `Payment Advice: ${outcome.matchedInvoices.join(', ')} ditanda dibayar, selebihnya perlu semakan`
        : 'Payment Advice perlu semakan';
    // The email subject can name the client: keep it out of a topic push (audit M13).
    void sendNotificationToTopic('new_orders', title, 'Buka app untuk semak Payment Advice.', {
      type: 'payment_advice',
      adviceId: id,
    }).catch((error) => {
      console.warn('[PaymentAdvice] Push notification failed:', error instanceof Error ? error.message : error);
    });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    success: true,
    recorded: outcome.result === 'stored',
    duplicate: outcome.result === 'duplicate',
    ...(outcome.result === 'stored' ? {
      status: outcome.status,
      ...(outcome.reviewReason ? { reviewReason: outcome.reviewReason } : {}),
      matchedInvoices: outcome.matchedInvoices,
      matchedOrderIds: outcome.matchedOrderIds,
    } : {}),
  });
});

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

router.get('/payments/advice', verifyAdminToken, async (_req, res) => {
  try {
    const snapshot = await getFirestore()
      .collection('payment_advice_inbox')
      .orderBy('receivedAt', 'desc')
      .limit(200)
      .get();

    // A deleted email stays stored so the same Gmail message is never read, or paid, again.
    const messages = snapshot.docs.filter((doc) => !doc.data().deletedByAdmin).slice(0, 50).map((doc) => {
      const row = doc.data();
      return {
        id: doc.id,
        subject: String(row.subject || ''),
        from: String(row.from || ''),
        receivedAt: String(row.receivedAt || ''),
        excerpt: String(row.excerpt || ''),
        status: String(row.status || 'received'),
        reviewReason: typeof row.reviewReason === 'string' ? row.reviewReason : '',
        invoiceNumbers: stringList(row.invoiceNumbers),
        matchedInvoices: stringList(row.matchedInvoices),
        matchedOrderIds: stringList(row.matchedOrderIds),
      };
    });

    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({ messages, unreviewedCount: messages.filter((message) => isUnreviewedAdvice(message.status)).length });
  } catch {
    return res.status(503).json({ error: 'Unable to load payment advice monitoring.' });
  }
});

router.post('/payments/advice/:id/review', verifyAdminToken, async (req, res) => {
  const id = String(req.params.id || '');
  if (!ADVICE_ID.test(id)) return res.status(400).json({ success: false, error: 'Invalid payment advice id.' });

  try {
    const ref = getFirestore().collection('payment_advice_inbox').doc(id);
    const outcome = await getFirestore().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return 'missing' as const;
      if (!isUnreviewedAdvice(snap.data()?.status)) return 'unchanged' as const;
      tx.update(ref, { status: 'reviewed', reviewedAt: new Date().toISOString(), reviewedBy: adminActor(req) });
      return 'reviewed' as const;
    });
    if (outcome === 'missing') return res.status(404).json({ success: false, error: 'Payment advice not found.' });
    return res.json({ success: true, id, changed: outcome === 'reviewed' });
  } catch {
    return res.status(503).json({ success: false, error: 'Unable to update payment advice.' });
  }
});

// Takes an email off the list. Orders it marked paid stay paid.
router.delete('/payments/advice/:id', verifyAdminToken, async (req, res) => {
  const id = String(req.params.id || '');
  if (!ADVICE_ID.test(id)) return res.status(400).json({ success: false, error: 'Invalid payment advice id.' });

  try {
    const db = getFirestore();
    const ref = db.collection('payment_advice_inbox').doc(id);
    const found = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      if (snap.data()?.deletedByAdmin) return true;
      const nowIso = new Date().toISOString();
      tx.update(ref, { deletedByAdmin: true, deletedAt: nowIso, deletedBy: adminActor(req) });
      tx.create(db.collection('audit_logs').doc(), { action: 'payment_advice_deleted', paymentAdviceId: id, actor: adminActor(req), createdAt: nowIso });
      return true;
    });
    if (!found) return res.status(404).json({ success: false, error: 'Payment advice not found.' });
    return res.json({ success: true, id });
  } catch {
    return res.status(503).json({ success: false, error: 'Unable to delete payment advice.' });
  }
});

// Manual correction after checking the paper statement: mark an invoiced order paid or unpaid.
router.patch('/admin/orders/:orderId/payment', verifyAdminToken, async (req, res) => {
  const orderId = String(req.params.orderId || '');
  const paymentStatus = (req.body as Record<string, unknown> | undefined)?.paymentStatus;
  if (!ORDER_ID.test(orderId)) return res.status(400).json({ success: false, error: 'Invalid order id.' });
  if (paymentStatus !== 'paid' && paymentStatus !== 'unpaid') {
    return res.status(400).json({ success: false, error: 'paymentStatus must be "paid" or "unpaid".' });
  }

  const db = getFirestore();
  const ref = db.collection('orders').doc(orderId);
  const nowIso = new Date().toISOString();
  try {
    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const order = snap.data();
      if (!snap.exists || !order || order.deletedByAdmin) return { code: 404 as const };
      if (!canRecordOrderPayment(order)) return { code: 409 as const };
      const previous = order.paymentStatus === 'paid' ? 'paid' : 'unpaid';
      if (paymentStatus === 'paid') {
        tx.update(ref, { paymentStatus: 'paid', paidAt: nowIso, paymentVerifiedBy: 'admin', paymentAdviceId: FieldValue.delete() });
      } else {
        tx.update(ref, {
          paymentStatus: 'unpaid',
          paidAt: FieldValue.delete(),
          paymentVerifiedBy: FieldValue.delete(),
          paymentAdviceId: FieldValue.delete(),
        });
      }
      tx.create(db.collection('audit_logs').doc(), {
        action: 'order_payment_status_set',
        orderId,
        previousPaymentStatus: previous,
        paymentStatus,
        actor: adminActor(req),
        createdAt: nowIso,
      });
      return { code: 200 as const };
    });
    if (outcome.code === 404) return res.status(404).json({ success: false, error: 'Order not found.' });
    if (outcome.code === 409) {
      return res.status(409).json({ success: false, error: 'Only invoiced orders can be marked paid or unpaid.' });
    }
    return res.json({
      success: true,
      orderId,
      paymentStatus,
      ...(paymentStatus === 'paid' ? { paidAt: nowIso, paymentVerifiedBy: 'admin' } : {}),
    });
  } catch {
    return res.status(503).json({ success: false, error: 'Unable to update payment status.' });
  }
});

export default router;
