import { Router, type Request, type Response } from 'express';
import { verifyAdminToken, verifyAdminJwtWithRevocation } from '../adminAuth.js';
import { reminderProblem } from '../services/paymentReminders.js';
import { invoiceQueue, markOrdersEmailOutcome, previewOrderRefs } from '../services/invoiceQueue.js';
import { readIndividualRevisionHistory, readIssuedDocument } from '../services/invoiceDocuments.js';
import {
  createInvoiceEmailPreview,
  readInvoicePreviewPdf,
  cleanExpiredInvoicePreviews,
} from '../services/invoiceEmailPreviews.js';
import { hasIssuedInvoice, issuedInvoiceNumber, storedInvoiceNumber, type InvoiceBatch } from '../../src/lib/invoiceBatch.js';
import { getOrderEventDate } from '../../src/lib/orderTimestamp.js';
import { whatsappBusinessService } from '../services/whatsappBusinessService.js';
import { getFirestore, isFirebaseAdminIdentity, verifyFirebaseIdToken } from '../firebaseAdmin.js';
import { createLocalRateLimiter } from '../distributedRateLimit.js';
import {
  generateServerInvoicePdf,
  generatePersistedConsolidatedInvoicePdf,
  InvoiceTotalMismatchError,
} from '../services/serverPdfService.js';

import {
  consolidatedOrderIds,
  commitConsolidatedInvoice,
  previewConsolidatedInvoice,
  reserveConsolidatedNumber,
  readInvoiceBatch,
  ConsolidatedInvoiceError,
} from '../services/consolidatedInvoices.js';
import { BillingSettingsError, readBillingSettings, setClientBillingMode } from '../services/billingSettings.js';

const router = Router();

const actorId = (req: Request): string =>
  (req as Request & { user?: { uid?: string } }).user?.uid || 'admin';
function invoiceError(res: Response, error: unknown) {
  console.error('[Invoice]', error instanceof Error ? error.message : error);
  const known = error instanceof ConsolidatedInvoiceError || error instanceof InvoiceTotalMismatchError;
  return res.status(known ? error.status : 503).json({
    success: false,
    error: known ? error.message : 'Unable to prepare invoice. Please retry.',
  });
}

function pdfNotFound(res: Response) {
  return res.status(404).json({ success: false, error: 'Invoice PDF not found.' });
}

export interface InvoiceCallerAuth {
  isAdmin: boolean;
  uid: string | null;
  email: string | null;
}

export async function getInvoiceCallerAuth(req: Request): Promise<InvoiceCallerAuth | null> {
  const authHeader = req.headers.authorization;
  // Tokens must be carried in the Authorization header, not the URL.
  // Query-string credentials can leak through logs, copied links and browser history.
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return null;
  }

  // 1. Check if token is a valid server-signed Admin JWT
  const jwtPayload = await verifyAdminJwtWithRevocation(token);
  if (jwtPayload && jwtPayload.admin === true) {
    return {
      isAdmin: true,
      uid: jwtPayload.uid || 'admin',
      email: jwtPayload.email || null,
    };
  }

  // 2. Check Firebase ID Token (for Admin or Customer)
  const decoded = await verifyFirebaseIdToken(token);
  if (decoded) {
    const userEmail = decoded.email_verified === true ? decoded.email?.trim().toLowerCase() || null : null;
    return {
      isAdmin: isFirebaseAdminIdentity(decoded),
      uid: decoded.uid || null,
      email: userEmail,
    };
  }

  return null;
}

export function isOrderOwnedByCaller(order: Record<string, any>, auth: InvoiceCallerAuth): boolean {
  if (auth.isAdmin) return true;

  const ownerUid = order.userId || order.uid || null;
  const orderEmail = (order.email || order.customerEmail || '').toLowerCase().trim();

  if (ownerUid) return Boolean(auth.uid && auth.uid === ownerUid);
  const matchesEmail = Boolean(auth.email && orderEmail && auth.email === orderEmail);

  return matchesEmail;
}

// WhatsApp API Endpoint for Admin Invoice Sharing
router.post('/send-invoice-whatsapp', verifyAdminToken, async (req, res) => {
  // Only the recipient, the download link and the message language come from the request.
  // Every fact about the order (number, customer, date, pax, total) is read from the stored
  // order, so a stale or edited client copy can never be sent to a customer.
  const { orderId, recipientPhone, pdfDownloadUrl, lang } = req.body || {};

  if (typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(orderId) || !recipientPhone) {
    return res.status(400).json({
      success: false,
      error: 'orderId and recipientPhone are required fields.',
    });
  }

  try {
    const snap = await getFirestore().collection('orders').doc(orderId).get();
    if (!snap.exists) return res.status(404).json({ success: false, error: 'Order not found.' });
    const order = snap.data() || {};
    const invoiceNo = issuedInvoiceNumber(order);
    if (!invoiceNo) {
      return res.status(409).json({
        success: false,
        error: 'This order has no issued invoice number yet. Bill the order before sending its invoice.',
      });
    }
    const customerName = typeof order.name === 'string' ? order.name.trim() : '';
    if (!customerName) {
      return res.status(409).json({ success: false, error: 'This order has no customer name to address the message to.' });
    }
    // Malaysia-time calendar date, shown as DD/MM/YYYY like the rest of the app.
    const eventDay = getOrderEventDate(order);
    const total = Number(order.totalAmount);
    const result = await whatsappBusinessService.shareInvoiceToCustomer({
      recipientPhone,
      customerName,
      invoiceNo,
      eventDate: eventDay ? eventDay.split('-').reverse().join('/') : 'Akan Dimaklumkan',
      pax: order.quantity || '-',
      totalAmount: Number.isFinite(total) && total > 0 ? total : 0,
      pdfDownloadUrl,
      lang: lang === 'en' ? 'en' : 'bm',
    });

    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: String(err?.message || err) });
  }
});

router.post('/admin/invoice-email-preview', verifyAdminToken, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const preview = await createInvoiceEmailPreview(req.body || {}, actorId(req));
    // Retain the existing expired-preview cleanup on successful preview creation.
    void cleanExpiredInvoicePreviews({ dryRun: false }).catch((error) =>
      console.error('[Invoice preview cleanup]', error)
    );
    return res.json({
      success: true,
      preview: {
        id: preview.id,
        email: preview.email,
        cc: preview.cc,
        subject: preview.subject,
        text: preview.text,
        html: preview.html,
        filename: preview.filename,
        invoiceNumbers: preview.invoiceNumbers,
        expiresAt: preview.expiresAt,
        submissionMode: preview.submissionMode,
        companyCode: preview.companyCode,
        totalBytes: preview.totalBytes,
        attachments: preview.attachments,
      },
    });
  } catch (error) {
    return invoiceError(res, error);
  }
});
router.get('/admin/invoice-email-preview/:id/pdf', verifyAdminToken, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    res.type('application/pdf');
    const previewId = typeof req.params.id === 'string' ? req.params.id : '';
    return res.send(await readInvoicePreviewPdf(previewId, actorId(req)));
  } catch (error) {
    return invoiceError(res, error);
  }
});
router.post('/send-invoice', verifyAdminToken, async (req, res) => {
  try {
    const id = typeof req.body?.previewId === 'string' ? req.body.previewId : '';
    if (!id)
      throw new ConsolidatedInvoiceError('Prepare and review the email and PDF before sending.');
    await readInvoicePreviewPdf(id, actorId(req));
    const db = getFirestore();
    const result = await db.runTransaction(async (tx) => {
      const ref = db.collection('invoice_email_previews').doc(id),
        preview = (await tx.get(ref)).data();
      if (!preview || preview.actor !== actorId(req))
        throw new ConsolidatedInvoiceError('Preview not found.', 404);
      if (preview.expiresAt < Date.now())
        throw new ConsolidatedInvoiceError('Preview expired. Prepare a fresh preview.', 410);
      if (preview.status !== 'draft') return { status: preview.status, jobId: preview.jobId };
      if (preview.submissionMode === 'payment_reminder') {
        const reason = await reminderProblem(preview, tx, true);
        if (reason) throw new ConsolidatedInvoiceError(reason, 409);
      }
      // Read the orders before any write; they then show this send as queued.
      const orders = await previewOrderRefs(tx, preview);
      const jobId = await invoiceQueue.service.enqueueInTransaction(tx, {
        orderId: preview.orderId || id,
        emailPreviewId: id,
        orderForPdf: {},
        invoiceNo: preview.invoiceNumbers[0],
        recipientEmail: preview.email,
        ccEmail: preview.cc || '',
        totalAmount: preview.total,
        companyName: preview.company,
        lang: preview.lang,
        submissionMode: preview.submissionMode,
        idempotencyKey: `preview:${id}`,
      });
      tx.update(ref, { status: 'queued', jobId });
      markOrdersEmailOutcome(tx, orders, { invoiceDeliveryStatus: 'queued', invoiceDeliveryError: null }, preview.submissionMode);
      return { status: 'queued', jobId };
    });
    return res.status(202).json({ success: true, ...result });
  } catch (error) {
    return invoiceError(res, error);
  }
});

// Archived revisions are deliberately admin-only; customer downloads keep the current document contract.
router.get('/admin/invoice/:orderId/revisions', verifyAdminToken, async (req, res) => {
  try {
    const orderId = typeof req.params.orderId === 'string' ? req.params.orderId : '';
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(orderId)) return res.status(400).json({ error: 'Invalid order ID.' });
    const order = (await getFirestore().collection('orders').doc(orderId).get()).data();
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    res.setHeader('Cache-Control', 'private, no-store');
    if (!order.invoiceDocumentId) return res.json({ revisions: [], evidence: 'not_archived' });
    const revisions = await readIndividualRevisionHistory(orderId, order.invoiceDocumentId, String(order.invoiceNo || order.officialInvoiceNo));
    return res.json({ revisions, evidence: 'archived' });
  } catch (error) { return invoiceError(res, error); }
});

router.get('/admin/invoice/:orderId/revisions/:revisionId/pdf', verifyAdminToken, async (req, res) => {
  try {
    const orderId = typeof req.params.orderId === 'string' ? req.params.orderId : '';
    const revisionId = typeof req.params.revisionId === 'string' ? req.params.revisionId : '';
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(orderId) || !/^[a-f0-9-]{36}$/.test(revisionId))
      return res.status(400).json({ error: 'Invalid document reference.' });
    const order = (await getFirestore().collection('orders').doc(orderId).get()).data();
    if (!order?.invoiceDocumentId) return res.status(404).json({ error: 'Archived document not found.' });
    const number = String(order.invoiceNo || order.officialInvoiceNo);
    const revisions = await readIndividualRevisionHistory(orderId, order.invoiceDocumentId, number);
    if (!revisions.some(revision => revision.id === revisionId)) return res.status(404).json({ error: 'Archived document not found.' });
    const bytes = await readIssuedDocument(revisionId, number);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Invoice_${number.replace(/[^A-Za-z0-9_-]/g, '_')}_${revisionId}.pdf"`);
    return res.send(bytes);
  } catch (error) { return invoiceError(res, error); }
});

// Audit L9: building a PDF costs far more CPU than a normal API call, so the
// public customer PDF routes get their own tighter limit on top of the global
// /api limit. 60 per 10 minutes per client still covers an admin downloading a
// month of invoices one by one. Counted before sign-in is checked, so it also
// slows down guessing order ids.
export const customerPdfLimiter = createLocalRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  message: { success: false, error: 'Too many invoice downloads. Please wait a few minutes and try again.' },
});

// GET Endpoint for Server-Generated Single Invoice PDF
router.get('/invoice/:orderId/pdf', customerPdfLimiter, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const { orderId } = req.params;
    if (!orderId || typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(orderId)) {
      return res.status(400).json({ success: false, error: 'Valid orderId parameter is required' });
    }

    const callerAuth = await getInvoiceCallerAuth(req);
    if (!callerAuth) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required to access invoice PDF.',
      });
    }

    const db = getFirestore();
    const docSnap = await db.collection('orders').doc(orderId).get();

    if (!docSnap.exists) return pdfNotFound(res);

    const orderData = { id: docSnap.id, ...docSnap.data() } as Record<string, any>;

    if (!isOrderOwnedByCaller(orderData, callerAuth)) return pdfNotFound(res);

    const rawDocType = typeof req.query.docType === 'string' ? req.query.docType.trim().toLowerCase() : '';
    let docTypeOverride: 'invoice' | 'quotation' | undefined;
    if (rawDocType) {
      if (rawDocType !== 'invoice' && rawDocType !== 'quotation') {
        return res.status(400).json({ success: false, error: 'Invalid docType parameter' });
      }
      docTypeOverride = rawDocType;
    }

    if (req.query.lang && (req.query.lang === 'en' || req.query.lang === 'bm')) {
      orderData.lang = req.query.lang;
    }
    const issued = hasIssuedInvoice(orderData);
    const requested = docTypeOverride || (req.query.final === 'false' ? 'quotation' :
      req.query.final === 'true' ? 'invoice' : undefined);
    if (requested === 'invoice' && !issued)
      return res.status(409).json({ success: false, error: 'A final billed invoice is not available for this order.' });
    const effectiveType = requested || (issued ? 'invoice' : 'quotation');
    let pdfBuffer: Buffer;
    if (orderData.invoiceBatchNo && effectiveType === 'invoice') {
      const saved = (await readInvoiceBatch(orderData.invoiceBatchNo)) as InvoiceBatch;
      // Return the original complete PDF: its column widths and page grouping remain fixed.
      const snaps = await db.getAll(
        ...saved.orders.map((order) => db.collection('orders').doc(order.id!))
      );
      if (snaps.some((snap) => !snap.exists || !isOrderOwnedByCaller(snap.data()!, callerAuth)))
        return pdfNotFound(res);
      pdfBuffer = await generatePersistedConsolidatedInvoicePdf(saved);
    } else {
      pdfBuffer = await generateServerInvoicePdf(orderData, effectiveType === 'invoice', effectiveType);
    }

    // Only numbers stored on the order name the file; none is made up from the order ID.
    const storedNo = String(
      (effectiveType === 'quotation'
        ? orderData.quoteNo
        : storedInvoiceNumber(orderData)) || ''
    ).trim().replace(/[\\/:*?"<>|\r\n]/g, '_');
    const filePrefix = effectiveType === 'quotation' ? 'Quotation' : 'Invoice';
    const filename = `${filePrefix}${storedNo ? `_${storedNo}` : ''}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('[Invoice API] Failed to render server invoice PDF:', err);
    if (err instanceof InvoiceTotalMismatchError)
      return res.status(err.status).json({ success: false, error: err.message });
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// POST Endpoint for Server-Generated Consolidated Invoice PDF (Admin Only)
router.get('/admin/next-invoice-number', verifyAdminToken, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const nextInvoiceNo = await reserveConsolidatedNumber((req as any).user?.uid || 'admin');
    return res.json({ success: true, nextInvoiceNo });
  } catch (error) {
    console.error('[Consolidated invoice] Reserve failed:', error);
    return res
      .status(503)
      .json({ success: false, error: 'Unable to reserve invoice number. Please retry.' });
  }
});

router.post('/admin/commit-consolidated-invoice', verifyAdminToken, async (req, res) => {
  try {
    const saved = await commitConsolidatedInvoice(
      req.body?.orderIds,
      req.body?.invoiceNo,
      actorId(req),
      req.body || {}
    );
    return res.json({
      success: true,
      invoiceNo: saved.invoiceNo,
      pages: saved.pages,
      recipient: saved.recipient,
    });
  } catch (error) {
    console.error('[Consolidated invoice] Commit failed:', error);
    return res.status(error instanceof ConsolidatedInvoiceError ? error.status : 503).json({
      success: false,
      error:
        error instanceof ConsolidatedInvoiceError
          ? error.message
          : 'Unable to save consolidated invoice.',
    });
  }
});

// Default billing mode per client (individual or consolidated invoices).
router.get('/admin/billing-settings', verifyAdminToken, async (_req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    return res.json({ success: true, ...(await readBillingSettings()) });
  } catch (error) {
    console.error('[Billing settings] Read failed:', error);
    return res.status(503).json({ success: false, error: 'Unable to load billing settings.' });
  }
});

router.put('/admin/billing-settings/client', verifyAdminToken, async (req, res) => {
  try {
    const settings = await setClientBillingMode(req.body?.client, req.body?.mode, actorId(req));
    return res.json({ success: true, ...settings });
  } catch (error) {
    if (error instanceof BillingSettingsError) return res.status(400).json({ success: false, error: error.message });
    console.error('[Billing settings] Update failed:', error);
    return res.status(503).json({ success: false, error: 'Unable to save billing settings.' });
  }
});

// Preview only: same checks, page plan and renderer as the saved invoice, nothing written.
router.post('/admin/consolidated-invoice/preview', verifyAdminToken, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const { pdf, invoiceNo, pages } = await previewConsolidatedInvoice(
      req.body?.orderIds,
      req.body?.invoiceNo,
      actorId(req),
      req.body || {}
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Preview_${invoiceNo}.pdf"`);
    res.setHeader('X-Invoice-Pages', String(pages));
    return res.send(pdf);
  } catch (error) {
    console.error('[Consolidated invoice] Preview failed:', error);
    return res.status(error instanceof ConsolidatedInvoiceError ? error.status : 503).json({
      success: false,
      error:
        error instanceof ConsolidatedInvoiceError
          ? error.message
          : 'Unable to preview consolidated invoice.',
    });
  }
});

router.post('/admin/consolidated-invoice/pdf', verifyAdminToken, async (req, res) => {
  try {
    const { orderIds, invoiceNo } = req.body || {};
    // Also protects older clients that call the PDF endpoint directly.
    const saved = orderIds
      ? await commitConsolidatedInvoice(orderIds, invoiceNo, actorId(req), req.body || {})
      : await readInvoiceBatch(invoiceNo);
    const pdfBuffer = await generatePersistedConsolidatedInvoicePdf(saved);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Invoice_${saved.invoiceNo}.pdf"`);
    return res.send(pdfBuffer);
  } catch (error) {
    console.error('[Consolidated invoice] PDF failed:', error);
    return res.status(error instanceof ConsolidatedInvoiceError ? error.status : 503).json({
      success: false,
      error:
        error instanceof ConsolidatedInvoiceError
          ? error.message
          : 'Unable to generate consolidated PDF.',
    });
  }
});

router.post('/invoice/combined/pdf', customerPdfLimiter, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const { orderIds } = req.body || {};
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ success: false, error: 'Array of orderIds is required' });
    }

    const callerAuth = await getInvoiceCallerAuth(req);
    if (!callerAuth) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required to generate combined invoice PDF.',
      });
    }

    const db = getFirestore();

    // Single batched round-trip via db.getAll() instead of one sequential
    // .get() per orderId.
    let validIds: string[];
    try {
      validIds = consolidatedOrderIds(orderIds);
    } catch (error) {
      if (error instanceof ConsolidatedInvoiceError) return res.status(400).json({ success: false, error: error.message });
      throw error;
    }
    const refs = validIds.map((id: string) => db.collection('orders').doc(id));
    const snaps = refs.length > 0 ? await db.getAll(...refs) : [];
    const orderDocs: Record<string, any>[] = snaps
      .filter((snap) => snap.exists)
      .map((snap) => ({ id: snap.id, ...snap.data() }));

    if (orderDocs.length !== validIds.length || orderDocs.some(order => !isOrderOwnedByCaller(order, callerAuth))) {
      return pdfNotFound(res);
    }

    const batchNo = orderDocs[0].invoiceBatchNo;
    if (!batchNo || orderDocs.some((order) => order.invoiceBatchNo !== batchNo))
      return res.status(409).json({
        error:
          'Sila hubungi restoran untuk invois gabungan rasmi / Contact the restaurant to issue a combined invoice.',
      });
    const saved = await readInvoiceBatch(batchNo);
    const allSnaps = await db.getAll(
      ...saved.orderIds.map((id: string) => db.collection('orders').doc(id))
    );
    if (allSnaps.some((snap) => !snap.exists || !isOrderOwnedByCaller(snap.data()!, callerAuth)))
      return pdfNotFound(res);
    const pdfBuffer = await generatePersistedConsolidatedInvoicePdf(saved);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Combined_Invoice.pdf"`);
    return res.end(pdfBuffer);
  } catch (err) {
    console.error('[Invoice API] Combined PDF generation error:', err);
    return res.status(500).json({ success: false, error: 'Unable to prepare invoice. Please retry.' });
  }
});

export default router;
