import { normalizeLocationDetails } from '../../src/lib/locationDetails.js';
import { calculateOrderPricing, orderPlace, validCharge } from '../../src/lib/orderCharges.js';
import { Router } from 'express';
import { CURRENT_INVOICE_LAYOUT } from '../../src/lib/invoiceBatch.js';
import { orderBillingMode } from '../../src/lib/billingMode.js';
import { invoiceRecipients } from '../../src/lib/invoiceRecipients.js';
import { getFirestore, planOfficialInvoiceNumbers, verifyFirebaseIdToken, isFirebaseAdminIdentity, sendNotificationToTopic } from '../firebaseAdmin.js';
import { verifyAdminJwtWithRevocation } from '../adminAuth.js';
import { FieldValue } from 'firebase-admin/firestore';
import { createDistributedRateLimiter } from '../distributedRateLimit.js';
import { invoiceQueue } from '../services/invoiceQueue.js';
import { prepareIndividualEvidence } from '../services/individualInvoiceEvidence.js';
import { InvoiceTotalMismatchError } from '../services/serverPdfService.js';
import { writeIssuedDocument } from '../services/invoiceDocuments.js';
import { telemetry } from '../telemetry.js';
import { getOrderEventDate } from '../../src/lib/orderTimestamp.js';
import { publicCalendar } from '../services/publicCalendar.js';
import { enqueueCalendarRevision } from '../services/bookingOutbox.js';
import { commitAdminOrderMutation } from '../services/orderMutations.js';
import { announceAdminStatusChange } from '../services/adminStatusEffects.js';
import { isRejectionReasonCode } from '../../src/lib/rejectionReasons.js';
import { resolveVerifiedPetronasCode } from '../../src/lib/petronasAutofill.js';
import { UNPRICED_STATUSES } from '../../src/lib/orderStatus.js';

const router = Router();
let upcomingFallbackRead: Promise<FirebaseFirestore.QuerySnapshot> | undefined;

// Consistent with the rest of the codebase's distributed rate limiting
// (orderRoutes.ts, authRoutes.ts, invoiceRoutes.ts all use this pattern).
const widgetPricingLimiter = createDistributedRateLimiter({
  prefix: 'widget_pricing',
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: { success: false, error: 'Too many widget requests. Please try again later.' },
});

// Same budget as the pricing widget endpoints (widgets refresh about every 30 minutes).
// This route does a full collection scan, so it must not be the one unthrottled widget path.
const widgetUpcomingLimiter = createDistributedRateLimiter({
  prefix: 'widget_upcoming',
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: { success: false, error: 'Too many widget requests. Please try again later.' },
});

// ─── Admin authentication for privileged widget endpoints ─────────────────────
// Requires verified Admin credentials (server-signed admin JWT or Firebase ID token).
// A key embedded in a distributed APK is not an authentication factor.
export async function verifyAdminAuth(req: any, res: any, allowWidget = false): Promise<boolean> {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  // 1. Verify via server-signed Admin JWT (with revocation check — S-1 fix)
  if (token) {
    const jwtPayload = await verifyAdminJwtWithRevocation(token, allowWidget);
    if (jwtPayload && jwtPayload.admin === true) {
      req.user = jwtPayload;
      return true;
    }

    // 2. Verify via Firebase ID token
    try {
      const decoded = await verifyFirebaseIdToken(token);
      if (decoded && isFirebaseAdminIdentity(decoded)) {
        req.user = decoded;
        return true;
      }
    } catch {
      // Invalid or expired Firebase token: reject below.
    }
  }

  // No shared-key fallback: distributed APK contents are inspectable.
  telemetry.captureException(new Error('Unauthorized privileged widget access attempt'), {
    req,
    metadata: { reason: 'Missing or invalid admin credentials' },
  });

  res.status(401).json({
    success: false,
    error: 'Unauthorized: valid admin credentials required.',
  });
  return false;
}

// Helper to format meal types into clean Malay labels
function formatMealTypeBM(meals: any): string {
  if (!meals) return 'Katering';
  const arr = Array.isArray(meals) ? meals : [String(meals)];
  if (arr.length === 0) return 'Katering';
  const map: Record<string, string> = {
    breakfast: 'Sarapan',
    // The price widget on phones already out there looks for this exact word: never respell it.
    lunch: 'Tengahari',
    hi_tea: 'Hi-Tea',
    dinner: 'Makan Malam',
  };
  return arr.map(m => map[m] || m).join(' + ');
}

// ─── 1. Upcoming orders widget (admin-authenticated) ──────────────────────────
// Operational order data is restricted to authenticated administrators.
// Enables scroll with configurable limit (default 50)
router.get('/widget/upcoming-orders', widgetUpcomingLimiter, async (req, res) => {
  if (!(await verifyAdminAuth(req, res, true))) return;

  try {
    const db = getFirestore();
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);

    // Do not constrain this legacy-compatible read by eventDate: older documents
    // may only contain date/dateTime, and Firestore filters omit missing fields.
    const collection = db.collection('orders');
    // Only use the normalized date index after the existing verified migration.
    // Legacy fallback remains complete until that operational gate is enabled.
    const indexed = process.env.FIRESTORE_CALENDAR_INDEX_READY === 'true';
    // Delivered and completed orders are done: the widget lists only orders still to come.
    const excludedStatuses = new Set(['cancelled', 'rejected', 'cancel_requested', 'delivered', 'completed']);

    const mapOrders = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => docs
      .map(doc => {
        const d = doc.data();
        const status = d.status || 'pending';
        // Admin "delete" is a soft-delete when the order has an owning
        // customer account (see POST /admin/orders action=delete in
        // orderRoutes.ts): the doc stays in `orders` with deletedByAdmin:
        // true instead of being removed. Every other consumer of this
        // collection (orderRoutes.ts lines ~633/716/781) already filters
        // this flag out; the widget endpoints previously didn't, which
        // let admin-deleted orders keep showing as ghost records in the
        // home-screen widget until the customer separately hard-deleted
        // their own copy.
        if (d.deletedByAdmin) return null;
        if (excludedStatuses.has(status)) return null;

        const mealsArr = Array.isArray(d.meals) ? d.meals : (d.meals ? [d.meals] : []);
        const mealTypeStr = formatMealTypeBM(mealsArr);
        const locStr = d.location || d.deliveryLocation || d.address || d.venue || orderPlace(d, true) || 'Lokasi Belum Dinyatakan';
        const normalizedEventDate = getOrderEventDate(d);
        if (!normalizedEventDate || normalizedEventDate < todayStr) return null;

        return {
          id: doc.id,
          eventDate: normalizedEventDate,
          date: normalizedEventDate,
          time: d.time || null,
          meals: mealsArr,
          mealType: mealTypeStr,
          quantity: d.quantity || d.guests || d.pax || 0,
          location: locStr,
          // Block / floor / room typed by the customer, for the rider only.
          locationDetails: normalizeLocationDetails(d.locationDetails),
          // Admin-authenticated endpoint: provide customer/company label for widget display
          to: d.to || d.company || d.name || 'Tempahan',
          menu: d.menu || '',
          status: status,
        };
      })
      .filter((o): o is NonNullable<typeof o> => o !== null)
      .sort((a, b) =>
        String(a.eventDate || '').localeCompare(String(b.eventDate || '')) ||
        String(a.time || '').localeCompare(String(b.time || '')) ||
        a.id.localeCompare(b.id));

    let orders: ReturnType<typeof mapOrders> = [];
    if (!indexed) {
      upcomingFallbackRead ??= collection.get().finally(() => {
        upcomingFallbackRead = undefined;
      });
      orders = mapOrders((await upcomingFallbackRead).docs);
    } else {
      const pageSize = 100;
      let query = collection.where('calendarDateKey', '>=', todayStr).orderBy('calendarDateKey', 'asc').limit(pageSize);
      while (orders.length < limitNum) {
        const page = await query.get();
        orders.push(...mapOrders(page.docs));
        if (page.size < pageSize) break;
        query = collection.where('calendarDateKey', '>=', todayStr).orderBy('calendarDateKey', 'asc').startAfter(page.docs[page.docs.length - 1]).limit(pageSize);
      }
    }
    orders = orders.slice(0, limitNum);

    return res.json({ success: true, orders, date: todayStr, count: orders.length });
  } catch (err) {
    console.error('[Widget upcoming-orders Error]:', err);
    return res.status(500).json({ success: false, error: 'Unable to load upcoming orders.' });
  }
});

// ─── 2. Orders for the PRICING widget (admin-authenticated) ──────────────────
// Returns orders (both past and new/upcoming) that have not had their prices keyed in yet.
// Query checks status in ['pending', 'approved'] and filters out any already billed.
router.get(['/widget/today-pricing-orders', '/widget/unpriced-orders'], widgetPricingLimiter, async (req, res) => {
  if (!(await verifyAdminAuth(req, res, true))) return;

  try {
    const db = getFirestore();
    const now = new Date();
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(now);

    // Fetch all pending / approved orders across past, today, and future
    const snapshot = await db.collection('orders')
      .where('status', 'in', [...UNPRICED_STATUSES])
      .get();

    let pastCount = 0;
    let todayCount = 0;
    let upcomingCount = 0;

    const unpricedOrders = snapshot.docs
      .map(doc => {
        const d = doc.data();
        // Same soft-delete gap as /widget/upcoming-orders — see comment there.
        if (d.deletedByAdmin) return null;

        const eventDateVal = getOrderEventDate(d) || '';
        const isBilled = d.status === 'billed';
        const hasPrices = d.prices && Object.keys(d.prices).length > 0 && Number(d.totalAmount) > 0;

        // Skip orders that are already billed or priced
        if (isBilled || hasPrices) {
          return null;
        }

        const mealsArr = Array.isArray(d.meals) ? d.meals : (d.meals ? [d.meals] : []);
        const mealTypeStr = formatMealTypeBM(mealsArr);

        const isPast = Boolean(eventDateVal && eventDateVal < todayStr);
        const isToday = Boolean(eventDateVal && eventDateVal === todayStr);
        const isUpcoming = Boolean(eventDateVal && eventDateVal > todayStr);

        if (isPast) pastCount++;
        else if (isToday) todayCount++;
        else upcomingCount++;

        return {
          id: doc.id,
          to: d.to || d.company || 'Pelanggan',
          attn: d.attn || d.name || '-',
          meals: mealsArr,
          mealType: mealTypeStr,
          quantity: Number(d.quantity || d.guests || d.pax || 0),
          menu: d.menu || '',
          preparationType: d.preparationType || 'buffet',
          time: d.time || '',
          location: d.location || d.deliveryLocation || d.address || orderPlace(d, true),
          locationDetails: normalizeLocationDetails(d.locationDetails),
          eventDate: eventDateVal,
          date: eventDateVal,
          status: d.status || 'pending',
          isPast,
          isToday,
          isUpcoming,
          dateCategory: isPast ? 'past' : (isToday ? 'today' : 'upcoming'),
          prices: d.prices || {},
          totalAmount: d.totalAmount || null,
          // Lets the widget's confirm step say whether an invoice email goes out.
          billingMode: orderBillingMode(d),
          // ...and to whom, so the admin sees the real recipients before confirming.
          invoiceEmailTo: invoiceRecipients(d).to,
          invoiceEmailCc: invoiceRecipients(d).cc,
          invoiceNo: d.invoiceNo || null,
        };
      })
      .filter((o): o is NonNullable<typeof o> => o !== null);

    // Sort: past unpriced orders first (oldest first so overdue orders get resolved),
    // followed by today's orders, followed by upcoming orders
    unpricedOrders.sort((a, b) => {
      const dateA = a.eventDate || '';
      const dateB = b.eventDate || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return (a.time || '').localeCompare(b.time || '');
    });

    return res.json({
      success: true,
      orders: unpricedOrders,
      date: todayStr,
      count: unpricedOrders.length,
      pastCount,
      todayCount,
      upcomingCount,
    });
  } catch (err) {
    console.error('[Widget today-pricing-orders Error]:', err);
    return res.status(500).json({ success: false, error: 'Unable to load pricing orders.' });
  }
});

// ─── 3. Orders waiting for the owner's approve / reject decision ("Respond" widget) ──
// Only status 'pending', at any date: an order whose date has passed still waits for an
// answer, so it stays listed (flagged isPast) until it is approved or rejected.
const widgetRespondLimiter = createDistributedRateLimiter({
  prefix: 'widget_respond',
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: { success: false, error: 'Too many widget requests. Please try again later.' },
});

router.get('/widget/pending-orders', widgetRespondLimiter, async (req, res) => {
  if (!(await verifyAdminAuth(req, res, true))) return;

  try {
    const db = getFirestore();
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
    const limitNum = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);

    // Single-field equality: served by Firestore's automatic index, no composite index needed.
    const snapshot = await db.collection('orders').where('status', '==', 'pending').get();

    const orders = snapshot.docs
      .map(doc => {
        const d = doc.data();
        if (d.deletedByAdmin) return null;
        const eventDate = getOrderEventDate(d) || '';
        const mealsArr = Array.isArray(d.meals) ? d.meals : (d.meals ? [d.meals] : []);
        return {
          id: doc.id,
          to: d.to || d.company || d.name || 'Pelanggan',
          mealType: formatMealTypeBM(mealsArr),
          quantity: Number(d.quantity || d.guests || d.pax || 0),
          menu: typeof d.menu === 'string' ? d.menu : '',
          time: typeof d.time === 'string' ? d.time : '',
          location: d.location || d.deliveryLocation || d.address || orderPlace(d, true),
          locationDetails: normalizeLocationDetails(d.locationDetails),
          eventDate,
          date: eventDate,
          status: 'pending',
          isPast: Boolean(eventDate && eventDate < todayStr),
        };
      })
      .filter((o): o is NonNullable<typeof o> => o !== null)
      // Nearest date first, so an order whose date has passed sits on top. Undated orders go last.
      .sort((a, b) =>
        (a.eventDate ? 0 : 1) - (b.eventDate ? 0 : 1) ||
        a.eventDate.localeCompare(b.eventDate) ||
        a.time.localeCompare(b.time) ||
        a.id.localeCompare(b.id));

    const total = orders.length;
    return res.json({ success: true, orders: orders.slice(0, limitNum), date: todayStr, count: total });
  } catch (err) {
    console.error('[Widget pending-orders Error]:', err);
    return res.status(500).json({ success: false, error: 'Unable to load pending orders.' });
  }
});

function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      const num = Number(trimmed);
      return Number.isFinite(num) && num > 0 ? num : null;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (value && typeof value === 'object') {
    const obj = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number; _seconds?: number; _nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    const seconds = typeof obj.seconds === 'number' ? obj.seconds : (typeof obj._seconds === 'number' ? obj._seconds : null);
    const nanoseconds = typeof obj.nanoseconds === 'number' ? obj.nanoseconds : (typeof obj._nanoseconds === 'number' ? obj._nanoseconds : 0);
    if (seconds !== null && Number.isFinite(seconds)) {
      const ms = seconds * 1000 + Math.floor((nanoseconds || 0) / 1_000_000);
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
  }
  return null;
}

function getOrderUpdatedAtMs(order: Record<string, any> | undefined): number | null {
  if (!order) return null;
  return (
    parseTimestampMs(order.updatedAt) ??
    parseTimestampMs(order.billedAt) ??
    parseTimestampMs(order.approvedAt)
  );
}

async function recordPricingConflictNotification(params: {
  db: FirebaseFirestore.Firestore;
  orderId: string;
  order?: Record<string, any>;
  submittedPrices: Record<string, number>;
  clientTimestampMs: number | null;
  serverUpdatedAtMs: number | null;
  reason: string;
}): Promise<string | null> {
  const { db, orderId, order, submittedPrices, clientTimestampMs, serverUpdatedAtMs, reason } = params;
  const customerName = String(order?.to || order?.company || order?.name || 'Pelanggan');
  const invoiceNo = order?.invoiceNo ? String(order.invoiceNo) : null;
  const clientTimestampIso = clientTimestampMs !== null ? new Date(clientTimestampMs).toISOString() : null;
  const serverUpdatedAtIso = serverUpdatedAtMs !== null ? new Date(serverUpdatedAtMs).toISOString() : null;
  const createdAt = new Date().toISOString();

  try {
    const ref = await db.collection('admin_notifications').add({
      type: 'pricing_conflict',
      orderId,
      invoiceNo,
      customerName,
      submittedPrices,
      clientTimestamp: clientTimestampIso,
      serverUpdatedAt: serverUpdatedAtIso,
      reason,
      dismissed: false,
      createdAt,
    });

    void sendNotificationToTopic(
      'new_orders',
      'Konflik Penyegerakan Harga Luar Talian',
      // No customer name in a topic push (audit M13); the conflict record keeps it.
      `Perubahan luar talian untuk ${invoiceNo || 'satu tempahan'} ditolak kerana rekod pelayan lebih baharu.`,
      {
        type: 'pricing_conflict',
        orderId,
        notificationId: ref.id,
      }
    ).catch((fcmErr) => {
      console.warn('[Widget] Failed to push pricing conflict alert:', fcmErr);
    });

    return ref.id;
  } catch (err) {
    console.error('[Widget] Failed to record pricing conflict notification:', err);
    return null;
  }
}

// ─── 3. Set pricing + auto-generate & email final invoice (admin-authenticated) ─
// This is the core action of the pricing widget:
//   1. Receive pricePerPax per meal type from widget input (+ optional clientTimestamp)
//   2. Compare clientTimestamp against server updatedAt to reject stale offline overwrites
//   3. Calculate totalAmount
//   4. Generate sequential invoice number
//   5. Generate full PDF (server-side, same design as app)
//   6. Email PDF to customer
//   7. Update Firestore order to status: 'billed'
router.post('/widget/set-pricing', widgetPricingLimiter, async (req, res) => {
  if (!(await verifyAdminAuth(req, res, true))) return;

  const { orderId, prices, clientTimestamp } = req.body as {
    orderId: string;
    prices: Record<string, number>;
    clientTimestamp?: number | string;
  };

  if (!orderId || typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(orderId)) {
    return res.status(400).json({ success: false, error: 'Valid orderId required.' });
  }
  if (!prices || typeof prices !== 'object' || Array.isArray(prices) || Object.keys(prices).length === 0) {
    return res.status(400).json({ success: false, error: 'prices object required.' });
  }

  let clientTimestampMs: number | null = null;
  if (clientTimestamp !== undefined && clientTimestamp !== null) {
    clientTimestampMs = parseTimestampMs(clientTimestamp);
    if (clientTimestampMs === null) {
      return res.status(400).json({ success: false, error: 'clientTimestamp must be a valid epoch timestamp or ISO date string.' });
    }
  }

  // Validate all submitted values before any database or invoice side effects.
  // Match the existing shared monetary validation used by admin billing.
  for (const [meal, price] of Object.entries(prices)) {
    if (!meal.trim() || !validCharge(price) || price <= 0) {
      return res.status(400).json({ success: false, error: 'Each meal must have a valid positive MYR price in whole cents.' });
    }
  }

  try {
    const db = getFirestore();
    const orderRef = db.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orderSnap.data()!;
    if (order.deletedByAdmin) {
      return res.status(404).json({ success: false, error: 'Order is no longer available.' });
    }

    const initialServerUpdatedAtMs = getOrderUpdatedAtMs(order);
    if (clientTimestampMs !== null && initialServerUpdatedAtMs !== null && initialServerUpdatedAtMs > clientTimestampMs) {
      const reason = 'Server record updated more recently than offline pricing submission.';
      const notificationId = await recordPricingConflictNotification({
        db,
        orderId,
        order,
        submittedPrices: prices,
        clientTimestampMs,
        serverUpdatedAtMs: initialServerUpdatedAtMs,
        reason,
      });
      return res.status(409).json({
        success: false,
        conflict: true,
        code: 'PRICING_CONFLICT',
        orderId,
        clientTimestamp: new Date(clientTimestampMs).toISOString(),
        serverUpdatedAt: new Date(initialServerUpdatedAtMs).toISOString(),
        ...(notificationId ? { notificationId } : {}),
        error: 'Conflict: Order was updated more recently on the server. Offline pricing was not applied.',
      });
    }

    const currentStatus = String(order.status || 'pending').toLowerCase().trim();
    // Guard: only price pending/approved orders; don't re-bill a billed or delivered order accidentally
    if (!UNPRICED_STATUSES.has(currentStatus)) {
      if (clientTimestampMs !== null) {
        const notificationId = await recordPricingConflictNotification({
          db,
          orderId,
          order,
          submittedPrices: prices,
          clientTimestampMs,
          serverUpdatedAtMs: initialServerUpdatedAtMs,
          reason: `Order status transitioned to '${currentStatus}' before offline sync completed.`,
        });
        return res.status(409).json({
          success: false,
          conflict: true,
          code: 'PRICING_CONFLICT',
          orderId,
          clientTimestamp: new Date(clientTimestampMs).toISOString(),
          ...(initialServerUpdatedAtMs !== null ? { serverUpdatedAt: new Date(initialServerUpdatedAtMs).toISOString() } : {}),
          ...(notificationId ? { notificationId } : {}),
          invoiceNo: order.invoiceNo || null,
          error: `Conflict: Order is already '${currentStatus}'. Cannot apply offline pricing.`,
        });
      }
      return res.status(409).json({
        success: false,
        error: `Order is already '${currentStatus}'. Cannot re-price.`,
        invoiceNo: order.invoiceNo || null
      });
    }

    const orderMeals = order.meals || [];
    let pricing: ReturnType<typeof calculateOrderPricing>;
    try {
      pricing = calculateOrderPricing(order, prices);
    } catch (error) {
      return res.status(400).json({ success: false, error: error instanceof Error ? error.message : 'Invalid pricing.' });
    }
    const quantity = pricing.quantity;
    let totalAmount = pricing.totalAmount;

    // Generate sequential individual invoice number (RWyyxxxx) when not already invoiced; preserve historical RW numbers and quoteNo
    const hasExistingInvoice = Boolean(order.invoiceNo && !String(order.invoiceNo).startsWith('QT'));
    // An order held for a consolidated invoice is priced only: it keeps its QT number and
    // gets its RW number from the consolidated invoice page.
    const heldForConsolidation = orderBillingMode(order) === 'consolidated';

    // Make the eligibility check, timestamp conflict guard, and billing transition one Firestore transaction.
    // A concurrent request will re-read the order and fail once another request updates or bills it.
    const invoiceGeneratedAt = new Date().toISOString();
    const txResult = await db.runTransaction(async (tx: any) => {
      const freshSnap = await tx.get(orderRef);
      if (!freshSnap.exists) {
        const error: any = new Error('ORDER_NOT_FOUND');
        error.code = 'ORDER_NOT_FOUND';
        throw error;
      }
      const freshOrder = freshSnap.data()!;
      const freshServerUpdatedAtMs = getOrderUpdatedAtMs(freshOrder);
      if (clientTimestampMs !== null && freshServerUpdatedAtMs !== null && freshServerUpdatedAtMs > clientTimestampMs) {
        const error: any = new Error('PRICING_CONFLICT');
        error.code = 'PRICING_CONFLICT';
        error.freshOrder = freshOrder;
        error.serverUpdatedAtMs = freshServerUpdatedAtMs;
        throw error;
      }
      if (freshOrder.deletedByAdmin || !UNPRICED_STATUSES.has(String(freshOrder.status || 'pending').toLowerCase().trim())) {
        const error: any = new Error('ORDER_NOT_ELIGIBLE');
        error.code = 'ORDER_NOT_ELIGIBLE';
        error.currentStatus = freshOrder.status || 'pending';
        error.freshOrder = freshOrder;
        error.serverUpdatedAtMs = freshServerUpdatedAtMs;
        throw error;
      }
      const freshQuantity = Number(freshOrder.quantity ?? freshOrder.guests ?? freshOrder.pax ?? 0);
      const freshMeals = freshOrder.meals || [];
      if (freshQuantity !== quantity || JSON.stringify(freshMeals) !== JSON.stringify(orderMeals)
        || freshOrder.invoiceNo !== order.invoiceNo || orderBillingMode(freshOrder) !== orderBillingMode(order)) {
        const error: any = new Error('ORDER_CHANGED');
        error.code = 'ORDER_CHANGED';
        error.freshOrder = freshOrder;
        error.serverUpdatedAtMs = freshServerUpdatedAtMs;
        throw error;
      }
      const { to: recipientEmail, cc: ccEmail } = invoiceRecipients(freshOrder);
      const deliveryStatus = recipientEmail.includes('@') ? 'queued' : 'skipped_no_email';
      const charges = calculateOrderPricing(freshOrder, prices);
      if (heldForConsolidation) {
        const updates = {
          status: 'billed',
          prices: charges.finalPrices,
          deliveryCharge: charges.deliveryCharge,
          serviceChargeRate: charges.serviceChargeRate,
          serviceChargeAmount: charges.serviceChargeAmount,
          totalAmount: charges.totalAmount,
          billedAt: freshOrder.billedAt || invoiceGeneratedAt,
          updatedAt: FieldValue.serverTimestamp(),
        };
        tx.update(orderRef, { ...updates, calendarSyncVersion: enqueueCalendarRevision(tx, orderId, freshOrder.calendarSyncVersion) });
        return { deliveryStatus: 'held_for_consolidation', invoiceNo: String(order.invoiceNo), mergedOrder: { ...freshOrder, ...updates, id: orderId } };
      }
      // Take the new RW number inside this transaction (reads before writes), so a
      // rejected or failed billing leaves the number free for the next invoice.
      const numberPlan = hasExistingInvoice ? null : await planOfficialInvoiceNumbers(tx, 1);
      const invoiceNo = numberPlan ? numberPlan.numbers[0] : String(order.invoiceNo);
      const updates = {
        status: 'billed',
        prices: charges.finalPrices,
        deliveryCharge: charges.deliveryCharge,
        serviceChargeRate: charges.serviceChargeRate,
        serviceChargeAmount: charges.serviceChargeAmount,
        totalAmount: charges.totalAmount,
        invoiceNo,
        ...(freshOrder.invoiceNo && String(freshOrder.invoiceNo).startsWith('QT')
          ? { quoteNo: freshOrder.quoteNo || String(freshOrder.invoiceNo) }
          : {}),
        officialInvoiceNo: invoiceNo,
        ...(!hasExistingInvoice ? { invoiceLayoutVersion: CURRENT_INVOICE_LAYOUT } : {}),
        billedAt: freshOrder.billedAt || invoiceGeneratedAt,
        invoiceGeneratedAt,
        invoiceDeliveryStatus: deliveryStatus,
        updatedAt: FieldValue.serverTimestamp(),
      } as Record<string, unknown>;
      // Same rule as web billing: a new invoice carries a PETRONAS code only on an
      // exact legal-name match, and a stale code is cleared.
      if (!hasExistingInvoice) {
        const { companyCode: verifiedCode } = resolveVerifiedPetronasCode(String(freshOrder.to || freshOrder.company || ''));
        if (verifiedCode) updates.companyCode = verifiedCode;
        else if (freshOrder.companyCode) updates.companyCode = '';
      }
      const evidence = await prepareIndividualEvidence({ ...freshOrder, ...updates, id: orderId }, (req as typeof req & { user?: { uid?: string } }).user?.uid);
      if (evidence) Object.assign(updates, { invoiceDocumentId: evidence.document.id, invoiceDocumentFingerprint: evidence.fingerprint });
      if (deliveryStatus === 'queued') {
        await invoiceQueue.service.enqueueInTransaction(tx, {
          orderId, orderForPdf: { ...freshOrder, ...updates, id: orderId }, invoiceNo,
          recipientEmail, ccEmail, totalAmount: charges.totalAmount, companyName: freshOrder.to || freshOrder.company || 'Pelanggan',
          lang: freshOrder.lang === 'en' ? 'en' : 'bm',
        });
      }
      numberPlan?.commit();
      if (evidence) writeIssuedDocument(tx, evidence.document);
      tx.update(orderRef, { ...updates, calendarSyncVersion: enqueueCalendarRevision(tx, orderId, freshOrder.calendarSyncVersion) });
      return { deliveryStatus, invoiceNo, mergedOrder: { ...freshOrder, ...updates, id: orderId } };
    });

    const { deliveryStatus, invoiceNo, mergedOrder } = txResult;
    totalAmount = mergedOrder.totalAmount;
    publicCalendar.invalidate();

    telemetry.captureBreadcrumb('Pricing confirmed and invoice delivery queued', {
      orderId,
      invoiceNo,
      totalAmount,
    });

    return res.status(200).json({
      success: true,
      orderId,
      invoiceNo,
      totalAmount,
      status: deliveryStatus,
      message: deliveryStatus === 'held_for_consolidation'
        ? `Harga ${invoiceNo} disimpan. Tempahan menunggu invois konsolidasi.`
        : deliveryStatus === 'queued'
        ? `Invois ${invoiceNo} disahkan. Penghantaran invois sedang diproses di latar belakang.`
        : `Invois ${invoiceNo} disahkan. Tiada alamat e-mel untuk penghantaran.`
    });

  } catch (err) {
    const code = (err as any)?.code;
    if (code === 'ORDER_NOT_FOUND') {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }
    if (err instanceof InvoiceTotalMismatchError) {
      return res.status(err.status).json({ success: false, error: err.message });
    }
    if (code === 'PRICING_CONFLICT' || code === 'ORDER_NOT_ELIGIBLE' || code === 'ORDER_CHANGED') {
      if (clientTimestampMs !== null) {
        const db = getFirestore();
        const serverUpdatedAtMs = (err as any)?.serverUpdatedAtMs ?? null;
        const notificationId = await recordPricingConflictNotification({
          db,
          orderId,
          order: (err as any)?.freshOrder,
          submittedPrices: prices,
          clientTimestampMs,
          serverUpdatedAtMs,
          reason: code === 'PRICING_CONFLICT'
            ? 'Server record updated more recently than offline pricing submission.'
            : `Concurrent modification (${code}) detected during offline pricing sync.`,
        });
        return res.status(409).json({
          success: false,
          conflict: true,
          code: 'PRICING_CONFLICT',
          orderId,
          clientTimestamp: new Date(clientTimestampMs).toISOString(),
          ...(serverUpdatedAtMs !== null ? { serverUpdatedAt: new Date(serverUpdatedAtMs).toISOString() } : {}),
          ...(notificationId ? { notificationId } : {}),
          error: 'Conflict: Order was updated more recently on the server. Offline pricing was not applied.',
        });
      }
      return res.status(409).json({ success: false, error: 'Order changed or is not eligible for pricing. Refresh the widget and try again.' });
    }
    telemetry.captureException(err, { req, metadata: { orderId } });
    return res.status(500).json({ success: false, error: 'Unable to save pricing and queue the invoice.' });
  }
});

// ─── 4. Admin conflict notifications (offline pricing sync conflicts) ────────
router.get('/admin/conflicts', async (req, res) => {
  if (!(await verifyAdminAuth(req, res))) return;
  try {
    const db = getFirestore();
    const snapshot = await db.collection('admin_notifications')
      .where('dismissed', '==', false)
      .get();

    const conflicts = snapshot.docs
      .map(doc => ({ id: doc.id, ...doc.data() }))
      .filter((item: any) => item.type === 'pricing_conflict')
      .sort((a: any, b: any) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    return res.json({ success: true, conflicts });
  } catch (err) {
    console.error('[Widget] Error loading admin conflict notifications:', err);
    return res.status(500).json({ success: false, error: 'Unable to load conflict notifications.' });
  }
});

router.post('/admin/conflicts/:id/dismiss', async (req, res) => {
  if (!(await verifyAdminAuth(req, res))) return;
  const notifId = req.params.id;
  if (!notifId || !/^[A-Za-z0-9_-]{1,128}$/.test(notifId)) {
    return res.status(400).json({ success: false, error: 'Invalid conflict notification id.' });
  }
  try {
    const db = getFirestore();
    const ref = db.collection('admin_notifications').doc(notifId);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, error: 'Conflict notification not found.' });
    }
    await ref.update({
      dismissed: true,
      dismissedAt: new Date().toISOString(),
    });
    return res.json({ success: true, id: notifId });
  } catch (err) {
    console.error('[Widget] Error dismissing conflict notification:', err);
    return res.status(500).json({ success: false, error: 'Unable to dismiss conflict notification.' });
  }
});

// ─── Approve or reject a pending order from the widget's order popup ──────────
// The phone asks for its fingerprint or screen lock before calling this. The server
// still requires an admin widget token and only moves a pending order, in one transaction,
// then tells the customer exactly as the admin order screen does.
router.post('/widget/order-decision', widgetPricingLimiter, async (req, res) => {
  if (!(await verifyAdminAuth(req, res, true))) return;
  const { orderId, decision, reason } = (req.body || {}) as { orderId?: unknown; decision?: unknown; reason?: unknown };
  if (typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(orderId)) {
    return res.status(400).json({ success: false, error: 'Valid orderId required.' });
  }
  if (decision !== 'approve' && decision !== 'reject') {
    return res.status(400).json({ success: false, error: "decision must be 'approve' or 'reject'." });
  }
  // Optional on reject: one of the fixed reason codes (never free text), shown to the customer in the email.
  const hasReason = reason !== undefined && reason !== null && reason !== '';
  if (hasReason && (decision !== 'reject' || !isRejectionReasonCode(reason))) {
    return res.status(400).json({ success: false, error: 'Invalid rejection reason.' });
  }
  const status = decision === 'approve' ? 'approved' : 'rejected';
  try {
    const orderRef = getFirestore().collection('orders').doc(orderId);
    const result = await commitAdminOrderMutation(orderRef, { status, ...(hasReason ? { rejectionReasonCode: reason } : {}) }, {
      requiredStatuses: ['pending'],
      actor: (req as typeof req & { user?: { uid?: string } }).user?.uid,
    });
    if ('error' in result) {
      return res.status(result.httpStatus || 400).json({ success: false, error: result.error });
    }
    await announceAdminStatusChange(orderId, result.oldData, result.updates);
    publicCalendar.invalidate();
    return res.json({
      success: true,
      orderId,
      status,
      message: status === 'approved' ? 'Tempahan diluluskan.' : 'Tempahan ditolak.',
    });
  } catch (err) {
    console.error('[widgetRoutes] /widget/order-decision:', err);
    return res.status(500).json({ success: false, error: 'Ralat pelayan. Cuba lagi.' });
  }
});

export default router;
