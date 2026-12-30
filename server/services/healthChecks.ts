/**
 * One pass or fail for each thing the business depends on, with what to do about a fail.
 * The apps only show these: the same words and rules for both, changed here alone.
 * Nothing here creates an order, a number or a message to anyone.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getAdminApp, getFirestore, hasAdminCredentials } from '../firebaseAdmin.js';
import { getGoogleCalendarClient } from '../calendarService.js';
import { createBrevoTransporter } from '../emailService.js';
import { generateServerInvoicePdf } from './serverPdfService.js';
import { ownerAlertRecipients } from './ownerExceptionAlerts.js';
import { listClientErrors } from './clientErrors.js';
import { isFirestoreQuotaError } from './firestoreQuota.js';

export type HealthId = 'database' | 'email' | 'calendar' | 'notifications' | 'alerts' | 'pdf' | 'menu' | 'queues' | 'errors';
export interface Words { en: string; bm: string }
export interface HealthResult {
  id: HealthId;
  ok: boolean;
  name: Words;
  /** What to do next; only on a fail. */
  help?: Words;
}

const NAMES: Record<HealthId, Words> = {
  database: { en: 'Orders and accounts', bm: 'Tempahan dan akaun' },
  email: { en: 'Email', bm: 'E-mel' },
  calendar: { en: 'Google Calendar', bm: 'Google Calendar' },
  notifications: { en: 'Sending notifications', bm: 'Hantar notifikasi' },
  alerts: { en: 'Alerts to your phone', bm: 'Amaran ke telefon awak' },
  pdf: { en: 'Invoice PDF', bm: 'PDF invois' },
  menu: { en: 'Menu', bm: 'Menu' },
  queues: { en: 'Waiting work', bm: 'Kerja tertunggak' },
  errors: { en: 'App errors (24 hours)', bm: 'Ralat app (24 jam)' },
};

type Outcome = { ok: true } | { ok: false; help: Words };
const pass: Outcome = { ok: true };
const fail = (en: string, bm: string): Outcome => ({ ok: false, help: { en, bm } });

const STUCK_AFTER_MS = 30 * 60_000;
const FAILURE_FRESH_MS = 7 * 86_400_000;

function millis(value: unknown): number {
  if (typeof value === 'string') return Date.parse(value);
  if (typeof value === 'number') return value;
  const stamp = value as { toMillis?: () => number } | null | undefined;
  return typeof stamp?.toMillis === 'function' ? stamp.toMillis() : NaN;
}

/** Jobs that stopped for good in the last week, and jobs that nobody is moving. */
export async function queueTrouble(now = Date.now()): Promise<{ failed: number; stuck: number }> {
  const db = getFirestore();
  const read = async (collection: string, status: string) =>
    (await db.collection(collection).where('status', '==', status).limit(100).get()).docs.map(doc => doc.data());
  const groups = await Promise.all([
    read('invoice_outbox', 'uncertain'),
    read('invoice_outbox', 'failed'),
    read('booking_outbox', 'failed'),
    read('invoice_outbox', 'pending'),
    read('invoice_outbox', 'processing'),
    read('booking_outbox', 'pending'),
    read('booking_outbox', 'processing'),
  ]);
  const [uncertain, invoiceFailed, bookingFailed, ...waiting] = groups;
  const touched = (row: FirebaseFirestore.DocumentData) => millis(row.updatedAt ?? row.createdAt);
  // A row without a readable time counts: better one look too many.
  const fresh = (row: FirebaseFirestore.DocumentData) => !(now - touched(row) > FAILURE_FRESH_MS);
  const failed = [...uncertain, ...invoiceFailed.filter(row => row.isPermanent === true), ...bookingFailed].filter(fresh).length;
  const stuck = waiting.flat().filter(row => now - millis(row.createdAt) > STUCK_AFTER_MS).length;
  return { failed, stuck };
}

/** A made-up order that exists only in memory; it takes no number and is never sent from here. */
export function sampleInvoicePdf(): Promise<Buffer> {
  return generateServerInvoicePdf({
    id: 'health-sample',
    to: 'CONTOH SAHAJA, BUKAN INVOIS',
    name: 'Ujian sistem',
    invoiceNo: 'CONTOH',
    date: '2026-01-01',
    preparationType: 'buffet',
    quantity: 10,
    menu: 'Contoh',
    status: 'approved',
    prices: { lunch: 10 },
    meals: ['lunch'],
    dishes: ['Nasi Putih'],
    pricing: { total: 100 },
  }, true, 'invoice');
}

const CHECKS: Record<HealthId, () => Promise<Outcome>> = {
  async database() {
    try {
      await getFirestore().collection('meta').doc('health').set({ lastCheck: FieldValue.serverTimestamp() });
      return pass;
    } catch (error) {
      return isFirestoreQuotaError(error)
        ? fail('The daily Firebase limit is used up. It comes back by itself in the afternoon.',
          'Had harian Firebase dah habis. Ia pulih sendiri waktu petang.')
        : fail('Firebase does not answer. Open Firebase console and look at Firestore.',
          'Firebase tak menjawab. Buka Firebase console, tengok Firestore.');
    }
  },

  async email() {
    const broken = fail('The mail server refuses the sign-in. Check SMTP_USER and SMTP_PASS in Render.',
      'Server e-mel tolak log masuk. Semak SMTP_USER dan SMTP_PASS di Render.');
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return broken;
    try {
      await createBrevoTransporter().verify();
      return pass;
    } catch {
      return broken;
    }
  },

  async calendar() {
    const calendar = getGoogleCalendarClient();
    if (!calendar) return fail('The calendar account is not set in Render.', 'Akaun kalendar belum diset di Render.');
    const calendarId = process.env.GOOGLE_CALENDAR_ID;
    // Without it the events go to the service account's own calendar, which nobody sees.
    if (!calendarId) return fail('Set GOOGLE_CALENDAR_ID in Render, or events go to a calendar nobody sees.',
      'Set GOOGLE_CALENDAR_ID di Render, kalau tidak event masuk kalendar yang tiada siapa nampak.');
    const share = fail('Share the calendar with the service account: "Make changes to events".',
      'Kongsi kalendar dengan akaun servis: "Make changes to events".');
    try {
      const { data } = await calendar.events.list({ calendarId, maxResults: 1 }, { timeout: 8000 });
      return data.accessRole === 'reader' || data.accessRole === 'freeBusyReader' ? share : pass;
    } catch {
      return share;
    }
  },

  async notifications() {
    const broken = fail('The server may not send notifications. Check the Firebase account key in Render.',
      'Server tak boleh hantar notifikasi. Semak kunci akaun Firebase di Render.');
    if (!hasAdminCredentials()) return broken;
    try {
      // A dry run: Firebase checks the right to send and delivers nothing.
      await getMessaging(getAdminApp()).send({ topic: 'new_orders', data: { type: 'health_check' } }, true);
      return pass;
    } catch {
      return broken;
    }
  },

  async alerts() {
    const db = getFirestore();
    for (const uid of await ownerAlertRecipients()) {
      if ((await db.collection('users').doc(uid).get()).data()?.fcmToken) return pass;
    }
    return fail('No admin phone is registered. Turn notifications on in Settings on your phone.',
      'Tiada telefon admin berdaftar. Hidupkan notifikasi dalam Tetapan di telefon awak.');
  },

  async pdf() {
    const broken = fail('The invoice PDF cannot be made. Hold invoices and ask Claude to look.',
      'PDF invois tak boleh dibuat. Tahan invois dulu dan minta Claude semak.');
    try {
      const bytes = await sampleInvoicePdf();
      return bytes.subarray(0, 5).toString() === '%PDF-' ? pass : broken;
    } catch (error) {
      console.error('[Health] Sample invoice failed:', error);
      return broken;
    }
  },

  async menu() {
    const snapshot = await getFirestore().collection('menu').get();
    // With an empty collection customers are shown the built-in list, with no sign that anything is wrong.
    if (snapshot.empty) return fail('The menu is empty, so customers see the old built-in list. Save a dish in Menu.',
      'Menu kosong, jadi pelanggan nampak senarai lama. Simpan satu hidangan dalam Menu.');
    return snapshot.docs.some(doc => doc.data().available !== false)
      ? pass
      : fail('Every dish is switched off. Switch some on in Menu.', 'Semua hidangan ditutup. Hidupkan dalam Menu.');
  },

  async queues() {
    const { failed, stuck } = await queueTrouble();
    if (!failed && !stuck) return pass;
    return fail(`${failed} failed, ${stuck} stuck. Open Waiting work below.`,
      `${failed} gagal, ${stuck} tersangkut. Buka Kerja tertunggak di bawah.`);
  },

  async errors() {
    const recent = (await listClientErrors()).filter(item => Date.now() - Date.parse(item.lastSeen) < 86_400_000);
    if (!recent.length) return pass;
    return fail(`${recent.length} kind(s) of error. Open App errors below.`, `${recent.length} jenis ralat. Buka Ralat app di bawah.`);
  },
};

export const HEALTH_IDS = Object.keys(CHECKS) as HealthId[];

export async function runHealthCheck(id: HealthId, timeoutMs = 12_000): Promise<HealthResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let outcome: Outcome;
  try {
    outcome = await Promise.race([
      CHECKS[id](),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Health check timeout')), timeoutMs); }),
    ]);
  } catch (error) {
    console.error('[Health] %s failed:', id, error);
    outcome = fail('No answer from this check. Try again in a minute.', 'Tiada jawapan. Cuba lagi sekejap.');
  } finally {
    if (timer) clearTimeout(timer);
  }
  return { id, name: NAMES[id], ...outcome };
}

export const runHealthChecks = (ids: HealthId[] = HEALTH_IDS): Promise<HealthResult[]> =>
  Promise.all(ids.map(id => runHealthCheck(id)));
