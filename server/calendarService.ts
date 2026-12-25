import { orderPlace } from '../src/lib/orderCharges.js';
import { toJSDate, toMalaysiaDateTime } from '../src/lib/dateUtils.js';
import { createHash } from 'node:crypto';
import { google } from "googleapis";
import { getFirestore, type OrderData } from "./firebaseAdmin.js";
import { getLocalOrders, saveLocalOrders } from "./localOrdersStore.js";

export function getGoogleCalendarClient() {
  const rawEmail = process.env.GOOGLE_CALENDAR_CLIENT_EMAIL || process.env.FIREBASE_CLIENT_EMAIL || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_CLIENT_EMAIL;
  let email = rawEmail ? rawEmail.trim() : undefined;
  if (email && ((email.startsWith('"') && email.endsWith('"')) || (email.startsWith("'") && email.endsWith("'")))) {
    email = email.slice(1, -1).trim();
  }

  const rawPrivateKey = process.env.GOOGLE_CALENDAR_PRIVATE_KEY || process.env.FIREBASE_PRIVATE_KEY || process.env.GOOGLE_PRIVATE_KEY || process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  let privateKey = rawPrivateKey ? rawPrivateKey.trim() : undefined;
  if (privateKey) {
    if ((privateKey.startsWith('"') && privateKey.endsWith('"')) || (privateKey.startsWith("'") && privateKey.endsWith("'"))) {
      privateKey = privateKey.slice(1, -1).trim();
    }
    privateKey = privateKey.replace(/\\n/g, "\n");
  }

  if (!email || !privateKey) {
    console.warn("Google Calendar credentials (GOOGLE_CLIENT_EMAIL/GOOGLE_PRIVATE_KEY) not configured. Google Calendar event creation will be skipped.");
    return null;
  }

  try {
    const auth = new google.auth.JWT({
      email,
      key: privateKey,
      scopes: ["https://www.googleapis.com/auth/calendar", "https://www.googleapis.com/auth/calendar.events"]
    });
    return google.calendar({ version: "v3", auth });
  } catch (err) {
    console.error("Failed to initialize Google Calendar client:", err);
    return null;
  }
}

export interface CalendarSyncResult {
  success: boolean;
  eventId?: string;
  error?: string;
  skipped?: boolean;
}

export function resolveCalendarStart(order: Pick<OrderData, 'dateTime' | 'eventDate' | 'date' | 'time'>): Date | null {
  if (order.dateTime) {
    const value = order.dateTime;
    if (typeof value === 'string') {
      const local = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::00)?$/.exec(value.trim());
      if (local) return toJSDate(toMalaysiaDateTime(local[1], local[2]));
      if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return toJSDate(value);
      return null;
    }
    return toJSDate(value);
  }
  return toJSDate(toMalaysiaDateTime(order.eventDate || order.date, order.time));
}

export function calendarEventIdentity(calendarId: string, orderId: string, status: string): string {
  return createHash('sha256').update(JSON.stringify([calendarId, orderId, status.toLowerCase()])).digest('hex');
}

export async function syncGoogleCalendarEvent(orderId: string, passedOrderData?: OrderData): Promise<CalendarSyncResult> {
  try {
    const calendar = getGoogleCalendarClient();
    if (!calendar) {
      return { success: false, skipped: true, error: "Calendar client unconfigured" };
    }

    let orderData: OrderData | undefined = passedOrderData;
    if (!orderData) {
      try {
        const adminDb = getFirestore();
        const docSnap = await adminDb.collection("orders").doc(orderId).get();
        if (docSnap.exists) {
          orderData = docSnap.data() as OrderData;
        }
      } catch (dbErr) {
        console.warn('Firestore sync load failed for order %s:', orderId, dbErr);
      }
    }

    if (!orderData) {
      console.warn('Sync Google Calendar Event: Order %s not found.', orderId);
      return { success: false, error: `Order ${orderId} not found` };
    }

    const startDateTime = resolveCalendarStart(orderData);
    if (!startDateTime) throw new Error('Invalid or missing event date/time; calendar sync blocked.');

    const endDateTime = new Date(startDateTime.getTime() + 3 * 60 * 60 * 1000);

    const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";
    console.log('[Calendar] Using calendarId: %s for order %s', calendarId, orderId);
    
    const currentStatus = (orderData.status || "pending").toLowerCase();
    
    // Per-status event key ensures every status transition auto-syncs to Google Calendar with its own separate event
    const statusEventKey = `${calendarId}_${currentStatus}`;
    const statusKey = currentStatus;
    const statusLabel = currentStatus.toUpperCase();

    const existingEventId =
      orderData.calendarEventIds?.[statusEventKey] ||
      orderData.calendarEventIds?.[statusKey];

    const mealList = Array.isArray(orderData.meals) ? orderData.meals.join(", ") : (orderData.meals || "");
    const customerName = orderData.name || orderData.customerName || "";
    const paxQty = orderData.quantity || orderData.pax || "";
    const contactNo = orderData.contact || orderData.phone || "";

    const summaryParts: string[] = [];
    if (paxQty) summaryParts.push(`${paxQty} Pax`);
    if (mealList) summaryParts.push(mealList);
    if (customerName) summaryParts.push(customerName);
    const summary = summaryParts.length > 0 ? summaryParts.join(" | ") : "Tempahan Katering";

    const descLines: string[] = [];
    descLines.push(`Customer: ${customerName || "N/A"}`);
    if (contactNo) {
      descLines.push(`Contact: ${contactNo}`);
    }
    descLines.push(`Menu: ${orderData.menu || "N/A"}`);
    descLines.push(`Notes: ${orderData.notes || "N/A"}`);
    const description = descLines.join("\n");

    const requestBody = {
      summary, description, location: orderPlace(orderData, true),
      start: { dateTime: startDateTime.toISOString(), timeZone: 'Asia/Kuala_Lumpur' },
      end: { dateTime: endDateTime.toISOString(), timeZone: 'Asia/Kuala_Lumpur' },
    };
    const code = (error: unknown) => {
      const e = error as { code?: unknown; status?: unknown; response?: { status?: unknown } };
      return Number(e?.response?.status ?? e?.status ?? e?.code);
    };
    let eventId: string | undefined;
    if (existingEventId) {
      try {
        await calendar.events.update({ calendarId, eventId: existingEventId, requestBody });
        eventId = existingEventId;
      } catch (error) {
        if (code(error) !== 404 && code(error) !== 410) throw error;
      }
    }
    if (!eventId) {
      const id = calendarEventIdentity(calendarId, orderId, currentStatus);
      try {
        const response = await calendar.events.insert({ calendarId, requestBody: { ...requestBody, id } });
        eventId = response.data.id || undefined;
      } catch (error) {
        if (code(error) !== 409) throw error;
        // The same logical event may have been inserted before a crash or by another worker.
        await calendar.events.update({ calendarId, eventId: id, requestBody });
        eventId = id;
      }
    }

    if (eventId) {
      console.log('Google Calendar event synchronized for status %s', statusLabel);

      const updatedCalendarEventIds = {
        ...(orderData.calendarEventIds || {}),
        [statusEventKey]: eventId,
        [statusKey]: eventId,
        [calendarId]: eventId,
      };

      try {
        const adminDb = getFirestore();
        const ref = adminDb.collection('orders').doc(orderId);
        await adminDb.runTransaction(async tx => {
          const fresh = (await tx.get(ref)).data() as OrderData | undefined;
          if (!fresh) return;
          const latestStatus = (fresh.status || 'pending').toLowerCase();
          tx.update(ref, {
            calendarEventIds: {
              ...(fresh.calendarEventIds || {}),
              [statusEventKey]: eventId,
              [statusKey]: eventId,
              ...(latestStatus === currentStatus && Number(fresh.calendarSyncVersion || 0) === Number(orderData.calendarSyncVersion || 0) ? { [calendarId]: eventId } : {}),
            },
            ...(latestStatus === currentStatus && Number(fresh.calendarSyncVersion || 0) === Number(orderData.calendarSyncVersion || 0) ? {
              calendarSyncStatus: 'synced', calendarSyncError: null, calendarSyncedAt: new Date().toISOString(),
            } : {}),
          });
        });
        console.log('Firestore updated with calendarEventIds for order %s', orderId);
      } catch (dbErr) {
        console.warn('Failed to update calendarEventIds in Firestore for order %s:', orderId, dbErr);
        return { success: false, error: 'Calendar mapping could not be persisted' };
      }

      try {
        const localOrders = getLocalOrders();
        const localIndex = localOrders.findIndex(o => o.id === orderId);
        if (localIndex !== -1) {
          localOrders[localIndex] = {
            ...localOrders[localIndex],
            calendarEventIds: updatedCalendarEventIds
          };
          saveLocalOrders(localOrders);
          console.log('Local JSON updated with calendarEventIds for order %s', orderId);
        }
      } catch (localErr) {
        console.error("Failed to update local orders with calendarEventIds:", localErr);
      }

      return { success: true, eventId };
    }

    return { success: false, error: "No event ID returned from Calendar API" };
  } catch (err: any) {
    const errorMsg = err?.message || String(err);
    console.error('[Calendar Error] Sync failed for order %s:', orderId, errorMsg);
    if (err?.response && err?.response.data) {
      console.error('Calendar API returned an error response.');
    }
    try {
      const adminDb = getFirestore();
      const ref = adminDb.collection('orders').doc(orderId);
      await adminDb.runTransaction(async tx => {
        const fresh = (await tx.get(ref)).data();
        if (fresh && (!passedOrderData || Number(fresh.calendarSyncVersion || 0) === Number(passedOrderData.calendarSyncVersion || 0))) {
          tx.update(ref, { calendarSyncStatus: 'failed', calendarSyncError: 'Calendar synchronization failed' });
        }
      });
    } catch {
      // ignore
    }
    return { success: false, error: errorMsg };
  }
}
