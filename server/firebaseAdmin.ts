import type express from 'express';
import { createHash, scryptSync } from 'node:crypto';
import { initializeApp, cert, getApps, type App } from 'firebase-admin/app';
import {
  getFirestore as getFirestoreModular,
  Timestamp,
  FieldValue,
} from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import { Firestore as CloudFirestore } from '@google-cloud/firestore';
import { google } from 'googleapis';
import { firebaseConfig, STRICT_FIREBASE_ADMIN, usesLocalFirebaseEmulators } from './config.js';
import { getOrderCalendarDate, adminOrderSortKey } from '../src/lib/orderTimestamp.js';
import { formatOfficialInvoiceNo, malaysiaYear, OFFICIAL_SERIAL_MAX } from '../src/lib/invoiceNumber.js';

let adminApp: App | undefined;
let productionFirestore: FirebaseFirestore.Firestore | undefined;
let memoryFirestoreInstance: any = null;

class MemoryFirestore {
  private collections = new Map<string, Map<string, any>>();
  private transactionTail: Promise<void> = Promise.resolve();

  private resolveServerTimestamps(value: any): any {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    const serverTimestampSentinel = FieldValue.serverTimestamp();
    if (typeof value.isEqual === 'function' && value.isEqual(serverTimestampSentinel)) {
      return Timestamp.now();
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.resolveServerTimestamps(item));
    }
    if (value instanceof Date || value instanceof Timestamp) {
      return value;
    }
    if (Object.getPrototypeOf(value) === Object.prototype) {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = this.resolveServerTimestamps(v);
      }
      return out;
    }
    return value;
  }

  /** update(): server timestamps resolved, FieldValue.delete() removes the field (as Firestore does). */
  private mergeUpdate(existing: Record<string, any>, data: Record<string, any>): Record<string, any> {
    const deleteSentinel = FieldValue.delete();
    const out: Record<string, any> = { ...existing };
    for (const [key, value] of Object.entries(this.resolveServerTimestamps(data) || {})) {
      if (value && typeof (value as { isEqual?: unknown }).isEqual === 'function' && (value as FieldValue).isEqual(deleteSentinel)) delete out[key];
      else out[key] = value;
    }
    return out;
  }

  private getCol(name: string): Map<string, any> {
    if (!this.collections.has(name)) {
      this.collections.set(name, new Map());
    }
    return this.collections.get(name)!;
  }

  collection(name: string) {
    const col = this.getCol(name);
    const resolveData = (d: any) => this.resolveServerTimestamps(d);
    const mergeData = (existing: any, d: any) => this.mergeUpdate(existing, d);
    const createDocRef = (id?: string) => {
      const docId = id || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      return {
        id: docId,
        _colName: name,
        get: async () => {
          const data = col.get(docId);
          return {
            exists: data !== undefined,
            id: docId,
            ref: createDocRef(docId),
            data: () => (data ? { ...data } : undefined),
          };
        },
        set: async (data: any, options?: { merge?: boolean }) => {
          const resolved = resolveData(data);
          if (options?.merge && col.has(docId)) {
            col.set(docId, { ...col.get(docId), ...resolved });
          } else {
            col.set(docId, { ...resolved });
          }
        },
        // Like Firestore's create(): fails when the document exists (code 6).
        create: async (data: any) => {
          if (col.has(docId))
            throw Object.assign(new Error(`ALREADY_EXISTS: Document ${name}/${docId} already exists`), { code: 6 });
          col.set(docId, { ...resolveData(data) });
        },
        update: async (data: any) => {
          if (!col.has(docId))
            throw new Error(`NOT_FOUND: Document ${name}/${docId} does not exist`);
          const existing = col.get(docId);
          col.set(docId, mergeData(existing, data));
        },
        delete: async () => {
          col.delete(docId);
        },
      };
    };

    // Immutable query descriptors mimic Firestore chaining. Previously these were
    // no-ops, so tests could pass with records a real Firestore query excludes.
    type Filter = { field: string; operator: string; expected: any };
    const makeQuery = (
      filters: Filter[] = [],
      ordering: Array<{ field: string; direction: string }> = [],
      maxResults?: number,
      cursor?: any
    ): any => {
      const readField = (record: any, field: string) =>
        field.split('.').reduce((value, key) => value?.[key], record);
      const compare = (a: any, b: any): number => {
        if (a === b) return 0;
        if (a === undefined || a === null) return -1;
        if (b === undefined || b === null) return 1;
        if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : 1;
        return String(a).localeCompare(String(b));
      };
      return {
        doc: (id?: string) => createDocRef(id),
        add: async (data: any) => {
          const ref = createDocRef();
          col.set(ref.id, { ...resolveData(data) });
          return ref;
        },
        where: (field: string, operator: string, expected: any) => {
          if (!['==', '<', '<=', '>', '>=', 'in'].includes(operator)) {
            throw new Error(`Unsupported MemoryFirestore where operator: ${operator}`);
          }
          return makeQuery(
            [...filters, { field, operator, expected }],
            ordering,
            maxResults,
            cursor
          );
        },
        orderBy: (field: string, direction = 'asc') =>
          makeQuery(filters, [...ordering, { field, direction }], maxResults, cursor),
        limit: (count: number) => {
          if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid query limit');
          return makeQuery(filters, ordering, count, cursor);
        },
        startAfter: (value: any) => makeQuery(filters, ordering, maxResults, value),
        get: async () => {
          let rows = Array.from(col.entries()).map(([id, data]) => ({
            id,
            data,
            ref: createDocRef(id),
          }));
          for (const { field, operator, expected } of filters) {
            rows = rows.filter(({ data }) => {
              const actual = readField(data, field);
              if (actual === undefined) return false;
              if (operator === '==') return actual === expected;
              if (operator === 'in') return Array.isArray(expected) && expected.includes(actual);
              const diff = compare(actual, expected);
              if (operator === '<') return diff < 0;
              if (operator === '<=') return diff <= 0;
              if (operator === '>') return diff > 0;
              return diff >= 0;
            });
          }
          if (ordering.length) {
            rows = rows.filter(({ data }) =>
              ordering.every(({ field }) => readField(data, field) !== undefined)
            );
            rows.sort((a, b) => {
              for (const { field, direction } of ordering) {
                const diff = compare(readField(a.data, field), readField(b.data, field));
                if (diff) return direction === 'desc' ? -diff : diff;
              }
              return a.id.localeCompare(b.id);
            });
          } else {
            // Firestore's implicit order for equality/in queries is document ID.
            rows.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
          }
          if (cursor !== undefined && !ordering.length) {
            const cursorId = typeof cursor === 'string' ? cursor : cursor?.id;
            if (typeof cursorId !== 'string') throw new Error('Invalid document cursor');
            rows = rows.filter(row => row.id > cursorId);
          }
          if (cursor !== undefined && ordering.length) {
            const values =
              cursor && typeof cursor.data === 'function'
                ? ordering.map(({ field }) => readField(cursor.data(), field))
                : [cursor];
            rows = rows.filter(({ data, id }) => {
              for (let i = 0; i < ordering.length; i++) {
                const { field, direction } = ordering[i];
                const diff = compare(readField(data, field), values[i]);
                if (diff) return (direction === 'desc' ? -diff : diff) > 0;
              }
              // Snapshot cursors include Firestore's implicit document-ID tie breaker.
              return typeof cursor?.id === 'string' && id.localeCompare(cursor.id) > 0;
            });
          }
          if (maxResults !== undefined) rows = rows.slice(0, maxResults);
          const docs = rows.map(({ id, data, ref }) => ({
            id,
            ref,
            data: () => ({ ...data }),
            exists: true,
          }));
          return { docs, empty: docs.length === 0, size: docs.length };
        },
      };
    };
    const colRef = makeQuery();
    return colRef;
  }

  batch() {
    const operations: Array<() => void> = [];
    return {
      set: (ref: any, data: any, options?: { merge?: boolean }) => {
        operations.push(() => {
          const col = this.getCol(ref._colName || 'orders');
          const resolved = this.resolveServerTimestamps(data);
          if (options?.merge && col.has(ref.id)) {
            col.set(ref.id, { ...col.get(ref.id), ...resolved });
          } else {
            col.set(ref.id, { ...resolved });
          }
        });
      },
      update: (ref: any, data: any) => {
        operations.push(() => {
          const col = this.getCol(ref._colName || 'orders');
          if (!col.has(ref.id))
            throw new Error(
              `NOT_FOUND: Document ${ref._colName || 'orders'}/${ref.id} does not exist`
            );
          const existing = col.get(ref.id);
          col.set(ref.id, this.mergeUpdate(existing, data));
        });
      },
      delete: (ref: any) => {
        operations.push(() => {
          const col = this.getCol(ref._colName || 'orders');
          col.delete(ref.id);
        });
      },
      commit: async () => {
        for (const op of operations) op();
      },
    };
  }

  async runTransaction<T>(updateFunction: (tx: any) => Promise<T>): Promise<T> {
    const previous = this.transactionTail;
    let release!: () => void;
    this.transactionTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      const writes: Array<() => Promise<unknown>> = [];
      // Like Firestore, refuse a read after the transaction has queued a write.
      const tx = {
        get: async (ref: any) => {
          if (writes.length) throw new Error('Firestore transactions require all reads to be executed before all writes.');
          return ref.get();
        },
        set: (ref: any, data: any, options?: any) => {
          writes.push(() => ref.set(data, options));
        },
        update: (ref: any, data: any) => {
          writes.push(() => ref.update(data));
        },
        delete: (ref: any) => {
          writes.push(() => ref.delete());
        },
      };
      const result = await updateFunction(tx);
      for (const write of writes) await write();
      return result;
    } finally {
      release();
    }
  }

  async getAll(...refs: any[]) {
    return Promise.all(refs.map((ref) => (typeof ref.get === 'function' ? ref.get() : ref)));
  }
}

/** Read server-controlled service account secrets; never expose these in logs. */
function serviceAccountFromEnv(): { email: string; privateKey: string } | null {
  if (firebaseConfig.projectId === 'demo-wawasan') return null;
  const unwrap = (value: string | undefined): string => {
    const trimmed = value?.trim() || '';
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
      return trimmed.slice(1, -1).trim();
    }
    return trimmed;
  };
  const email = unwrap(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
  const privateKey = unwrap(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY).replace(/\\n/g, '\n');
  return email && privateKey ? { email, privateKey } : null;
}

export function hasAdminCredentials(): boolean {
  if (firebaseConfig.projectId === 'demo-wawasan') return usesLocalFirebaseEmulators;
  return Boolean(serviceAccountFromEnv() || process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim());
}

export function getAdminApp(): App {
  if (!adminApp) {
    const apps = getApps();
    if (apps.length === 0) {
      const serviceAccount = serviceAccountFromEnv();
      if (usesLocalFirebaseEmulators) {
        adminApp = initializeApp({ projectId: firebaseConfig.projectId });
      } else if (serviceAccount) {
        adminApp = initializeApp({
          credential: cert({
            projectId: firebaseConfig.projectId,
            clientEmail: serviceAccount.email,
            privateKey: serviceAccount.privateKey,
          }),
          projectId: firebaseConfig.projectId,
        });
      } else if (hasAdminCredentials()) {
        adminApp = initializeApp({ projectId: firebaseConfig.projectId });
      } else {
        const msg =
          'Missing GOOGLE_SERVICE_ACCOUNT_EMAIL or GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY. ' +
          'On Render this usually means Firebase Admin cannot authenticate to Firestore, so orders/invoice counters/widgets will fail.';
        if (STRICT_FIREBASE_ADMIN) {
          throw new Error(msg);
        }
        console.warn(
          msg + ' Continuing with Application Default Credentials (not recommended on Render).'
        );
        adminApp = initializeApp({ projectId: firebaseConfig.projectId });
      }
    } else {
      adminApp = apps[0]!;
    }
  }
  return adminApp;
}

const ADMIN_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getAllowedAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || '')
    .split(',')
    .map(email => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isFirebaseAdminIdentity(identity: { admin?: boolean; email?: string; email_verified?: boolean }): boolean {
  if (!identity || typeof identity !== 'object') return false;
  const email = typeof identity.email === 'string' ? identity.email.trim().toLowerCase() : '';
  if (!email || !ADMIN_EMAIL_RE.test(email)) return false;
  if (identity.email_verified !== true) return false;
  return getAllowedAdminEmails().includes(email);
}

// ─── Admin role: ADMIN_EMAILS is the only source ─────────────────────────────
// The server decides who is an admin from ADMIN_EMAILS and a verified e-mail
// (isFirebaseAdminIdentity). The Firebase custom claim `admin: true` is only a copy of
// that decision, so Firestore rules can read it without a lookup. The API keeps
// checking ADMIN_EMAILS itself; the claim never grants API access on its own.
// https://firebase.google.com/docs/auth/admin/custom-claims

/** Old shared-password logins signed in as `admin_<12 hex>`. No code issues these any more. */
export const LEGACY_SHARED_ADMIN_UID_RE = /^admin_[0-9a-f]{12}$/;

function isAllowListedAccount(user: { email?: string; emailVerified?: boolean }): boolean {
  return isFirebaseAdminIdentity({ email: user.email, email_verified: user.emailVerified === true });
}

async function writeAccountRevocation(uid: string, reason: string): Promise<void> {
  // Firestore rules compare a token's auth_time with revokedBefore, so every session
  // of this account that started before now loses admin access at once.
  await getFirestore().collection('admin_revocations').doc(`admin_${uid}`).set({
    uid,
    revokedBefore: Math.floor(Date.now() / 1000) * 1000,
    revokedAt: new Date(),
    reason,
  });
}

/**
 * Copies the admin role onto an allow-listed account with a verified e-mail.
 * Keeps any other claims. Returns true when the claim was added, so the app can
 * fetch a fresh ID token that carries it.
 */
export async function grantAdminClaim(uid: string): Promise<boolean> {
  const auth = getAuth(getAdminApp());
  const user = await auth.getUser(uid);
  if (!isAllowListedAccount(user)) return false;
  const claims = user.customClaims || {};
  if (claims.admin === true) return false;
  await auth.setCustomUserClaims(uid, { ...claims, admin: true });
  return true;
}

/**
 * Removes the admin role from an account ADMIN_EMAILS no longer allows, and ends every
 * session of it (API, widget and Firestore) at once. Decides from the account record,
 * never from a token. Returns false, changing nothing, when the account is still an admin.
 */
export async function revokeAdminClaim(uid: string): Promise<boolean> {
  const auth = getAuth(getAdminApp());
  let user: Awaited<ReturnType<typeof auth.getUser>> | null = null;
  try {
    user = await auth.getUser(uid);
  } catch {
    user = null; // Deleted account: its tokens are already dead; still record the revocation.
  }
  if (user && isAllowListedAccount(user)) return false;
  if (user) {
    const rest = { ...(user.customClaims || {}) };
    delete rest.admin;
    await auth.setCustomUserClaims(uid, Object.keys(rest).length ? rest : null);
    await auth.revokeRefreshTokens(uid);
  }
  await writeAccountRevocation(uid, 'admin_role_removed');
  return true;
}

/**
 * Brings every Firebase account in line with ADMIN_EMAILS. Runs when the server starts,
 * which on Render is also every time ADMIN_EMAILS is changed (a change redeploys).
 * Also ends the sessions left over from the removed shared-password login.
 */
export async function reconcileAdminClaims(): Promise<{ granted: number; revoked: number; legacyEnded: number }> {
  const result = { granted: 0, revoked: 0, legacyEnded: 0 };
  if (!hasAdminCredentials()) return result;
  // An empty or missing ADMIN_EMAILS is a configuration mistake, not an instruction to
  // demote everyone: reconciling against it would sign every admin and widget out.
  if (getAllowedAdminEmails().length === 0) {
    console.error('[Admin Roles] ADMIN_EMAILS is empty; skipped reconciliation so no admin is signed out. Set ADMIN_EMAILS on the server.');
    return result;
  }
  const auth = getAuth(getAdminApp());
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const user of page.users) {
      if (LEGACY_SHARED_ADMIN_UID_RE.test(user.uid)) {
        // Firebase accounts created by the old shared-password login's custom tokens.
        await auth.revokeRefreshTokens(user.uid);
        await writeAccountRevocation(user.uid, 'shared_password_login_removed');
        result.legacyEnded++;
        continue;
      }
      const hasClaim = user.customClaims?.admin === true;
      if (isAllowListedAccount(user)) {
        if (!hasClaim && (await grantAdminClaim(user.uid))) result.granted++;
      } else if (hasClaim && (await revokeAdminClaim(user.uid))) {
        result.revoked++;
      }
    }
    pageToken = page.pageToken;
  } while (pageToken);
  // Server JWTs from the old shared-password login (valid up to 24 hours) end now too.
  // Same derivation the old /api/admin/login used (first entry, trimmed, not lower-cased).
  const firstEmail = (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || '').split(',')[0].trim();
  const sharedUid = 'admin_' + createHash('sha256').update(firstEmail || 'admin@wawasan.local').digest('hex').slice(0, 12);
  await writeAccountRevocation(sharedUid, 'shared_password_login_removed');
  return result;
}

/**
 * Accounts that receive operational alerts when OPERATIONS_OWNER_UID is not set:
 * the existing Firebase accounts of ADMIN_EMAILS with a verified e-mail.
 */
export async function resolveAdminAlertUids(): Promise<string[]> {
  if (!hasAdminCredentials()) return [];
  const auth = getAuth(getAdminApp());
  const uids: string[] = [];
  for (const email of getAllowedAdminEmails()) {
    try {
      const user = await auth.getUserByEmail(email);
      if (user.emailVerified && !user.disabled) uids.push(user.uid);
    } catch {
      // No account for this address yet: nothing to notify.
    }
  }
  return uids;
}

export function firebaseTokenRevocationId(token: string): string {
  return `firebase_${scryptSync(token, 'firebase-token-revocation-id:v1', 32).toString('hex')}`;
}

/** Firebase refreshes preserve auth_time; a fresh sign-in starts a new session. */
export function firebaseSessionRevocationId(identity: { uid: string; auth_time?: number }): string | null {
  return Number.isSafeInteger(identity.auth_time) && identity.auth_time! > 0 && !identity.uid.includes('/')
    ? `firebase_session_${identity.uid}_${identity.auth_time}` : null;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  { checkSessionRevocation = true, allowPendingDeletion = false }: { checkSessionRevocation?: boolean; allowPendingDeletion?: boolean } = {},
): Promise<{ uid: string; email?: string; email_verified?: boolean; admin?: boolean; auth_time?: number; iat?: number } | null> {
  if (!idToken || typeof idToken !== 'string') return null;

  if (!hasAdminCredentials()) {
    return null;
  }

  try {
    const decoded = await getAuth(getAdminApp()).verifyIdToken(idToken, true);
    if (decoded.admin === true && !isFirebaseAdminIdentity(decoded)) {
      // The token still carries the admin role, but ADMIN_EMAILS no longer grants it.
      // revokeAdminClaim re-checks the account itself, so a token that merely lacks
      // fields never demotes a real admin; a removed admin is signed out everywhere.
      if (await revokeAdminClaim(decoded.uid).catch((err) => {
        console.error('[Auth] Could not remove a stale admin role:', err instanceof Error ? err.message : err);
        return true;
      })) return null;
    }
    if (checkSessionRevocation && isFirebaseAdminIdentity(decoded) &&
        (await getFirestore().collection('admin_revocations').doc(firebaseSessionRevocationId(decoded) || firebaseTokenRevocationId(idToken)).get()).exists) {
      return null;
    }
    if (!allowPendingDeletion && !isFirebaseAdminIdentity(decoded) &&
        (await getFirestore().collection('account_deletions').doc(decoded.uid).get()).exists) {
      return null;
    }
    return {
      uid: decoded.uid,
      email: decoded.email,
      email_verified: decoded.email_verified === true,
      admin: decoded.admin === true,
      auth_time: decoded.auth_time,
      // When this ID token was minted. The app refreshes it about hourly while it runs,
      // so it tells the server when the admin last had the app open on this phone.
      iat: decoded.iat,
    };
  } catch (err) {
    console.warn(
      '[Auth] Failed to verify Firebase ID token:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

export async function verifyCustomerIdToken(req: express.Request): Promise<string | null> {
  const authHeader = req.headers.authorization;
  const idToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
  if (!idToken) return null;

  const verified = await verifyFirebaseIdToken(idToken);
  return verified?.uid || null;
}

export function getFirestore(): FirebaseFirestore.Firestore {
  if (
    process.env.CI ||
    process.env.NODE_ENV === 'test' ||
    process.env.VITEST === 'true' ||
    process.env.USE_MEMORY_FIRESTORE === 'true'
  ) {
    if (process.env.NODE_ENV === 'production') {
      // NEVER use memory Firestore in production
      throw new Error('Memory Firestore disabled in production');
    }
    if (!memoryFirestoreInstance) {
      memoryFirestoreInstance = new MemoryFirestore();
    }
    return memoryFirestoreInstance as unknown as FirebaseFirestore.Firestore;
  }

  // The Firebase Admin SDK still passes `credentials` to the Firestore constructor
  // when initialized with cert(). Modern Google Auth deprecates that option.
  // Use the same service account via an explicit auth object for Firestore only;
  // Firebase Admin continues to handle Auth and Messaging as before.
  if (productionFirestore) return productionFirestore;
  const app = getAdminApp();
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const serviceAccount = serviceAccountFromEnv();

  if (serviceAccount) {
    const scopes = ['https://www.googleapis.com/auth/datastore'];
    const jwt = new google.auth.JWT({
      email: serviceAccount.email,
      key: serviceAccount.privateKey,
      scopes,
    });
    const auth = new google.auth.GoogleAuth({
      projectId: firebaseConfig.projectId,
      authClient: jwt,
      scopes,
    });
    // Firestore forwards `auth` to the Google GAX client without the deprecated
    // `credentials` object. Do not serialize the auth object: it holds a key.
    productionFirestore = new CloudFirestore({
      projectId: firebaseConfig.projectId,
      databaseId: dbId,
      auth,
    });
    return productionFirestore;
  }

  // ADC-backed Firebase Admin keeps its previous behavior when no inline
  // service account key is configured (e.g. GOOGLE_APPLICATION_CREDENTIALS).
  productionFirestore = dbId === '(default)'
    ? getFirestoreModular(app)
    : getFirestoreModular(app, dbId);
  return productionFirestore;
}

export interface OrderData {
  id?: string;
  invoiceNo?: string;
  quoteNo?: string;
  /** When the customer last pressed "Ingatkan restoran". */
  lastPokedAt?: unknown;
  officialInvoiceNo?: string;
  invoiceLayoutVersion?: 4;
  invoiceDocumentId?: string;
  /** 'consolidated': priced, waiting for a consolidated invoice page (no own RW). */
  billingMode?: 'individual' | 'consolidated';
  invoiceDocumentFingerprint?: string;
  companyCode?: string;
  collectorSubmittedAt?: string;
  name?: string;
  email?: string;
  /** The signed-in customer's verified email when the order was placed. */
  accountEmail?: string;
  status?: string;
  date?: string;
  eventDate?: string;
  calendarDateKey?: string;
  time?: string;
  dateTime?: string;
  quantity?: number;
  pax?: number;
  guests?: number;
  invoiceDeliveryStatus?: string;
  invoiceDeliveryError?: string | null;
  /** Set when an issued invoice's total was corrected after it went to the customer. */
  invoiceRevisedAt?: string;
  /** Set when an order with its own issued invoice is cancelled; the number stays retired. */
  invoiceCancelledAt?: string;
  invoiceCancelledBy?: string | null;
  paymentStatus?: string;
  meals?: string | string[];
  location?: string;
  locationDetails?: string;
  locationCoordinates?: { lat: number; lng: number };
  menu?: string;
  notes?: string;
  userId?: string | null;
  uid?: string;
  items?: unknown[];
  billingAddress?: string;
  invoiceBatchNo?: string;
  to?: string;
  company?: string;
  attn?: string;
  contact?: string;
  phone?: string;
  calendarEventIds?: Record<string, string>;
  calendarSyncVersion?: number;
  customerEmail?: string;
  /** Finance office of the customer's department; invoices only (src/lib/invoiceRecipients.ts). */
  financeEmail?: string;
  customerName?: string;
  lang?: string;
  approvedAt?: string;
  billedAt?: string;
  cancelRequestedAt?: string;
  /** Where the order stood when the customer asked to cancel; a declined request goes back to it. */
  statusBeforeCancel?: string | null;
  cancelledAt?: string;
  /** What the customer still owes for ingredients or food, in ringgit, recorded by the admin who cancelled. */
  cancellationCharge?: number;
  deletedByAdmin?: boolean;
  deletedByAdminAt?: string | Timestamp | FieldValue;
  deletedByUser?: boolean;
  deletedByUserAt?: string | Timestamp | FieldValue;
  deliveryCharge?: number;
  serviceChargeRate?: number;
  serviceChargeAmount?: number;
  delivery?: unknown;
  totalAmount?: number | null;
  eventTimestamp?: Timestamp;
  createdAt?: Timestamp | { seconds?: number; nanoseconds?: number } | FieldValue;
  updatedAt?: Timestamp | { seconds?: number; nanoseconds?: number } | FieldValue | string;
  presetId?: string;
  unitPrice?: number | null;
  preparationType?: string;
  prices?: Record<string, number>;
  department?: string;
  fcmToken?: string;
}

export async function sendNotificationToTopic(
  topic: string,
  title: string,
  body: string,
  data?: Record<string, string>
) {
  if (!hasAdminCredentials()) {
    console.log(
      `[FCM] Service account credentials not configured; skipping topic notification (${topic}).`
    );
    return null;
  }
  try {
    const app = getAdminApp();
    const cleanTopic = (topic || 'new_orders').trim();
    const message = {
      notification: {
        title,
        body,
      },
      android: {
        notification: {
          channelId: cleanTopic === 'new_orders' ? 'new_orders' : 'order_status',
          sound: 'default',
          priority: 'high' as const,
        },
      },
      data: {
        topic: cleanTopic,
        timestamp: new Date().toISOString(),
        ...(data || {}),
      },
      topic: cleanTopic,
    };
    const response = await getMessaging(app).send(message);
    console.log('[FCM] Successfully sent message to topic %s:', cleanTopic, response);
    return response;
  } catch (error) {
    console.error('[FCM] Error sending message to topic %s:', topic, error);
    return null;
  }
}

/**
 * Data-only, high-priority message to a topic: nothing is shown on the phone,
 * but the app's messaging service wakes and refreshes its home-screen widgets.
 */
export async function sendDataToTopic(topic: string, data: Record<string, string>) {
  if (!hasAdminCredentials()) return null;
  try {
    const cleanTopic = (topic || 'new_orders').trim();
    return await getMessaging(getAdminApp()).send({
      data: { topic: cleanTopic, timestamp: new Date().toISOString(), ...data },
      android: { priority: 'high' as const },
      topic: cleanTopic,
    });
  } catch (error) {
    console.error('[FCM] Error sending data message to topic %s:', topic, error);
    return null;
  }
}

export async function runWithRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delayMs = 1000
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      console.warn(
        `[Firestore Retry] Attempt ${attempt} failed. Retrying in ${delayMs}ms... Error:`,
        error
      );
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        delayMs *= 2;
      }
    }
  }
  throw lastError;
}

export function toEventTimestamp(orderData: Partial<OrderData>): Timestamp | null {
  try {
    const raw = orderData.dateTime
      ? new Date(orderData.dateTime)
      : orderData.date
        ? new Date(`${orderData.date}T${orderData.time || '12:00'}:00+08:00`)
        : null;
    if (!raw || isNaN(raw.getTime())) return null;
    return Timestamp.fromDate(raw);
  } catch {
    return null;
  }
}

/** Allocate multiple serials in one transaction. Call after the caller's other reads. */
export async function allocateInvoiceNumbers(
  tx: FirebaseFirestore.Transaction,
  count: number,
  isQuote = false,
  targetDate?: string | Date,
  excluded: string[] = []
): Promise<string[]> {
  if (!Number.isInteger(count) || count < 1 || count > 100)
    throw new Error('Invalid invoice count');
  const db = getFirestore(),
    date = targetDate ? new Date(targetDate) : new Date();
  const year = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
  }).format(isNaN(date.getTime()) ? new Date() : date);
  const counterRef = db.collection('meta').doc(`invoiceCounter_${year}`),
    legacyRef = db.collection('meta').doc('invoiceCounter');
  const [counter, legacy] = await Promise.all([tx.get(counterRef), tx.get(legacyRef)]);
  let next = Number(counter.data()?.count ?? legacy.data()?.count ?? 0);
  if (!Number.isSafeInteger(next) || next < 0) throw new Error('Invalid invoice counter');
  const numbers: string[] = [];
  while (numbers.length < count) {
    next++;
    const number = `RW ${year}-${String(next).padStart(5, '0')}`;
    if (
      !(await tx.get(db.collection('invoice_numbers').doc(number))).exists &&
      !excluded.includes(number)
    )
      numbers.push(number);
  }
  for (const number of numbers)
    tx.set(db.collection('invoice_numbers').doc(number), {
      purpose: isQuote ? 'quote' : 'invoice',
      createdAt: FieldValue.serverTimestamp(),
    });
  tx.set(
    counterRef,
    { year: Number(year), count: next, updatedAt: FieldValue.serverTimestamp() },
    { merge: true }
  );
  tx.set(
    legacyRef,
    { count: next, lastYear: Number(year), updatedAt: FieldValue.serverTimestamp() },
    { merge: true }
  );
  return isQuote ? numbers.map((number) => number.replace(/^RW /, 'QT ')) : numbers;
}
export async function generateSequentialInvoiceNo(
  isQuote = false,
  targetDate?: string | Date
): Promise<string> {
  return getFirestore().runTransaction(
    async (tx) => (await allocateInvoiceNumbers(tx, 1, isQuote, targetDate))[0]
  );
}

/**
 * Reads the next free official numbers inside a transaction and returns them with a
 * commit() that writes the registry and counter. Firestore needs every read before the
 * first write, so a caller with more reads to do (such as the invoice queue) plans first,
 * does its reads, then calls commit(). Nothing is written, and no number is used, unless
 * commit() runs and the transaction succeeds.
 */
export async function planOfficialInvoiceNumbers(
  tx: FirebaseFirestore.Transaction,
  count: number,
  excluded: string[] = [],
  purpose: 'individual_invoice' | 'invoice-batch' = 'individual_invoice'
): Promise<{ numbers: string[]; commit: () => void }> {
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new Error('Invalid invoice count');
  }
  const db = getFirestore();
  const counterRef = db.collection('meta').doc('individualInvoiceCounter');
  const counter = await tx.get(counterRef);
  // RW + YY + NNNN: the serial restarts on 1 January (Malaysia time).
  const year = malaysiaYear();
  let next = counter.data()?.year === year ? Number(counter.data()?.count ?? 0) : 0;
  if (!Number.isSafeInteger(next) || next < 0) {
    throw new Error('Invalid individual invoice counter');
  }
  const numbers: string[] = [];
  while (numbers.length < count) {
    if (next >= OFFICIAL_SERIAL_MAX) throw new Error(`Official invoice serial range exhausted for ${year}`);
    next++;
    const number = formatOfficialInvoiceNo(year, next);
    if (excluded.includes(number)) continue;
    // Historical documents may predate the number registry. Check their stored
    // numbers as well as the registry before allocating a new one.
    const [registered, batch, ...orders] = await Promise.all([
      tx.get(db.collection('invoice_numbers').doc(number)),
      tx.get(db.collection('consolidated_invoices').doc(number)),
      ...['invoiceNo', 'officialInvoiceNo', 'consolidatedInvoiceNo', 'invoiceBatchNo'].map(
        field => tx.get(db.collection('orders').where(field, '==', number).limit(1))
      ),
    ]);
    if (!registered.exists && !batch.exists && orders.every(result => result.empty)) {
      numbers.push(number);
    }
  }
  const commit = () => {
    for (const number of numbers) {
      tx.set(db.collection('invoice_numbers').doc(number), {
        purpose,
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    tx.set(
      counterRef,
      { count: next, year, updatedAt: FieldValue.serverTimestamp() },
      { merge: true }
    );
  };
  return { numbers, commit };
}

/** Shared allocator for all new official invoices. The existing counter document is retained. */
export async function allocateOfficialInvoiceNumbers(
  tx: FirebaseFirestore.Transaction,
  count: number,
  excluded: string[] = [],
  purpose: 'individual_invoice' | 'invoice-batch' = 'individual_invoice'
): Promise<string[]> {
  const plan = await planOfficialInvoiceNumbers(tx, count, excluded, purpose);
  plan.commit();
  return plan.numbers;
}

export async function generateSequentialIndividualInvoiceNo(): Promise<string> {
  return getFirestore().runTransaction(
    async (tx) => (await allocateOfficialInvoiceNumbers(tx, 1))[0]
  );
}

export async function createOrder(
  orderData: OrderData
): Promise<{ orderId: string; invoiceNo?: string }> {
  const db = getFirestore();
  const orderRef = db.collection('orders').doc();
  const eventTimestamp = toEventTimestamp(orderData);

  const createdAt = Timestamp.now();
  const newOrderDoc = {
    ...orderData,
    deletedByAdmin: false,
    deletedByUser: false,
    status: (orderData.status || 'pending').toLowerCase(),
    eventTimestamp,
    calendarDateKey: getOrderCalendarDate({ ...orderData, createdAt }) ?? '',
    createdAt, adminSortKey: adminOrderSortKey(createdAt),
  };

  await orderRef.set(newOrderDoc);

  return { orderId: orderRef.id, invoiceNo: orderData.invoiceNo };
}
