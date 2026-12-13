import { Router, type Request, type Response } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { getMessaging } from 'firebase-admin/messaging';
import { verifyAdminToken } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';

const router = Router();
const INVOICE_NO_REGEX = /\bRW\s*(\d{6})\b/gi;
const PAYABLE_ORDER_STATUSES = new Set(['billed', 'in_transit', 'delivered', 'completed']);

function normalizeInvoiceCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function extractInvoiceNumbers(input: string): string[] {
  const matches = new Set<string>();
  let match: RegExpExecArray | null;
  INVOICE_NO_REGEX.lastIndex = 0;
  while ((match = INVOICE_NO_REGEX.exec(input)) !== null) {
    matches.add(`RW${match[1]}`);
  }
  return Array.from(matches);
}

function stripHtml(html: string): string {
  const out: string[] = [];
  let insideTag = false;
  for (let i = 0; i < html.length; i++) {
    const ch = html[i];
    if (ch === '<') {
      insideTag = true;
      } else if (ch === '>') {
      if (insideTag) {
        insideTag = false;
        out.push(' ');
      }
      } else if (!insideTag) {
      out.push(ch);
    }
  }
  return out.join('').replace(/\s+/g, ' ').trim();
}    

function verifyWebhookSecret(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

async function notifyAdminsOfPaymentAdvice(
  db: FirebaseFirestore.Firestore,
  matchedInvoices: string[],
  matchedOrderIds: string[],
  subject: string,
  nowIso: string
): Promise<void> {
  const title = `Payment Advice: ${matchedInvoices.join(', ')}`;
  const body = `Auto-verified payment for ${matchedInvoices.join(', ')}${subject ? ` (${subject.slice(0, 100)})` : ''}.`;

  await db.collection('admin_notifications').add({
    type: 'payment_advice_matched',
    title,
    message: body,
    matchedInvoices,
    matchedOrderIds,
    read: false,
    createdAt: nowIso,
  });

  try {
    const adminTokens = new Set<string>();
    const adminsSnap = await db.collection('users').where('role', '==', 'admin').limit(20).get();
    adminsSnap.forEach((doc) => {
      const data = doc.data();
      if (typeof data?.fcmToken === 'string' && data.fcmToken.trim()) {
        adminTokens.add(data.fcmToken.trim());
      }
      if (Array.isArray(data?.fcmTokens)) {
        for (const token of data.fcmTokens) {
          if (typeof token === 'string' && token.trim()) adminTokens.add(token.trim());
        }
      }
    });
    if (adminTokens.size === 0) return;

    const messaging = getMessaging();
    await messaging.sendEachForMulticast({
      tokens: Array.from(adminTokens),
      notification: { title, body },
      data: {
        type: 'payment_advice_matched',
        invoices: matchedInvoices.join(','),
      },
      android: {
        notification: {
          channelId: 'order_status',
          icon: 'ic_stat_invoice',
        },
      },
    });
  } catch (err) {
    console.warn('[paymentRoutes] Admin FCM dispatch skipped:', err instanceof Error ? err.message : err);
  }
}

router.patch('/admin/orders/:orderId/payment', verifyAdminToken, async (req: Request, res: Response) => {
  try {
    const rawOrderId = req.params.orderId;
    const orderId = Array.isArray(rawOrderId) ? rawOrderId[0] : rawOrderId;
    if (!orderId) {
      res.status(400).json({ success: false, error: 'Missing orderId' });
      return;
    }
    const { paymentStatus, paymentReference } = req.body ?? {};
    if (paymentStatus !== 'unpaid' && paymentStatus !== 'paid') {
      res.status(400).json({ success: false, error: 'paymentStatus must be "unpaid" or "paid"' });
      return;
    }

    const cleanRef = typeof paymentReference === 'string' ? paymentReference.trim().slice(0, 120) : '';
    const db = getFirestore();
    const orderRef = db.collection('orders').doc(orderId);
    const nowIso = new Date().toISOString();

    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) {
        return { error: 'Order not found', status: 404 as const };
      }
      const current = snap.data() || {};
      if (current.deletedByAdmin) {
        return { error: 'Order has been deleted', status: 404 as const };
      }

      const updates: Record<string, unknown> = {
        paymentStatus,
        updatedAt: nowIso,
      };
      if (paymentStatus === 'paid') {
        updates.paidAt = nowIso;
        updates.paymentVerifiedBy = 'admin';
        if (cleanRef) updates.paymentReference = cleanRef;
      } else {
        updates.paidAt = null;
        updates.paymentVerifiedBy = null;
        if (cleanRef) updates.paymentReference = cleanRef;
      }

      tx.update(orderRef, updates);
      const auditRef = db.collection('audit_logs').doc();
      tx.set(auditRef, {
        action: 'payment_status_updated',
        orderId,
        invoiceNo: current.officialInvoiceNo || current.invoiceNo || current.consolidatedInvoiceNo || null,
        previousPaymentStatus: current.paymentStatus || 'unpaid',
        paymentStatus,
        paymentReference: cleanRef || null,
        actorUid: (req as Request & { user?: { uid?: string } }).user?.uid || 'admin',
        createdAt: nowIso,
      });

      return {
        status: 200 as const,
        payload: {
          success: true,
          orderId,
          paymentStatus,
          paidAt: updates.paidAt ?? null,
          paymentVerifiedBy: updates.paymentVerifiedBy ?? null,
          paymentReference: cleanRef || current.paymentReference || null,
        },
      };
    });

    if ('error' in result) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json(result.payload);
  } catch (err) {
    console.error('[paymentRoutes] PATCH /admin/orders/:orderId/payment error:', err);
    res.status(500).json({ success: false, error: 'Failed to update payment status' });
  }
});

router.post('/payments/inbound-advice', async (req: Request, res: Response) => {
  const configuredSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!configuredSecret) {
    res.status(503).json({ success: false, error: 'Payment webhook secret is not configured' });
    return;
  }

  const providedSecret = req.header('x-payment-webhook-secret') || undefined;
  if (!verifyWebhookSecret(providedSecret, configuredSecret)) {
    res.status(401).json({ success: false, error: 'Unauthorized webhook request' });
    return;
  }

  try {
    const { subject = '', text = '', html = '', messageId = '', receivedAt = '' } = req.body ?? {};
    const subjectStr = typeof subject === 'string' ? subject.trim() : '';
    const bodyText = typeof text === 'string' && text.trim()
      ? text
      : typeof html === 'string'
        ? stripHtml(html)
        : '';
    const combinedText = `${subjectStr}\n${bodyText}`;
    const invoiceCodes = extractInvoiceNumbers(combinedText);

    if (invoiceCodes.length === 0) {
      res.json({ success: true, matchedCount: 0, matchedInvoices: [], matchedOrderIds: [] });
      return;
    }

    const db = getFirestore();
    const nowIso = new Date().toISOString();
    const paidTimestamp = typeof receivedAt === 'string' && !Number.isNaN(Date.parse(receivedAt))
      ? new Date(receivedAt).toISOString()
      : nowIso;
    const refStr = typeof messageId === 'string' && messageId.trim()
      ? messageId.trim().slice(0, 120)
      : subjectStr.slice(0, 120);

    const candidateRefs = new Map<string, FirebaseFirestore.DocumentReference>();
    for (const code of invoiceCodes) {
      const fields = ['officialInvoiceNo', 'invoiceNo', 'consolidatedInvoiceNo'] as const;
      for (const field of fields) {
        const snap = await db.collection('orders').where(field, '==', code).limit(50).get();
        snap.forEach((doc) => {
          candidateRefs.set(doc.id, doc.ref);
        });
      }
    }

    if (candidateRefs.size === 0) {
      res.json({ success: true, matchedCount: 0, matchedInvoices: invoiceCodes, matchedOrderIds: [] });
      return;
    }

    const updatedOrderIds: string[] = [];
    const updatedInvoices = new Set<string>();

    await db.runTransaction(async (tx) => {
      const docs = await Promise.all(Array.from(candidateRefs.values()).map((ref) => tx.get(ref)));
      for (const snap of docs) {
        if (!snap.exists) continue;
        const data = snap.data() || {};
        if (data.deletedByAdmin) continue;
        if (!PAYABLE_ORDER_STATUSES.has(String(data.status || ''))) continue;
        if (data.paymentStatus === 'paid') continue;

        const matchedCode =
          invoiceCodes.find((c) =>
            [data.officialInvoiceNo, data.invoiceNo, data.consolidatedInvoiceNo]
              .filter((v): v is string => typeof v === 'string')
              .map(normalizeInvoiceCode)
              .includes(c)
          ) || invoiceCodes[0];

        tx.update(snap.ref, {
          paymentStatus: 'paid',
          paidAt: paidTimestamp,
          paymentVerifiedBy: 'payment_advice',
          paymentReference: refStr || matchedCode,
          paymentAdviceSubject: subjectStr.slice(0, 200),
          paymentAdviceReceivedAt: paidTimestamp,
          updatedAt: nowIso,
        });

        const auditRef = db.collection('audit_logs').doc();
        tx.set(auditRef, {
          action: 'payment_advice_matched',
          orderId: snap.id,
          invoiceNo: matchedCode,
          previousPaymentStatus: data.paymentStatus || 'unpaid',
          paymentStatus: 'paid',
          paymentAdviceSubject: subjectStr.slice(0, 200),
          createdAt: nowIso,
        });

        updatedOrderIds.push(snap.id);
        updatedInvoices.add(matchedCode);
      }
    });

    const matchedInvoiceList = Array.from(updatedInvoices);
    if (updatedOrderIds.length > 0) {
      await notifyAdminsOfPaymentAdvice(db, matchedInvoiceList, updatedOrderIds, subjectStr, nowIso);
    }

    res.json({
      success: true,
      matchedCount: updatedOrderIds.length,
      matchedInvoices: matchedInvoiceList,
      matchedOrderIds: updatedOrderIds,
    });
  } catch (err) {
    console.error('[paymentRoutes] POST /payments/inbound-advice error:', err);
    res.status(500).json({ success: false, error: 'Failed to process payment advice' });
  }
});

export default router;
