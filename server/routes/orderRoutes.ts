import { initialOrderCharges, normalizePaxByMeal } from '../../src/lib/orderCharges.js';
import { normalizeLocationDetails } from '../../src/lib/locationDetails.js';
import { withPcs } from '../../src/lib/dishPcs.js';
import { buildMenuByMeal } from '../../src/lib/menuByMeal.js';
import riderRoutes from './riderRoutes.js';
import { generateServerInvoicePdf } from '../services/serverPdfService.js';
import { Router } from 'express';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  getFirestore,
  type OrderData,
  generateSequentialInvoiceNo,
  allocateInvoiceNumbers,
  verifyCustomerIdToken,
  verifyFirebaseIdToken,
  isFirebaseAdminIdentity,
  sendNotificationToTopic,
} from '../firebaseAdmin.js';
import { verifyAdminToken, verifyAdminJwtWithRevocation } from '../adminAuth.js';
import {
  notifyCustomerOfStatusChange,
  createBrevoTransporter,
} from '../emailService.js';
import { enqueueBookingEffects, enqueueCalendarRevision } from '../services/bookingOutbox.js';
import { getSubmittedMeals, validateOrderPayload } from '../services/orderValidator.js';
import { getBookingNoticeError, toISODateString, toJSDate, toMalaysiaDateTime } from '../../src/lib/dateUtils.js';
import { getOrderStatus } from '../../src/lib/orderStatus.js';
import {
  getOrderEventDate,
  adminOrderSortKey,
  paginateSortedOrders,
  sortOrdersByCreatedAt,
} from '../../src/lib/orderTimestamp.js';
import { emptyMenuTitle } from '../../src/services/orderCalculation.js';
import { CANCEL_REQUEST_HOURS, cancelRequestBlock } from '../../src/lib/orderCancellation.js';
import { acceptedFinanceEmail } from '../../src/lib/financeEmailApproval.js';
import { evaluateVerifiedOrderAccess } from '../../src/lib/verifiedOrdering.js';
import { canHideOwnOrder } from '../../src/lib/orderRemoval.js';
import { isOrderUnpaid } from '../../src/lib/paymentReminder.js';
import { resolveVerifiedPetronasCode } from '../../src/lib/petronasAutofill.js';
import { createDistributedRateLimiter, createLocalRateLimiter } from '../distributedRateLimit.js';

import { publicCalendar } from '../services/publicCalendar.js';
import { activeAdminOrders, readIndexedAdminPage } from '../services/orderVisibility.js';
import { firestoreQuota, FirestoreQuotaPausedError, isFirestoreQuotaError } from '../services/firestoreQuota.js';
import { commitAdminOrderMutation, validateAdminOrderUpdate } from '../services/orderMutations.js';
import { announceAdminStatusChange } from '../services/adminStatusEffects.js';
export { validateAdminOrderUpdate } from '../services/orderMutations.js';

const router = Router();

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{5,50}$/;
const ORDER_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

// C-3 fix: validate and whitelist the delivery field shape so arbitrary nested
// objects cannot be written to Firestore unchecked.
function sanitizeDelivery(
  raw: unknown
): 'delivery' | 'pickup' | Record<string, string | number | boolean | null> | null {
  if (raw === 'delivery' || raw === 'pickup') return raw;
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const allowed: Record<string, string | number | boolean | null> = {};
  const ALLOWED_KEYS = new Set([
    'address',
    'city',
    'state',
    'postcode',
    'country',
    'notes',
    'fee',
    'zone',
    'type',
    'distance',
  ]);
  for (const key of ALLOWED_KEYS) {
    const val = src[key];
    if (val === undefined) continue;
    if (typeof val === 'string') {
      allowed[key] = val.slice(0, 500);
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      allowed[key] = val;
    } else if (typeof val === 'boolean') {
      allowed[key] = val;
    } else if (val === null) {
      allowed[key] = null;
    }
    // Nested objects / arrays are silently dropped.
  }
  return Object.keys(allowed).length > 0 ? allowed : null;
}

export function deriveEventDate(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const input = body as { eventDate?: unknown; date?: unknown; dateTime?: unknown };
  // Keep the same precedence and calendar validation as validateOrderPayload.
  // In particular, new Date('25/12/2026') is invalid in Node despite being
  // an accepted DD/MM/YYYY date in the shared date utility.
  return toISODateString(input.eventDate ?? input.date ?? input.dateTime);
}

const createOrderLimiter = createDistributedRateLimiter({
  prefix: 'create_order',
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { success: false, error: 'Too many order submissions. Please try again later.' },
});

const customerOrderActionLimiter = createDistributedRateLimiter({
  prefix: 'customer_order_action',
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: { success: false, error: 'Too many requests. Please try again later.' },
});

function orderSubmissionError(body: any) {

  for (const key of Object.keys(body)) {
    const val = body[key];
    if (typeof val === 'string' && val.length > 5000) {
      return {
        success: false,
        error: `Field '${key}' exceeds maximum length of 5000 characters.`,
      };
    }
    if (Array.isArray(val) && val.length > 100) {
      return {
        success: false,
        error: `Array field '${key}' exceeds maximum limit of 100 items.`,
      };
    }
  }

  const validation = validateOrderPayload(body);
  if (!validation.valid) {
    return {
      success: false,
      error: validation.errors[0]?.message || 'Invalid order submission payload.',
      errors: validation.errors,
    };
  }

  return null;
}

// Guests may build local drafts, but only email-verified Firebase customers can
// create a real order. Never trust the client-side userId / guest flag for access.
export async function requireVerifiedCustomerOrder(req: any, res: any, next: any) {
  try {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const verified = token ? await verifyFirebaseIdToken(token) : null;
    const access = evaluateVerifiedOrderAccess(
      verified ? { uid: verified.uid, emailVerified: verified.email_verified === true } : null,
      req.body?.userId
    );
    if (!access.allowed)
      return res.status(access.status).json({ error: access.error, code: access.code });
    res.locals.verifiedCustomerUid = access.uid;
    res.locals.verifiedCustomerEmail = typeof verified?.email === 'string' ? verified.email.trim().toLowerCase() : '';
    return next();
  } catch (error) {
    console.error('[orderRoutes] Customer verification failed:', error);
    return res
      .status(401)
      .json({ error: 'Customer verification failed.', code: 'SIGN_IN_REQUIRED' });
  }
}

// Customer order submission. The authorization gate runs BEFORE payload validation.
router.post(
  '/orders',
  createOrderLimiter,
  requireVerifiedCustomerOrder,
  async (req, res) => {
    try {
      const rawBody = req.body || {};
      const callerUid: string = res.locals.verifiedCustomerUid;
      const verifiedAccountEmail: string = res.locals.verifiedCustomerEmail || '';
      const db = getFirestore();

      // Every app version since Nov 2026 sends one key per order. Requiring it means a
      // retried submit can never create a second order or use up a QT number (audit L6).
      const key = rawBody.idempotencyKey;
      if (typeof key !== 'string' || !IDEMPOTENCY_KEY_RE.test(key)) {
        return res.status(400).json({ success: false, error: 'A valid idempotency key is required. Please update the app and try again.' });
      }
      const idempRef = db.collection('idempotency_keys').doc(key);
      const orderRef = db.collection('orders').doc();

      // Look up a previously committed submission before applying today's booking
      // deadline. Both the replay and new write are decided in one transaction.
      const result = await db.runTransaction(async transaction => {
        if (idempRef) {
          const existing = await transaction.get(idempRef);
          if (existing.exists) {
            const data = existing.data();
            if (!data?.orderId) throw new Error('Invalid idempotency record');
            const existingOrder = await transaction.get(db.collection('orders').doc(data.orderId));
            if (!existingOrder.exists) throw new Error('Idempotency record references a missing order');
            const saved = existingOrder.data()!;
            if ((saved.userId || saved.uid || null) !== callerUid) return { kind: 'conflict' as const };
            return {
              kind: 'duplicate' as const,
              response: {
                id: existingOrder.id,
                invoiceNo: String(data.invoiceNo || saved.quoteNo || saved.invoiceNo || ''),
                companyCode: saved.companyCode || '',
                duplicate: true,
                prices: data.prices ?? {},
                totalAmount: data.totalAmount ?? 0,
              },
            };
          }
        }
        const error = orderSubmissionError(rawBody);
        if (error) return { kind: 'invalid' as const, error };
        const derivedDate =
          deriveEventDate(rawBody)!;
        const qty = Number(rawBody.quantity ?? rawBody.guests ?? rawBody.pax) || 1;
        const dateTime = toMalaysiaDateTime(derivedDate, rawBody.time ?? rawBody.eventTime ?? '12:00')!;
        const department = typeof (rawBody.department ?? rawBody.division) === 'string'
          ? (rawBody.department ?? rawBody.division).trim().slice(0, 200) : '';
        const initials = typeof (rawBody.initials ?? rawBody.initialIdentifier) === 'string'
          ? (rawBody.initials ?? rawBody.initialIdentifier).trim().slice(0, 50) : '';
        const mappedMeals = getSubmittedMeals(rawBody)!;
        const paxByMeal = normalizePaxByMeal(rawBody.paxByMeal, mappedMeals) || undefined;
        const menuByMeal = buildMenuByMeal({ meals: mappedMeals, dishes: rawBody.dishes, customMenu: rawBody.customMenu });
  
        const prices = {}; // forced empty on create — admin sets later
        const totalAmount = 0; // forced zero on create — admin sets later
  
        let processedDishes: string[] = [];
        if (Array.isArray(rawBody.dishes)) {
          const isBm = rawBody.lang === 'bm';
          processedDishes = rawBody.dishes
            .map((d: any) => {
              if (typeof d === 'string') return d;
              if (d && typeof d === 'object') {
                return withPcs((isBm ? d.nameBm : d.nameEn) || d.nameBm || d.nameEn || '', d.pcsPerPax);
              }
              return '';
            })
            .filter((name: string) => typeof name === 'string' && name.length > 0);
        }
  
        const resolvedOrgName =
          typeof rawBody.to === 'string' && rawBody.to.trim()
            ? rawBody.to.trim().slice(0, 200)
            : 'Majlis Persendirian';
        const { companyCode: verifiedCompanyCode } = resolveVerifiedPetronasCode(
          resolvedOrgName,
          typeof rawBody.registrationNumber === 'string' ? rawBody.registrationNumber : undefined
        );
  
        const financeEmail = acceptedFinanceEmail(
          (await transaction.get(db.collection('users').doc(callerUid))).data(), resolvedOrgName
        );

        // Whitelist allowed fields to prevent injection of sensitive attributes (e.g. invoiceNo, approvedAt, deletedByAdmin)
        const createdAt = Timestamp.now();
        const sanitizedOrderDoc = {
          invoiceNo: '',
          deletedByAdmin: false,
          deletedByUser: false,
          billingAddress:
            typeof rawBody.billingAddress === 'string'
              ? rawBody.billingAddress.trim().slice(0, 1000)
              : '',
          to: resolvedOrgName,
          companyCode: verifiedCompanyCode,
          attn: typeof rawBody.attn === 'string' ? rawBody.attn.slice(0, 200) : '',
          department,
          division: department,
          initials,
          initialIdentifier: initials,
          name:
            typeof rawBody.name === 'string'
              ? rawBody.name.slice(0, 200)
              : typeof rawBody.customerName === 'string'
                ? rawBody.customerName.slice(0, 200)
                : '',
          contact:
            typeof rawBody.contact === 'string'
              ? rawBody.contact.slice(0, 50)
              : typeof rawBody.contactNumber === 'string'
                ? rawBody.contactNumber.slice(0, 50)
                : typeof rawBody.phone === 'string'
                  ? rawBody.phone.slice(0, 50)
                  : '',
          // The invoice address may differ from the sign-in (a company inbox). Emails the
          // customer can trigger alone go only to accountEmail (audit M12).
          email:
            (typeof rawBody.email === 'string' && rawBody.email.trim()
              ? rawBody.email.trim().slice(0, 150)
              : typeof rawBody.customerEmail === 'string' && rawBody.customerEmail.trim()
                ? rawBody.customerEmail.trim().slice(0, 150)
                : '') || verifiedAccountEmail,
          accountEmail: verifiedAccountEmail,
          // Only an address whose owner accepted, and only for the company it accepted for.
          ...(financeEmail ? { financeEmail } : {}),
          date: derivedDate,
          eventDate: derivedDate,
          calendarDateKey: derivedDate,
          time: dateTime.slice(11, 16),
          location: typeof rawBody.location === 'string' ? rawBody.location.slice(0, 500) : '',
          // Owner/rider-only note (block, floor, room). Never printed on invoices.
          ...(normalizeLocationDetails(rawBody.locationDetails)
            ? { locationDetails: normalizeLocationDetails(rawBody.locationDetails) }
            : {}),
          ...(rawBody.locationCoordinates &&
          typeof rawBody.locationCoordinates === 'object' &&
          typeof (rawBody.locationCoordinates as any).lat === 'number' &&
          typeof (rawBody.locationCoordinates as any).lng === 'number' &&
          Math.abs((rawBody.locationCoordinates as any).lat) <= 90 &&
          Math.abs((rawBody.locationCoordinates as any).lng) <= 180
            ? {
                locationCoordinates: {
                  lat: Number((rawBody.locationCoordinates as any).lat),
                  lng: Number((rawBody.locationCoordinates as any).lng),
                },
              }
            : {}),
          quantity: qty,
          guests: qty,
          pax: qty,
          meals: mappedMeals,
          menu: typeof rawBody.menu === 'string' ? rawBody.menu.slice(0, 500) : emptyMenuTitle(rawBody.preparationType),
          // Per-meal invoice menu, derived from dish categories, never taken from the request as text.
          ...(menuByMeal ? { menuByMeal } : {}),
          // Validated above (validateOrderPayload): every meal, quantity = the largest.
          ...(paxByMeal ? { paxByMeal } : {}),
          preparationType: rawBody.preparationType === 'buffet' ? 'buffet' : 'meal_box',
          notes: typeof rawBody.notes === 'string' ? rawBody.notes.slice(0, 5000) : '',
          dateTime,
          lang: rawBody.lang === 'en' ? 'en' : 'bm',
          status: 'pending',
          prices,
          ...initialOrderCharges(rawBody.preparationType),
          totalAmount,
          dishes: processedDishes,
          customMenu: typeof rawBody.customMenu === 'string' ? rawBody.customMenu.slice(0, 1000) : '',
          userId: callerUid,
          delivery: sanitizeDelivery(rawBody.delivery),
          createdAt: createdAt,
          adminSortKey: adminOrderSortKey(createdAt),
          updatedAt: FieldValue.serverTimestamp(),
        };
  
        const [reservedInvoiceNo] = await allocateInvoiceNumbers(transaction, 1, true, derivedDate);
        const saved = { ...sanitizedOrderDoc, invoiceNo: reservedInvoiceNo, quoteNo: reservedInvoiceNo };
        transaction.set(orderRef, saved);
        enqueueBookingEffects(transaction, orderRef.id);
        if (idempRef) transaction.set(idempRef, {
          orderId: orderRef.id, invoiceNo: reservedInvoiceNo,
          createdAt: FieldValue.serverTimestamp(), totalAmount, prices,
          expireAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        });
        return { kind: 'created' as const, saved };
      });
      if (result.kind === 'conflict') return res.status(409).json({ error: 'This order key belongs to a different customer.' });
      if (result.kind === 'invalid') return res.status(400).json(result.error);
      if (result.kind === 'duplicate') return res.json(result.response);
      const sanitizedOrderDoc = result.saved;
      const orderId = orderRef.id;
      const finalInvoiceNo = sanitizedOrderDoc.invoiceNo;
      invalidateCalendarSessionsCache();

      return res.json({
        id: orderId,
        invoiceNo: finalInvoiceNo,
        companyCode: sanitizedOrderDoc.companyCode,
        duplicate: false,
        prices: sanitizedOrderDoc.prices,
        totalAmount: sanitizedOrderDoc.totalAmount,
      });
    } catch (err) {
      console.error('[orderRoutes] /orders:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Admin Fetch/Update/Delete Orders
router.post('/admin/orders', verifyAdminToken, async (req, res) => {
  try {
    const { action, orderId, data } = req.body || {};
    if ((action === 'update' || action === 'delete') &&
        (typeof orderId !== 'string' || !ORDER_ID_RE.test(orderId))) {
      return res.status(400).json({ error: 'A valid orderId is required' });
    }
    const db = getFirestore();
    if (action === 'fetch') {
      const pageSize = Math.max(1, Math.min(100, Math.floor(Number(req.body.pageSize)) || 50));
      if (req.body.includeAll !== true && process.env.FIRESTORE_ADMIN_SORT_READY === 'true' &&
          process.env.FIRESTORE_ORDER_VISIBILITY_READY === 'true') {
        if (req.body.lastCreatedAt !== undefined && !req.body.lastId)
          return res.status(400).json({ success: false, error: 'Use lastId as the pagination cursor; timestamp-only cursors are ambiguous.' });
        if (req.body.lastId !== undefined && (typeof req.body.lastId !== 'string' || !ORDER_ID_RE.test(req.body.lastId)))
          return res.status(400).json({ success: false, error: 'Invalid pagination cursor.' });
        const indexed = await firestoreQuota.run(() => readIndexedAdminPage(db, pageSize, req.body.lastId));
        if (!indexed.cursorFound)
          return res.status(409).json({ success: false, error: 'Pagination cursor is no longer available. Restart pagination from the first page.' });
        return res.json({ success: true, orders: indexed.orders, hasMore: indexed.hasMore });
      }
      // Filter hidden records before reading them after verified visibility migration.
      // Preserve complete active dataset for admin filtering and normalized sorting.
      const snapshot = await firestoreQuota.run(() => activeAdminOrders(db).get());
      const allOrders = sortOrdersByCreatedAt(
        snapshot.docs
          .map((doc) => ({ ...doc.data(), id: doc.id }))
          .filter((order: any) => order.deletedByAdmin !== true),
        'desc'
      );
      // The virtualized admin UI filters across its full dataset. Keep the paged
      // contract for other callers while avoiding repeated full scans per page.
      if (req.body.includeAll === true)
        return res.json({ success: true, orders: allOrders, hasMore: false });
      let page: { orders: typeof allOrders; hasMore: boolean; cursorFound: boolean };
      if (typeof req.body.lastId === 'string' && req.body.lastId) {
        page = paginateSortedOrders(allOrders, pageSize, req.body.lastId);
        if (!page.cursorFound) {
          return res.status(409).json({
            success: false,
            error:
              'Pagination cursor is no longer available. Restart pagination from the first page.',
          });
        }
      } else if (req.body.lastCreatedAt !== undefined) {
        // A timestamp alone cannot uniquely identify a position when orders share a timestamp.
        return res.status(400).json({
          success: false,
          error: 'Use lastId as the pagination cursor; timestamp-only cursors are ambiguous.',
        });
      } else {
        page = paginateSortedOrders(allOrders, pageSize);
      }
      return res.json({ success: true, orders: page.orders, hasMore: page.hasMore });
    }

    if (action === 'update' && orderId) {
      const validationError = validateAdminOrderUpdate(data);
      if (validationError) return res.status(400).json({ error: validationError });
      const { expectedTotalAmount } = req.body;
      if (expectedTotalAmount !== undefined && (typeof expectedTotalAmount !== 'number' || !Number.isFinite(expectedTotalAmount) || expectedTotalAmount < 0))
        return res.status(400).json({ error: 'Invalid expected total' });
      const orderRef = db.collection('orders').doc(orderId);
      const result = await commitAdminOrderMutation(orderRef, data, { autoQueueInvoice: true, expectedTotalAmount, actor: (req as typeof req & { user?: { uid?: string } }).user?.uid });
      if ('error' in result)
        return res.status(result.httpStatus || 400).json({ error: result.error, ...('code' in result ? { code: result.code } : {}) });
      const { oldData, updates } = result;

      await announceAdminStatusChange(orderId, oldData, updates);

      invalidateCalendarSessionsCache();

      return res.json({ success: true, invoiceNo: updates.invoiceNo, status: updates.status });
    }

    if (action === 'delete' && orderId) {
      const orderRef = db.collection('orders').doc(orderId);
      // Keep billed/invoiced records for administrative history even when
      // both customer and admin have removed the item from their own views.
      const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(orderRef);
        if (!snap.exists) return { missing: true } as const;
        const orderData = snap.data() as OrderData;
        if (orderData.deletedByAdmin === true) return { missing: false } as const;
        // A debt must not leave the debt list by being deleted.
        if (isOrderUnpaid(orderData)) return { missing: false, unpaid: true } as const;
        const ownerUid = orderData.userId || orderData.uid || null;
        const hasInvoice = Boolean(orderData.invoiceNo || (orderData as any).officialInvoiceNo);
        if (
          (!ownerUid || orderData.deletedByUser) &&
          !hasInvoice &&
          orderData.status !== 'billed'
        ) {
          tx.delete(orderRef);
        } else {
          tx.update(orderRef, {
            deletedByAdmin: true,
            deletedByAdminAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        return { missing: false } as const;
      });
      if (result.missing) return res.status(404).json({ error: 'Order not found' });
      if ('unpaid' in result)
        return res.status(409).json({ error: 'This invoice is not paid yet. Mark it paid, or cancel the order, before deleting it.', code: 'INVOICE_UNPAID' });

      invalidateCalendarSessionsCache();
      return res.json({ success: true, message: 'Order deleted on admin side' });
    }

    if (action === 'deleted') {
      const snapshot = await firestoreQuota.run(() => db.collection('orders').where('deletedByAdmin', '==', true).get());
      const orders = sortOrdersByCreatedAt(snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id })), 'desc');
      return res.json({ success: true, orders });
    }

    if (action === 'restore' && orderId) {
      const orderRef = db.collection('orders').doc(orderId);
      const found = await db.runTransaction(async (tx) => {
        const snap = await tx.get(orderRef);
        if (!snap.exists) return false;
        if (snap.data()?.deletedByAdmin === true)
          tx.update(orderRef, {
            deletedByAdmin: false,
            deletedByAdminAt: FieldValue.delete(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        return true;
      });
      if (!found) return res.status(404).json({ error: 'Order not found' });
      invalidateCalendarSessionsCache();
      return res.json({ success: true });
    }

    return res.status(400).json({ error: 'Invalid action' });
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      const retryAfterSeconds = err instanceof FirestoreQuotaPausedError ? err.retryAfterSeconds : Math.max(1, firestoreQuota.retryAfterSeconds);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(503).json({ success: false, code: 'FIRESTORE_QUOTA', error: 'Firestore temporarily unavailable.' });
    }
    console.error('[orderRoutes] /admin/orders:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Admin Quick Status Change
router.patch('/admin/orders/:orderId/status', verifyAdminToken, async (req, res) => {
  const { orderId } = req.params;
  if (typeof orderId !== 'string' || !ORDER_ID_RE.test(orderId)) {
    return res.status(400).json({ error: 'A valid orderId is required' });
  }
  const { status, cancellationCharge } = req.body || {};
  if (typeof status !== 'string' || !status.trim()) {
    return res.status(400).json({ error: 'A valid status is required' });
  }
  try {
    const db = getFirestore();
    const orderRef = db.collection('orders').doc(orderId);
    const result = await commitAdminOrderMutation(orderRef, {
      status, ...(cancellationCharge === undefined ? {} : { cancellationCharge }),
    }, { autoQueueInvoice: true, actor: (req as typeof req & { user?: { uid?: string } }).user?.uid });
    if ('error' in result)
      return res.status(result.httpStatus || 400).json({ error: result.error });
    const { oldData, updates } = result;

    await announceAdminStatusChange(orderId, oldData, updates);

    invalidateCalendarSessionsCache();

    return res.json({ success: true, invoiceNo: updates.invoiceNo, status: updates.status });
  } catch (err) {
    console.error('[orderRoutes] /admin/orders/:orderId/status:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Customer update: authenticate before transaction, then check ownership and
// pending status against the same snapshot used for the write.
router.post('/orders/update', customerOrderActionLimiter, async (req, res) => {
  const { orderId, notes, time } = req.body || {};
  if (typeof orderId !== 'string' || !ORDER_ID_RE.test(orderId))
    return res.status(400).json({ error: 'A valid orderId is required' });
  const callerUid = await verifyCustomerIdToken(req);
  if (!callerUid) return res.status(403).json({ error: 'Not authorized to update this order' });

  try {
    const db = getFirestore();
    const orderRef = db.collection('orders').doc(orderId);
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) return { error: 'Order not found', httpStatus: 404 } as const;
      const oldData = snap.data() as OrderData;
      const ownerUid = oldData.userId || oldData.uid || null;
      if (!ownerUid || ownerUid !== callerUid) {
        return { error: 'Not authorized to update this order', httpStatus: 403 } as const;
      }
      if (oldData.status !== 'pending') {
        return {
          error: `Cannot update order in '${oldData.status}' status. Only pending orders can be updated.`,
          httpStatus: 400,
        } as const;
      }
      const updates: Partial<OrderData> = { updatedAt: FieldValue.serverTimestamp() };
      if (typeof notes === 'string') updates.notes = notes.slice(0, 5000);
      if (time !== undefined) {
        const dateVal = getOrderEventDate(oldData);
        const dateTime = toMalaysiaDateTime(dateVal, time);
        if (!dateTime) return { error: 'Valid event time (HH:mm) is required', httpStatus: 400 } as const;
        // An unchanged time in a notes-only edit must not reapply the booking cutoff.
        if (dateTime.slice(11, 16) !== oldData.time) {
          const quantity = Number(oldData.quantity ?? oldData.guests ?? oldData.pax);
          if (!Number.isSafeInteger(quantity) || quantity <= 0)
            return { error: 'Order quantity is invalid', httpStatus: 400 } as const;
          const issue = getBookingNoticeError(dateVal, time, quantity);
          if (issue === 'past')
            return { error: 'Event time cannot be in the past.', httpStatus: 400 } as const;
          if (issue === 'notice')
            return { error: 'Event time does not meet the minimum advance booking notice.', httpStatus: 400 } as const;
          if (issue === 'invalid')
            return { error: 'Valid event date and time are required', httpStatus: 400 } as const;
        }
        updates.time = dateTime.slice(11, 16);
        updates.dateTime = dateTime;
        updates.calendarDateKey = dateTime.slice(0, 10);
      }
      updates.calendarSyncVersion = enqueueCalendarRevision(tx, orderId, oldData.calendarSyncVersion);
      tx.update(orderRef, updates);
      return { oldData, updates };
    });
    if ('error' in result)
      return res.status(result.httpStatus || 400).json({ error: result.error });
    invalidateCalendarSessionsCache();
    return res.json({ success: true, message: 'Order updated successfully' });
  } catch (err) {
    console.error('[orderRoutes] /orders/update:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Customer cancel request: make the transition and ownership check atomic.
router.post('/orders/cancel', customerOrderActionLimiter, async (req, res) => {
  const { orderId } = req.body || {};
  if (typeof orderId !== 'string' || !ORDER_ID_RE.test(orderId))
    return res.status(400).json({ error: 'A valid orderId is required' });
  const callerUid = await verifyCustomerIdToken(req);
  if (!callerUid) return res.status(403).json({ error: 'Not authorized to cancel this order' });

  try {
    const db = getFirestore();
    const orderRef = db.collection('orders').doc(orderId);
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) return { error: 'Order not found', httpStatus: 404 } as const;
      const oldData = snap.data() as OrderData;
      const ownerUid = oldData.userId || oldData.uid || null;
      if (!ownerUid || ownerUid !== callerUid) {
        return { error: 'Not authorized to cancel this order', httpStatus: 403 } as const;
      }
      const block = cancelRequestBlock(oldData);
      if (block === 'status') {
        return {
          error: `Cannot request cancellation for order in '${oldData.status || 'pending'}' status.`,
          httpStatus: 400,
        } as const;
      }
      if (block) {
        const bm = oldData.lang === 'bm';
        return {
          error: block === 'on_the_way'
            ? (bm ? 'Tempahan ini sudah dalam perjalanan. Sila telefon restoran.' : 'This order is already on its way. Please phone the restaurant.')
            : (bm
              ? `Pembatalan dalam app ditutup ${CANCEL_REQUEST_HOURS} jam sebelum majlis. Sila telefon restoran.`
              : `Cancelling in the app closes ${CANCEL_REQUEST_HOURS} hours before the event. Please phone the restaurant.`),
          code: block === 'on_the_way' ? 'CANCEL_ON_THE_WAY' : 'CANCEL_TOO_LATE',
          httpStatus: 409,
        } as const;
      }
      const updates: Partial<OrderData> = {
        status: 'cancel_requested',
        statusBeforeCancel: String(oldData.status || 'pending').toLowerCase().trim(),
        cancelRequestedAt: new Date().toISOString(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      updates.calendarSyncVersion = enqueueCalendarRevision(tx, orderId, oldData.calendarSyncVersion);
      tx.update(orderRef, updates);
      return { oldData, updates };
    });
    if ('error' in result)
      return res.status(result.httpStatus || 400).json({ error: result.error, ...('code' in result ? { code: result.code } : {}) });
    const { oldData, updates } = result;
    const mergedOrderData = { ...oldData, ...updates, id: orderId, status: 'cancel_requested' };
    invalidateCalendarSessionsCache();

    const transporter = createBrevoTransporter();
    const senderEmail = process.env.SENDER_EMAIL || process.env.SMTP_USER || '';
    await notifyCustomerOfStatusChange(
      transporter,
      mergedOrderData,
      'cancel_requested',
      senderEmail,
      process.env.SMTP_USER,
      process.env.SMTP_PASS
    ).catch((err) => console.error('[Email] Failed to notify cancel request:', err));

    sendNotificationToTopic(
      'new_orders',
      '⚠️ Permintaan Pembatalan Tempahan',
      // No customer name in a topic push (audit M13).
      `Pelanggan memohon pembatalan tempahan ${mergedOrderData.invoiceNo || orderId}. Buka app untuk butiran.`,
      {
        type: 'cancel_requested',
        orderId: String(orderId),
        invoiceNo: String(mergedOrderData.invoiceNo || ''),
      }
    ).catch((err) =>
      console.error('[FCM] Failed to send cancel request push to admin topic:', err)
    );
    return res.json({ success: true });
  } catch (err) {
    console.error('[orderRoutes] /orders/cancel:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Customer hide: ownership and payment must still hold at commit time.
router.post('/orders/delete', customerOrderActionLimiter, async (req, res) => {
  const { orderId } = req.body || {};
  if (typeof orderId !== 'string' || !ORDER_ID_RE.test(orderId))
    return res.status(400).json({ error: 'A valid orderId is required' });
  const callerUid = await verifyCustomerIdToken(req);
  if (!callerUid) return res.status(403).json({ error: 'Not authorized to delete this order' });

  try {
    const db = getFirestore();
    const orderRef = db.collection('orders').doc(orderId);
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) return { error: 'Order not found', httpStatus: 404 } as const;
      const orderData = snap.data() as OrderData;
      const ownerUid = orderData.userId || orderData.uid || null;
      if (!ownerUid || ownerUid !== callerUid) {
        return { error: 'Not authorized to delete this order', httpStatus: 403 } as const;
      }
      if (!canHideOwnOrder(orderData)) {
        const bm = orderData.lang === 'bm';
        return String(orderData.status || '').toLowerCase() === 'billed'
          ? {
            error: bm
              ? 'Invois ini belum dibayar. Ia boleh disorok selepas dibayar.'
              : 'This invoice is not paid yet. You can hide it once it is paid.',
            code: 'INVOICE_UNPAID',
            httpStatus: 409,
          } as const
          : {
            error: bm
              ? 'Tempahan boleh disorok selepas invoisnya dibayar.'
              : 'An order can be hidden once its invoice is paid.',
            httpStatus: 403,
          } as const;
      }
      // Removing an invoice from the customer history must not destroy the
      // financial/order record that administration may still need.
      tx.update(orderRef, {
        deletedByUser: true,
        deletedByUserAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { deleted: true } as const;
    });
    if ('error' in result)
      return res.status(result.httpStatus || 400).json({ error: result.error, ...('code' in result ? { code: result.code } : {}) });
    invalidateCalendarSessionsCache();
    return res.json({ success: true, message: 'Order removed successfully.' });
  } catch (err) {
    console.error('[orderRoutes] /orders/delete:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/** One reminder per order in this many hours, so the button cannot flood the admins' phones. */
const REMINDER_WAIT_HOURS = 3;

// Only an authenticated owner can nudge admin for an order. A guest order
// without an authenticated owner must not be mutable by anyone knowing its ID.
router.post('/orders/poke', customerOrderActionLimiter, async (req, res) => {
  const { orderId } = req.body || {};
  if (typeof orderId !== 'string' || !ORDER_ID_RE.test(orderId))
    return res.status(400).json({ error: 'A valid orderId is required' });
  const callerUid = await verifyCustomerIdToken(req);
  if (!callerUid) return res.status(403).json({ error: 'Not authorized to poke this order' });

  try {
    const db = getFirestore();
    const orderRef = db.collection('orders').doc(orderId);
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) return { error: 'Order not found', httpStatus: 404 } as const;
      const data = snap.data() as OrderData;
      const ownerUid = data.userId || data.uid || null;
      if (!ownerUid || ownerUid !== callerUid || data.deletedByUser || data.deletedByAdmin) {
        return { error: 'Not authorized to poke this order', httpStatus: 403 } as const;
      }
      const lastPoked = toJSDate(data.lastPokedAt)?.getTime() ?? 0;
      if (Date.now() - lastPoked < REMINDER_WAIT_HOURS * 3_600_000) {
        return {
          error: data.lang === 'bm'
            ? `Restoran sudah diingatkan. Anda boleh ingatkan sekali lagi selepas ${REMINDER_WAIT_HOURS} jam.`
            : `The restaurant has been reminded. You can remind it again after ${REMINDER_WAIT_HOURS} hours.`,
          code: 'REMINDED_ALREADY',
          httpStatus: 429,
        } as const;
      }
      tx.update(orderRef, {
        lastPokedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { data } as const;
    });
    if ('error' in result)
      return res.status(result.httpStatus || 400).json({ error: result.error, ...('code' in result ? { code: result.code } : {}) });
    const number = String(result.data.invoiceNo || result.data.quoteNo || orderId);
    void sendNotificationToTopic(
      'new_orders',
      'Pelanggan mengingatkan',
      // No customer name in a topic push (audit M13).
      `Tempahan ${number} masih menunggu jawapan. Status: ${getOrderStatus(result.data.status, 'bm').label}.`,
      { type: 'customer_reminder', orderId, invoiceNo: number },
    ).catch((err) => console.error('[FCM] Failed to send reminder push to admin topic:', err));
    return res.json({ success: true, message: 'Admin has been nudged!' });
  } catch (err) {
    console.error('[orderRoutes] /orders/poke:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Send Preliminary Invoice
const preliminaryInvoiceLimiter = createDistributedRateLimiter({
  prefix: 'preliminary_invoice',
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { success: false, error: 'Too many requests. Please try again later.' },
});

router.post(
  '/orders/:id/send-preliminary-invoice',
  preliminaryInvoiceLimiter,
  requireVerifiedCustomerOrder,
  async (req, res) => {
    const { id } = req.params;
    const { email, name, lang } = req.body || {};

    if (!id || typeof id !== 'string' || !ORDER_ID_RE.test(id) || !email) {
      return res.status(400).json({ error: 'Valid id and email are required' });
    }

    try {
      const db = getFirestore();
      const orderSnap = await db.collection('orders').doc(id).get();
      if (!orderSnap.exists) {
        return res.status(404).json({ error: 'Order not found' });
      }

      const orderData = orderSnap.data() as OrderData;
      if (!orderData.userId || orderData.userId !== res.locals.verifiedCustomerUid) {
        return res
          .status(403)
          .json({ error: 'Only the verified order owner may request this invoice.' });
      }
      if (!orderData.email || orderData.email.toLowerCase() !== String(email).toLowerCase()) {
        return res.status(403).json({ error: 'Email does not match order record' });
      }

      // The order's email is typed by the customer and not checked, so this automatic
      // quotation only goes to the signed-in customer's own verified address. The typed
      // address still gets the real invoice, which the admin sends after reviewing it.
      const accountEmail = String(res.locals.verifiedCustomerEmail || '');
      if (!accountEmail) {
        return res.status(409).json({ error: 'Your account has no verified email to send the quotation to.' });
      }

      if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
        throw new Error('SMTP not configured (SMTP_USER/SMTP_PASS missing)');
      }

      const orderForPdf: any = { ...orderData, id: orderSnap.id };
      orderForPdf.lang = lang === 'en' ? 'en' : 'bm';
      if (!orderForPdf.invoiceNo) {
        orderForPdf.invoiceNo = await generateSequentialInvoiceNo(
          true,
          orderForPdf.eventDate || orderForPdf.date
        );
        await db
          .collection('orders')
          .doc(id)
          .update({
            invoiceNo: orderForPdf.invoiceNo,
            updatedAt: FieldValue.serverTimestamp(),
          })
          .catch((err) => console.warn('[Preliminary Invoice] Could not persist invoiceNo:', err));
      }
      const pdfBuffer = await generateServerInvoicePdf(orderForPdf, false);

      const transporter = createBrevoTransporter();
      const senderEmail = process.env.SENDER_EMAIL || process.env.SMTP_USER;
      const isBm = lang === 'bm';
      const attachmentRef = String(orderForPdf.invoiceNo || id).replace(/[^\w.-]+/g, '_');

      await transporter.sendMail({
        from: `"Restoran Wawasan" <${senderEmail}>`,
        to: accountEmail,
        subject: isBm
          ? `Tempahan Anda Diterima - Rujukan #${id}`
          : `Your Booking Was Received - Ref #${id}`,
        text: isBm
          ? `Salam ${name || ''}, terima kasih atas tempahan anda. Sila lihat sebut harga yang dilampirkan.`
          : `Hi ${name || ''}, thank you for your booking. Please see the attached quotation.`,
        attachments: [
          {
            filename: `Quotation_${attachmentRef}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
        ],
      });

      return res.json({ success: true, sentTo: accountEmail });
    } catch (err) {
      console.error('[orderRoutes] /orders/:id/send-preliminary-invoice:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

const calendarSessionsLimiter = createLocalRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: { success: false, error: 'Too many requests. Please try again later.' },
});

export function invalidateCalendarSessionsCache(): void { publicCalendar.invalidate(); }

// Calendar notes are available to signed-in members and administrators.
// Authenticate using verified tokens; never trust a userId supplied by the UI.
const calendarNoteLimiter = customerOrderActionLimiter;

async function getCalendarNoteActor(
  req: import('express').Request
): Promise<{ userId: string; isAdmin: boolean } | null> {
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  if (!token) return null;
  const admin = await verifyAdminJwtWithRevocation(token);
  if (admin?.admin) return { userId: 'admin', isAdmin: true };
  // The admin normally signs in with a Firebase account (e-mail/password or Google) whose
  // verified e-mail is allow-listed. That same account can also be used as a customer, so
  // it must still count as the admin here, or its notes are saved as a customer's and the
  // other customers' notes disappear from its calendar.
  const verified = await verifyFirebaseIdToken(token);
  if (!verified?.uid) return null;
  if (isFirebaseAdminIdentity(verified)) return { userId: 'admin', isAdmin: true };
  return { userId: verified.uid, isAdmin: false };
}

// Admin sessions may use a server JWT without a Firebase client session.
// This authenticated read endpoint keeps their calendar notes available when
// a Firestore browser subscription is unavailable. Never return other members'
// notes to a regular customer.
router.get('/calendar-notes', calendarNoteLimiter, async (req, res) => {
  try {
    const actor = await getCalendarNoteActor(req);
    if (!actor)
      return res.status(401).json({ success: false, error: 'Sign in to view calendar notes.' });
    const month = req.query.month;
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({ success: false, error: 'A valid YYYY-MM month is required.' });
    }

    const notesCollection = getFirestore().collection('calendar_notes');
    // Avoid requiring a composite index for member + date. The API checks the
    // month again after fetching the authenticated member's notes.
    const snapshot = actor.isAdmin
      ? await notesCollection
          .where('date', '>=', `${month}-01`)
          .where('date', '<=', `${month}-31`)
          .get()
      : await notesCollection.where('userId', '==', actor.userId).get();
    const notes = snapshot.docs.flatMap((doc) => {
      const data = doc.data();
      if (typeof data.date !== 'string' || !data.date.startsWith(`${month}-`)) return [];
      if (!actor.isAdmin && data.userId !== actor.userId) return [];
      return [
        {
          id: doc.id,
          date: data.date,
          userId: data.userId,
          userName: data.userName || (actor.isAdmin ? 'Admin' : 'Customer'),
          note: typeof data.note === 'string' ? data.note : '',
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
        },
      ];
    });
    return res.json({ success: true, notes });
  } catch (err) {
    console.error('[Calendar Notes] GET Error:', err);
    return res.status(500).json({ success: false, error: 'Could not load calendar notes.' });
  }
});

router.post('/calendar-notes', calendarNoteLimiter, async (req, res) => {
  try {
    const actor = await getCalendarNoteActor(req);
    if (!actor)
      return res.status(401).json({ success: false, error: 'Sign in to save calendar notes.' });
    const { date, note, expectedUpdatedAt } = req.body || {};
    if (
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      toISODateString(date) !== date
    ) {
      return res.status(400).json({ success: false, error: 'A valid calendar date is required.' });
    }
    if (typeof note !== 'string' || !note.trim() || note.trim().length > 500) {
      return res.status(400).json({ success: false, error: 'Note must contain 1–500 characters.' });
    }
    if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== null && typeof expectedUpdatedAt !== 'string') {
      return res.status(400).json({ success: false, error: 'Invalid calendar note version.' });
    }

    const docId = `${actor.userId}_${date}`;
    const ref = getFirestore().collection('calendar_notes').doc(docId);
    const outcome = await getFirestore().runTransaction(async (transaction) => {
      const current = await transaction.get(ref);
      const currentData = current.data();
      const currentUpdatedAt = typeof currentData?.updatedAt === 'string' ? currentData.updatedAt : '';
      // PakHub and Pu apps from before 1.3.478 send no version at all: their last save wins, as it
      // always did. null means "I expect no note yet", a string "I saw this version".
      if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== (current.exists ? currentUpdatedAt : null)) {
        return { conflict: true as const };
      }

      const updatedAt = new Date(Math.max(Date.now(), Date.parse(currentUpdatedAt) + 1 || 0)).toISOString();
      transaction.set(ref, {
        date,
        userId: actor.userId,
        userName: actor.isAdmin ? 'Admin' : 'Customer',
        note: note.trim(),
        updatedAt,
      });
      return { conflict: false as const, updatedAt };
    });
    if (outcome.conflict) {
      return res.status(409).json({
        success: false,
        code: 'CALENDAR_NOTE_CONFLICT',
        error: 'This note changed on another device. Reload it before saving again.',
      });
    }
    return res.json({ success: true, docId, updatedAt: outcome.updatedAt });
  } catch (err) {
    console.error('[Calendar Notes] POST Error:', err);
    return res.status(500).json({ success: false, error: 'Could not save calendar note.' });
  }
});

router.delete('/calendar-notes/:docId', calendarNoteLimiter, async (req, res) => {
  try {
    const actor = await getCalendarNoteActor(req);
    if (!actor)
      return res.status(401).json({ success: false, error: 'Sign in to delete calendar notes.' });
    const { docId } = req.params;
    if (typeof docId !== 'string' || !docId || docId.length > 200 || docId.includes('/')) {
      return res.status(400).json({ success: false, error: 'Invalid note ID.' });
    }
    const expectedUpdatedAt = req.get('If-Match');
    const ref = getFirestore().collection('calendar_notes').doc(docId);
    const outcome = await getFirestore().runTransaction(async (transaction) => {
      const current = await transaction.get(ref);
      if (!current.exists) return { missing: true as const };
      const data = current.data();
      if (!actor.isAdmin && data?.userId !== actor.userId) return { forbidden: true as const };
      const currentUpdatedAt = typeof data?.updatedAt === 'string' ? data.updatedAt : '';
      // No header: an app from before note versions, see the save above.
      if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== currentUpdatedAt) {
        return { conflict: true as const };
      }
      transaction.delete(ref);
      return { deleted: true as const };
    });
    if ('missing' in outcome) return res.status(404).json({ success: false, error: 'Note not found.' });
    if ('forbidden' in outcome) return res.status(403).json({ success: false, error: 'Not authorized to delete this note.' });
    if ('conflict' in outcome) {
      return res.status(409).json({
        success: false,
        code: 'CALENDAR_NOTE_CONFLICT',
        error: 'This note changed on another device. Reload it before deleting.',
      });
    }
    return res.json({ success: true });
  } catch (err) {
    console.error('[Calendar Notes] DELETE Error:', err);
    return res.status(500).json({ success: false, error: 'Could not delete calendar note.' });
  }
});

const bookedOnly = ({ count }: { count: number }) => ({ count: count > 0 ? 1 : 0, pax: 0 });

async function handlePublicCalendar(
  req: import('express').Request, res: import('express').Response, view: 'all' | 'orders' | 'sessions',
) {
  res.setHeader('Cache-Control', 'no-store');
  const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
  if ((from && toISODateString(from) !== from) || (to && toISODateString(to) !== to) || (from && to && from > to)) {
    return res.status(400).json({ success: false, error: 'Invalid calendar date range.' });
  }
  try {
    const data = await publicCalendar.getData(from, to);
    // This answer needs no sign-in, so it says "booked" or "free" and never how much business
    // there is. The shape stays for the apps already installed.
    const sessions = Object.fromEntries(Object.entries(data.sessions).map(([date, day]) => [date, {
      breakfast: bookedOnly(day.breakfast), lunch: bookedOnly(day.lunch), hi_tea: bookedOnly(day.hi_tea),
    }]));
    // Individual records belong in the authenticated Firestore streams.
    // Retain the legacy orders-array response shape without exposing order IDs.
    return res.json({ success: true, ...(view !== 'sessions' ? { orders: [] } : {}),
      ...(view !== 'orders' ? { sessions } : {}) });
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      const retryAfterSeconds = error instanceof FirestoreQuotaPausedError ? error.retryAfterSeconds : Math.max(1, firestoreQuota.retryAfterSeconds);
      res.setHeader('Retry-After', retryAfterSeconds);
      return res.status(503).json({ success: false, code: 'FIRESTORE_QUOTA',
        error: 'Calendar data is temporarily unavailable. Please try again later.', retryAfterSeconds });
    }
    console.error('[PublicCalendar] Read failed:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
router.get('/calendar-data', calendarSessionsLimiter, (req, res) => handlePublicCalendar(req, res, 'all'));
router.get('/calendar-sessions', calendarSessionsLimiter, (req, res) => handlePublicCalendar(req, res, 'sessions'));
router.get('/calendar-orders', calendarSessionsLimiter, (req, res) => handlePublicCalendar(req, res, 'orders'));

// Rider GPS session routes share the existing order API mount.
router.use(riderRoutes);

export default router;
