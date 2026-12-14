import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirestore } from '../firebaseAdmin.js';
import { verifyAdminToken } from '../adminAuth.js';

const router = Router();
const MAX_SUBJECT_LENGTH = 240;
const MAX_FROM_LENGTH = 240;
const MAX_EXCERPT_LENGTH = 280;

function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value));
}

function matchesWebhookSecret(provided: string, configured: string): boolean {
  const left = Buffer.from(provided);
  const right = Buffer.from(configured);
  return left.length === right.length && timingSafeEqual(left, right);
}

// This endpoint records an email notification only. It never reads or changes orders.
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

  const id = createHash('sha256').update(messageId).digest('hex');
  const ref = getFirestore().collection('payment_advice_inbox').doc(id);

  try {
    const result = await getFirestore().runTransaction(async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists) return 'duplicate' as const;

      tx.create(ref, {
        messageId,
        subject,
        from,
        receivedAt,
        excerpt: text.replace(/\\s+/g, ' ').trim().slice(0, MAX_EXCERPT_LENGTH),
        status: 'received',
        source: 'gmail',
        createdAt: FieldValue.serverTimestamp(),
      });
      return 'stored' as const;
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, recorded: result === 'stored', duplicate: result === 'duplicate' });
  } catch {
    return res.status(503).json({ success: false, error: 'Unable to record payment advice email.' });
  }
});

router.get('/payments/advice', verifyAdminToken, async (_req, res) => {
  try {
    const snapshot = await getFirestore()
      .collection('payment_advice_inbox')
      .orderBy('receivedAt', 'desc')
      .limit(50)
      .get();

    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({
      messages: snapshot.docs.map((doc) => {
        const row = doc.data();
        return {
          id: doc.id,
          subject: String(row.subject || ''),
          from: String(row.from || ''),
          receivedAt: String(row.receivedAt || ''),
          excerpt: String(row.excerpt || ''),
          status: String(row.status || 'received'),
        };
      }),
    });
  } catch {
    return res.status(503).json({ error: 'Unable to load payment advice monitoring.' });
  }
});

export default router;
