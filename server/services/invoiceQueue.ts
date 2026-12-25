import { firestoreQuota, isFirestoreQuotaError } from './firestoreQuota.js';
import { getFirestore, sendNotificationToTopic } from '../firebaseAdmin.js';
import { createBrevoTransporter } from '../emailService.js';
import { generateServerInvoicePdf } from './serverPdfService.js';
import { invoiceEmailTemplate, type InvoiceEmailMode } from './invoiceEmailTemplate.js';
import {
  readInvoiceEmailPreview,
  readInvoicePreviewAttachments,
} from './invoiceEmailPreviews.js';
import { reminderOutcome, reminderProblem } from './paymentReminders.js';
import { telemetry, maskEmail } from '../telemetry.js';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { randomUUID, createHash } from 'crypto';

export interface InvoiceDeliveryJob {
  orderId: string;
  emailPreviewId?: string;
  orderForPdf: Record<string, any>;
  invoiceNo: string;
  recipientEmail: string;
  /** The customer's copy when the invoice goes to their finance office. */
  ccEmail?: string;
  totalAmount: number;
  companyName: string;
  lang: 'en' | 'bm';
  submissionMode?: InvoiceEmailMode;
  /**
   * Stable key identifying the logical delivery. Defaults to `${orderId}:${invoiceNo}`
   * (both fixed by the billing transaction). Never derive it from timestamps.
   */
  idempotencyKey?: string;
  attempts?: number;
  maxRetries?: number;
}

/** Audit metadata for an intentional re-send of an already-queued invoice. */
export interface InvoiceResendRequest {
  requestedBy: string;
  reason: string;
  /** Optional caller-supplied stable id so a retried resend request is not sent twice. */
  requestId?: string;
}

type PollKind = 'ready' | 'recovery';

interface ClaimedJob {
  data: Record<string, any>;
  attempts: number;
  maxRetries: number;
  leaseToken: string;
}

const toMillis = (v: any): number => (v && typeof v.toMillis === 'function' ? v.toMillis() : 0);

/**
 * The orders an email sent from the admin email screen is about: the order it was opened
 * from, or every order on its consolidated invoice. Reads only (call before any write).
 * The order then shows the email outcome too, so a failed send is seen on the order.
 */
export async function previewOrderRefs(
  tx: FirebaseFirestore.Transaction,
  preview: Record<string, any> | undefined
): Promise<FirebaseFirestore.DocumentReference[]> {
  if (!preview) return [];
  const orders = getFirestore().collection('orders');
  if (preview.submissionMode === 'payment_reminder') {
    const refs = (preview.reminderOrderIds as string[]).map((id) => orders.doc(id));
    const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));
    return snaps.filter((snap) => snap.exists).map((snap) => snap.ref);
  }
  if (typeof preview.batchNo === 'string' && preview.batchNo) {
    const snap = await tx.get(orders.where('invoiceBatchNo', '==', preview.batchNo).limit(100));
    return snap.docs.map((doc) => doc.ref);
  }
  if (typeof preview.orderId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(preview.orderId)) {
    const ref = orders.doc(preview.orderId);
    return (await tx.get(ref)).exists ? [ref] : [];
  }
  return [];
}

/**
 * Why a queued invoice email no longer matches its order, or null when it still does.
 * Only clear evidence blocks a send: a missing field keeps the old behaviour.
 */
export function staleInvoiceReason(
  order: Record<string, any>,
  job: { invoiceNo?: unknown; totalAmount?: unknown }
): string | null {
  const status = String(order.status || '');
  if (status === 'cancelled' || status === 'rejected')
    return `Order was ${status} after billing; invoice email not sent.`;
  const jobNo = String(job.invoiceNo || '');
  const orderNo = String(order.invoiceNo || '');
  if (jobNo && orderNo && jobNo !== orderNo)
    return `Order invoice number changed (${jobNo} to ${orderNo}) after billing; invoice email not sent. Send the invoice again.`;
  const jobTotal = Number(job.totalAmount);
  const orderTotal = Number(order.totalAmount);
  if (Number.isFinite(jobTotal) && Number.isFinite(orderTotal) && order.totalAmount != null && Math.abs(jobTotal - orderTotal) > 0.005)
    return 'Order total changed after billing; invoice email not sent. Send the invoice again.';
  return null;
}

export function markOrdersEmailOutcome(
  tx: FirebaseFirestore.Transaction,
  refs: FirebaseFirestore.DocumentReference[],
  fields: Record<string, unknown>,
  submissionMode?: unknown
): void {
  // A reminder has its own outcome: it never hides how the invoice itself was delivered.
  const outcome = submissionMode === 'payment_reminder' ? reminderOutcome(fields) : fields;
  for (const ref of refs) tx.update(ref, { ...outcome, updatedAt: FieldValue.serverTimestamp() });
}

/**
 * Classifies whether an email delivery failure is permanent (non-retryable).
 * Permanent failures include invalid recipient email formats, explicit permanent error flags,
 * or standard SMTP 5xx permanent negative completion responses (e.g. invalid recipient, mailbox not found).
 */
export function isPermanentEmailError(err: unknown, recipientEmail?: string): boolean {
  if (recipientEmail && typeof recipientEmail === 'string' && recipientEmail.trim().length > 0) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail.trim())) {
      return true;
    }
  }
  if (!err) return false;
  const e = err as any;
  if (e.isPermanent === true) return true;
  if (e.code === 'EINVALIDEMAIL' || e.code === 'EENVELOPE') return true;

  const msg = String(e.message || e.response || e || '').toLowerCase();
  const permanentPatterns = [
    /invalid recipient/,
    /invalid email/,
    /recipient address rejected/,
    /mailbox unavailable/,
    /user unknown/,
    /account disabled/,
    /domain not found/,
    /550 /,
    /551 /,
    /552 /,
    /553 /,
    /554 /,
    /5\.1\.1/,
    /5\.1\.2/,
    /5\.1\.3/,
    /5\.2\.1/,
  ];
  return permanentPatterns.some((pattern) => pattern.test(msg));
}

/**
 * Durable Firestore-backed Invoice Outbox Service.
 *
 * Job lifecycle: pending -> processing -> delivered (SMTP accepted) | failed | uncertain.
 *  - Claiming is an atomic transaction that sets lockedBy, lockedUntil and a fresh
 *    per-claim `leaseToken`, and increments `attempts` (so crash loops are bounded too).
 *  - ATTEMPT-COUNT SEMANTICS: `maxRetries` (default 3) specifies the MAXIMUM TOTAL ATTEMPTS
 *    allowed (1 initial attempt + 2 retries = 3 total attempts).
 *  - RETRY BACKOFF & PERSISTENCE: Retryable failures compute a bounded exponential backoff delay
 *    with equal jitter (50% fixed base, 50% random jitter) and persist `nextRetryAt` as a Firestore
 *    Timestamp. The delay survives server restarts and prevents any worker from claiming the job
 *    until `now >= nextRetryAt`.
 *  - PERMANENT FAILURES: Non-retryable failures (e.g. invalid email format, 5xx SMTP errors,
 *    or exhausted total attempts) are marked `isPermanent: true` with `status: 'failed'` and
 *    kept out of automatic retries.
 *  - Jobs left in `processing` whose lease expired (worker crash) are recovered by a
 *    separate query and re-claimed through the same transaction.
 *  - Acknowledgement (delivered / failed) is a transaction that only applies if the job is
 *    still `processing` with the caller's `leaseToken`, so a stale worker can never
 *    overwrite a job that another worker has reclaimed.
 *  - A job whose attempts are exhausted or permanently failed stays in the collection as
 *    `status: 'failed'` with `lastError` for diagnosis. To retry manually, set status to 'pending',
 *    attempts to 0, `isPermanent` to false, and `nextRetryAt` to null on that document.
 *
 * NOTE ON SMTP DELIVERY SEMANTICS:
 * SMTP providers do not guarantee exactly-once delivery. A durable pre-send fence
 * distinguishes recoverable preparation from ambiguous provider acceptance. Once
 * SMTP starts, expired leases or unclear transport errors require reconciliation,
 * not automatic resend. The legacy delivered status means accepted by the relay,
 * never confirmed inbox delivery; smtpOutcome makes that distinction explicit.
 */
export class DurableInvoiceOutboxService {
  private workerId = `worker_${randomUUID().slice(0, 8)}`;
  private isPolling = false;
  private queryCursors: Partial<Record<PollKind, FirebaseFirestore.QueryDocumentSnapshot>> = {};
  private pollIntervalMs = 5000;
  private leaseDurationMs = 60_000; // preparation lease
  private sendLeaseDurationMs = 5 * 60_000; // SMTP may take longer; expired send is uncertain
  private maxRetries = 3;
  private baseRetryDelayMs = 5_000; // 5 seconds base retry delay
  private maxRetryDelayMs = 300_000; // 5 minutes max retry delay
  private timer: NodeJS.Timeout | null = null;
  private idleState: Record<PollKind, { nextPollAt: number; delayMs: number; revision: number }> = {
    ready: { nextPollAt: 0, delayMs: 5000, revision: 0 },
    recovery: { nextPollAt: 0, delayMs: 5000, revision: 0 },
  };
  private wakeReady(): void {
    const state = this.idleState.ready;
    state.nextPollAt = 0;
    state.delayMs = this.pollIntervalMs;
    state.revision++;
  }

  // Permanent Firestore errors (e.g. 9 FAILED_PRECONDITION: missing composite index)
  // cannot be fixed by retrying every poll. Each query pauses independently with
  // exponential backoff, so a missing recovery index cannot stall normal deliveries.
  private static readonly BLOCK_BASE_MS = 60_000;
  private static readonly BLOCK_MAX_MS = 15 * 60_000;
  private queryState: Record<PollKind, { blockedUntilMs: number; backoffMs: number }> = {
    ready: { blockedUntilMs: 0, backoffMs: DurableInvoiceOutboxService.BLOCK_BASE_MS },
    recovery: { blockedUntilMs: 0, backoffMs: DurableInvoiceOutboxService.BLOCK_BASE_MS },
  };

  public setBackoffDelays(baseMs: number, maxMs: number): void {
    this.baseRetryDelayMs = baseMs;
    this.maxRetryDelayMs = maxMs;
  }

  /**
   * Computes bounded exponential backoff with equal jitter.
   * Equal jitter guarantees at least 50% of the exponential delay with up to 50% random variation,
   * avoiding thundering herd effects while keeping a predictable lower bound.
   *
   * @param attempt 1-based index of the failed attempt (1 for 1st failure, 2 for 2nd failure)
   * @param randomFn optional RNG returning [0, 1) for testability
   */
  public computeRetryDelayMs(attempt: number, randomFn: () => number = Math.random): number {
    const safeAttempt = Math.max(1, attempt);
    const expDelay = Math.min(
      this.maxRetryDelayMs,
      this.baseRetryDelayMs * Math.pow(2, safeAttempt - 1)
    );
    const half = expDelay / 2;
    const r = typeof randomFn === 'function' ? randomFn() : Math.random();
    const clampedR = Math.max(0, Math.min(1, r));
    return Math.floor(half + clampedR * half);
  }

  /** Firestore document ids cannot contain '/', so unsafe keys are hashed deterministically. */
  private jobIdForKey(key: string): string {
    const safe = /^[A-Za-z0-9_-]{1,100}$/.test(key);
    return `outbox_${safe ? key : createHash('sha256').update(key).digest('hex').slice(0, 40)}`;
  }

  private defaultKey(job: InvoiceDeliveryJob): string {
    if (!job.orderId || !job.invoiceNo) {
      throw new Error(
        'Invoice outbox job requires orderId and invoiceNo (or an explicit idempotencyKey).'
      );
    }
    return `invoice:${job.orderId}:${job.invoiceNo}`;
  }

  private buildDoc(job: InvoiceDeliveryJob, key: string, extra: Record<string, any> = {}) {
    const now = Timestamp.now();
    return {
      orderId: job.orderId,
      ...(job.emailPreviewId ? { emailPreviewId: job.emailPreviewId } : {}),
      orderForPdf: job.orderForPdf,
      invoiceNo: job.invoiceNo,
      recipientEmail: job.recipientEmail,
      ...(job.ccEmail ? { ccEmail: job.ccEmail } : {}),
      totalAmount: job.totalAmount,
      companyName: job.companyName,
      lang: job.lang || 'bm',
      ...(job.submissionMode ? { submissionMode: job.submissionMode } : {}),
      kind: 'invoice',
      sendPhase: 'preparing',
      idempotencyKey: key,
      status: 'pending',
      attempts: 0,
      maxRetries: job.maxRetries || this.maxRetries,
      lockedBy: null,
      lockedUntil: null,
      leaseToken: null,
      createdAt: now,
      updatedAt: now,
      lastError: null,
      nextRetryAt: null,
      isPermanent: false,
      ...extra,
    };
  }

  private isAlreadyExists(err: unknown): boolean {
    const e = err as { code?: unknown; message?: unknown } | null;
    return (
      e?.code === 6 ||
      e?.code === 'already-exists' ||
      /ALREADY_EXISTS/.test(String(e?.message ?? ''))
    );
  }

  /** Call before other transaction writes: order and outbox commit together. */
  public async enqueueInTransaction(
    tx: FirebaseFirestore.Transaction,
    job: InvoiceDeliveryJob
  ): Promise<string> {
    const key = job.idempotencyKey || this.defaultKey(job);
    const id = this.jobIdForKey(key);
    const ref = getFirestore().collection('invoice_outbox').doc(id);
    const existing = await tx.get(ref);
    if (!existing.exists) tx.set(ref, this.buildDoc(job, key));
    this.wakeReady();
    return id;
  }

  /**
   * Enqueue an invoice delivery job. Idempotent: the job id is derived from the idempotency
   * key and the document is created only if absent, so a duplicate enqueue never modifies an
   * existing job (in particular a `delivered` job is never reset to `pending`).
   * The first write wins; a later duplicate's payload is ignored. Returns the job id.
   */
  public async enqueue(job: InvoiceDeliveryJob): Promise<string> {
    const db = getFirestore();
    const key = job.idempotencyKey || this.defaultKey(job);
    const jobId = this.jobIdForKey(key);
    this.wakeReady();

    try {
      await db.collection('invoice_outbox').doc(jobId).create(this.buildDoc(job, key));
      telemetry.captureBreadcrumb('Enqueued durable invoice outbox job', {
        jobId,
        orderId: job.orderId,
        invoiceNo: job.invoiceNo,
        recipient: maskEmail(job.recipientEmail),
      });
      this.wakeReady();
      return jobId;
    } catch (err) {
      if (this.isAlreadyExists(err)) {
        telemetry.captureBreadcrumb('Duplicate invoice outbox enqueue ignored (idempotent)', {
          jobId,
          orderId: job.orderId,
          invoiceNo: job.invoiceNo,
        });
        return jobId;
      }
      telemetry.captureException(err, {
        metadata: {
          component: 'DurableInvoiceOutboxService',
          action: 'enqueue',
          orderId: job.orderId,
        },
      });
      throw err;
    }
  }

  /**
   * Intentionally re-send an invoice. Creates a SEPARATE, auditable job (kind 'resend') that
   * records who asked and why, and links to the original job. It never touches the original.
   * Pass `requestId` to make a retried resend request idempotent; without it every call is a
   * new job (an explicit, repeated human action).
   */
  public async enqueueResend(
    job: InvoiceDeliveryJob,
    resend: InvoiceResendRequest
  ): Promise<string> {
    const requestedBy = resend?.requestedBy?.trim();
    const reason = resend?.reason?.trim();
    if (!requestedBy || !reason) {
      throw new Error('Invoice resend requires requestedBy and reason for the audit trail.');
    }

    const db = getFirestore();
    const originalKey = job.idempotencyKey || this.defaultKey(job);
    const resendOf = this.jobIdForKey(originalKey);
    const requestId = resend.requestId?.trim();
    const col = db.collection('invoice_outbox');
    const docRef = requestId
      ? col.doc(this.jobIdForKey(`resend:${originalKey}:${requestId}`))
      : col.doc();

    const doc = this.buildDoc(job, `resend:${originalKey}:${requestId || docRef.id}`, {
      kind: 'resend',
      resendOf,
      requestedBy,
      resendReason: reason,
      resendRequestedAt: Timestamp.now(),
    });

    try {
      await docRef.create(doc);
      telemetry.captureBreadcrumb('Enqueued invoice resend job', {
        jobId: docRef.id,
        resendOf,
        orderId: job.orderId,
        invoiceNo: job.invoiceNo,
        requestedBy: requestedBy.includes('@') ? maskEmail(requestedBy) : requestedBy,
      });
    } catch (err) {
      if (!this.isAlreadyExists(err)) throw err;
    }
    this.wakeReady();
    return docRef.id;
  }

  public startBackgroundWorker(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.processQueue(false).catch((err) => {
        console.error('[InvoiceOutbox] Background worker cycle error:', err);
      });
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  public stopBackgroundWorker(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async processQueue(force = true): Promise<void> {
    if (this.isPolling) return;
    this.isPolling = true;
    try {
      await this.drain('ready', force);
      await this.drain('recovery', force);
    } finally {
      this.isPolling = false;
    }
  }

  private buildQuery(kind: PollKind) {
    const col = getFirestore().collection('invoice_outbox');
    // Keep single-field status queries and bounded pages. A cursor must advance
    // past permanent failures, future retries and live leases as well as work
    // that was claimed, otherwise the first ten records can starve every later job.
    const query = kind === 'ready'
      ? col.where('status', 'in', ['pending', 'failed']).limit(10)
      : col.where('status', '==', 'processing').limit(10);
    const cursor = this.queryCursors[kind];
    return cursor ? query.startAfter(cursor) : query;
  }

  private async drain(kind: PollKind, force: boolean): Promise<void> {
    const state = this.queryState[kind];
    const nowMs = Date.now();
    const idle = this.idleState[kind];
    if (nowMs < state.blockedUntilMs || (!force && nowMs < idle.nextPollAt)) return;
    const revision = idle.revision;
    try {
      const snapshot = await firestoreQuota.run(() => this.buildQuery(kind).get());
      let hasRunnableJob = false;
      let nextDueAt = Infinity;

      // Query is healthy again: clear any backoff.
      state.blockedUntilMs = 0;
      state.backoffMs = DurableInvoiceOutboxService.BLOCK_BASE_MS;

      for (const docSnap of snapshot.docs) {
        const d = docSnap.data();
        if (kind === 'ready') {
          const attempts = d?.attempts || 0;
          const maxRetries = d?.maxRetries || this.maxRetries;
          if (attempts >= maxRetries) continue;
          if (d?.isPermanent) continue;

          const nextRetryAtMs = toMillis(d?.nextRetryAt);
          if (nextRetryAtMs && nextRetryAtMs > nowMs) {
            nextDueAt = Math.min(nextDueAt, nextRetryAtMs);
            continue;
          }
        } else if (kind === 'recovery') {
          const lockedUntilMs = toMillis(d?.lockedUntil);
          if (!lockedUntilMs) continue;
          if (lockedUntilMs > nowMs) {
            nextDueAt = Math.min(nextDueAt, lockedUntilMs);
            continue;
          }
        }

        hasRunnableJob = true;
        const claimed = await firestoreQuota.run(() => this.claim(docSnap.ref));
        if (claimed) {
          await this.executeJob(docSnap.id, claimed);
        }
      }
      const hasMore = snapshot.docs.length === 10;
      this.queryCursors[kind] = hasMore ? snapshot.docs[snapshot.docs.length - 1] : undefined;
      if (revision === idle.revision) {
        const delay = hasRunnableJob || hasMore ? this.pollIntervalMs : idle.delayMs;
        idle.nextPollAt = Math.min(Date.now() + delay, nextDueAt);
        idle.delayMs = hasRunnableJob || hasMore ? this.pollIntervalMs : Math.min(60_000, delay * 2);
      }
    } catch (err) {
      if (this.isPermanentFirestoreError(err)) {
        const waitMs = state.backoffMs;
        state.blockedUntilMs = Date.now() + waitMs;
        state.backoffMs = Math.min(waitMs * 2, DurableInvoiceOutboxService.BLOCK_MAX_MS);
        const msg = err instanceof Error ? err.message : String(err);
        const link = msg.match(/https:\/\/console\.firebase\.google\.com\S+/)?.[0];
        console.error(
          `[InvoiceOutbox] Permanent Firestore error (FAILED_PRECONDITION) on '${kind}' query; pausing it for ${Math.round(waitMs / 1000)}s. ` +
            `Pending jobs are preserved. Deploy the invoice_outbox indexes from firestore.indexes.json.` +
            (link ? ` Index link: ${link}` : '')
        );
      } else if (isFirestoreQuotaError(err)) {
        // The shared gate already paused participating readers and logged once.
        return;
      } else {
        console.error('[InvoiceOutbox] Process queue error (%s):', kind, err);
      }
    }
  }

  private isPermanentFirestoreError(err: unknown): boolean {
    const e = err as { code?: unknown; message?: unknown } | null;
    return (
      e?.code === 9 ||
      e?.code === 'failed-precondition' ||
      /FAILED_PRECONDITION/.test(String(e?.message ?? ''))
    );
  }

  /**
   * Atomically claim a job (new work, retryable failure whose nextRetryAt has arrived, or an expired lease).
   * Returns null if another worker holds a live lease, the job is not yet eligible for retry,
   * it is permanently failed, or attempts are exhausted.
   */
  private async claim(ref: FirebaseFirestore.DocumentReference): Promise<ClaimedJob | null> {
    const db = getFirestore();
    const leaseToken = randomUUID();
    let gaveUp = false;

    try {
      const claimed = await db.runTransaction(async (tx) => {
        gaveUp = false;
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        const d = snap.data()!;
        const nowMs = Date.now();
        const attempts = d.attempts || 0;
        const maxRetries = d.maxRetries || this.maxRetries;
        const orderRef = db
          .collection(d.emailPreviewId ? 'invoice_email_previews' : 'orders')
          .doc(d.emailPreviewId || d.orderId);

        if (d.status === 'processing') {
          if (toMillis(d.lockedUntil) > nowMs) return null; // live lease held by another worker
          if (d.sendPhase !== 'preparing') {
            // Includes legacy processing records with no phase: acceptance is unknown.
            const mirrors = await this.jobPreviewOrders(tx, d);
            this.writeUncertain(tx, ref, orderRef, 'SMTP outcome unknown after worker lease expired', mirrors, d.submissionMode);
            gaveUp = true;
            return null;
          }
          if (d.isPermanent || attempts >= maxRetries) {
            // Crashed/timed out on every allowed attempt or marked permanent: keep the job visible as failed.
            const lastError = d.isPermanent
              ? d.lastError || 'Permanent failure (non-retryable error)'
              : 'Lease expired after maximum attempts (worker crash or timeout)';
            const mirrors = await this.jobPreviewOrders(tx, d);
            tx.update(ref, {
              status: 'failed',
              isPermanent: true,
              lockedBy: null,
              lockedUntil: null,
              leaseToken: null,
              nextRetryAt: null,
              lastError,
              failedPermanentlyAt: d.failedPermanentlyAt || FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
            tx.set(
              orderRef,
              {
                invoiceDeliveryStatus: 'failed',
                invoiceDeliveryError: lastError,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
            markOrdersEmailOutcome(tx, mirrors, { invoiceDeliveryStatus: 'failed', invoiceDeliveryError: lastError }, d.submissionMode);
            gaveUp = true;
            return null;
          }
        } else if (d.status === 'pending' || d.status === 'failed') {
          if (d.isPermanent || attempts >= maxRetries) return null;
          const nextRetryAtMs = toMillis(d.nextRetryAt);
          if (nextRetryAtMs && nextRetryAtMs > nowMs) return null; // Not eligible yet for retry
        } else {
          return null; // delivered or unknown
        }

        tx.update(ref, {
          status: 'processing',
          sendPhase: 'preparing',
          lockedBy: this.workerId,
          lockedUntil: Timestamp.fromMillis(nowMs + this.leaseDurationMs),
          leaseToken,
          attempts: attempts + 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(
          orderRef,
          {
            invoiceDeliveryStatus: 'processing',
            invoiceDeliveryAttempt: attempts + 1,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        return { data: d, attempts: attempts + 1, maxRetries, leaseToken };
      });
      if (gaveUp) await this.tellAdmins(ref.id);
      return claimed;
    } catch (err) {
      if (isFirestoreQuotaError(err)) throw err;
      console.error('[InvoiceOutbox] Claim transaction failed:', err);
      return null;
    }
  }

  /**
   * Tells the admins' phones that an invoice email did not get through (owner, 2026-12-25: "Patut Notification").
   * Only the RW number goes out: anyone with the public Firebase config can listen to a topic (audit M13).
   * A failed push is not an error of the job; the 15-minute owner check still finds the job.
   */
  private async tellAdmins(jobId: string): Promise<void> {
    try {
      const ref = getFirestore().collection('invoice_outbox').doc(jobId);
      const job = (await ref.get()).data();
      const uncertain = job?.status === 'uncertain';
      if (!job || job.adminAlertedAt || (!uncertain && !(job.status === 'failed' && job.isPermanent))) return;
      const reminder = job.submissionMode === 'payment_reminder';
      const sent = await sendNotificationToTopic(
        'new_orders',
        reminder
          ? uncertain ? 'Semak ingatan bayaran' : 'Ingatan bayaran tidak dihantar'
          : uncertain ? 'Semak e-mel invois' : 'E-mel invois tidak terhantar',
        reminder
          ? `Buka tempahan untuk invois ${job.invoiceNo} dan lihat sebabnya.`
          : uncertain
          ? `Tidak pasti sama ada invois ${job.invoiceNo} sampai kepada pelanggan. Tanya dahulu sebelum hantar semula.`
          : `Invois ${job.invoiceNo} tidak sampai kepada pelanggan. Buka tempahan untuk hantar semula.`,
        { type: 'invoice_email_failed', orderId: String(job.orderId || ''), invoiceNo: String(job.invoiceNo || '') },
      );
      if (sent) await ref.update({ adminAlertedAt: FieldValue.serverTimestamp() });
    } catch (err) {
      console.error('[InvoiceOutbox] Admin alert failed for job %s:', jobId, err);
    }
  }

  /** Orders behind a job sent from the admin email screen (reads; call before writes). */
  private async jobPreviewOrders(
    tx: FirebaseFirestore.Transaction,
    data: Record<string, any>
  ): Promise<FirebaseFirestore.DocumentReference[]> {
    if (!data?.emailPreviewId) return [];
    const preview = await tx.get(getFirestore().collection('invoice_email_previews').doc(data.emailPreviewId));
    return previewOrderRefs(tx, preview.data());
  }

  private writeUncertain(
    tx: FirebaseFirestore.Transaction,
    ref: FirebaseFirestore.DocumentReference,
    orderRef: FirebaseFirestore.DocumentReference,
    reason: string,
    mirrors: FirebaseFirestore.DocumentReference[] = [],
    submissionMode?: unknown
  ): void {
    tx.update(ref, {
      status: 'uncertain', smtpOutcome: 'unknown', isPermanent: true,
      lockedBy: null, lockedUntil: null, leaseToken: null, nextRetryAt: null,
      lastError: reason, uncertainAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(orderRef, {
      invoiceDeliveryStatus: 'uncertain', invoiceDeliveryError: reason,
      invoiceSmtpOutcome: 'unknown', updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    markOrdersEmailOutcome(tx, mirrors, { invoiceDeliveryStatus: 'uncertain', invoiceDeliveryError: reason }, submissionMode);
  }

  /** Fence the irreversible external call. A stale preparer cannot send. */
  private async beginSend(jobId: string, claimed: ClaimedJob): Promise<boolean> {
    const db = getFirestore();
    const ref = db.collection('invoice_outbox').doc(jobId);
    return firestoreQuota.run(() => db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!this.ownsLease(snap, claimed.leaseToken) || toMillis(snap.data()?.lockedUntil) <= Date.now())
        return false;
      const data = claimed.data;
      if (!data.emailPreviewId && data.orderId) {
        // The PDF and amount were captured at billing. Never send them if the order has
        // since been cancelled, re-numbered or re-priced: the client would get a wrong invoice.
        const orderRef = db.collection('orders').doc(data.orderId);
        const orderSnap = await tx.get(orderRef);
        const reason = orderSnap.exists ? staleInvoiceReason(orderSnap.data()!, data) : null;
        if (reason) {
          tx.update(ref, {
            status: 'failed', isPermanent: true, lockedBy: null, lockedUntil: null, leaseToken: null,
            nextRetryAt: null, lastError: reason, failedPermanentlyAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.set(orderRef, {
            invoiceDeliveryStatus: 'failed', invoiceDeliveryError: reason, updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
          return false;
        }
      }
      if (data.submissionMode === 'payment_reminder') {
        // The payment may have arrived while the email waited. Nobody who paid gets a reminder.
        const previewRef = db.collection('invoice_email_previews').doc(data.emailPreviewId);
        const preview = (await tx.get(previewRef)).data();
        const reason = await reminderProblem(preview, tx);
        if (reason) {
          const orders = await previewOrderRefs(tx, preview);
          tx.update(ref, {
            status: 'failed', isPermanent: true, lockedBy: null, lockedUntil: null, leaseToken: null,
            nextRetryAt: null, lastError: reason, failedPermanentlyAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.set(previewRef, { status: 'failed', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
          markOrdersEmailOutcome(tx, orders, { invoiceDeliveryStatus: 'failed', invoiceDeliveryError: reason }, data.submissionMode);
          return false;
        }
      }
      tx.update(ref, {
        sendPhase: 'sending',
        smtpMessageId: this.messageId(jobId),
        lockedUntil: Timestamp.fromMillis(Date.now() + this.sendLeaseDurationMs),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    }));
  }

  private messageId(jobId: string): string {
    return `<wawasan-${createHash('sha256').update(jobId).digest('hex')}@wawasanhub.vercel.app>`;
  }

  private async executeJob(jobId: string, claimed: ClaimedJob): Promise<void> {
    const { data } = claimed;
    let smtpStarted = false;
    let providerMessageId: string | null = null;

    try {
      const preview = data.emailPreviewId
        ? await readInvoiceEmailPreview(data.emailPreviewId, undefined, true)
        : null;
      const attachments = preview
        ? await readInvoicePreviewAttachments(data.emailPreviewId, undefined, true)
        : [
            {
              filename: `Invoice_${data.invoiceNo}.pdf`,
              content: await generateServerInvoicePdf(data.orderForPdf, true),
              contentType: 'application/pdf',
            },
          ];
      const envelope =
        preview ||
        invoiceEmailTemplate({
          company: data.companyName,
          invoiceNumbers: [data.invoiceNo],
          total: Number(data.totalAmount),
          lang: data.lang === 'en' ? 'en' : 'bm',
        });
      const transporter = createBrevoTransporter(),
        senderEmail = process.env.SENDER_EMAIL || process.env.SMTP_USER;
      if (!(await this.beginSend(jobId, claimed))) {
        await this.tellAdmins(jobId);
        return;
      }
      smtpStarted = true;
      const to = preview ? preview.email : data.recipientEmail.trim();
      const cc = preview ? preview.cc : data.ccEmail;
      const info = await transporter.sendMail({
        messageId: this.messageId(jobId),
        from: `"Restoran Wawasan" <${senderEmail}>`,
        to,
        ...(cc ? { cc } : {}),
        subject: envelope.subject,
        text: envelope.text,
        html: envelope.html,
        attachments,
      });
      // One accepted copy makes the whole send a success to SMTP. An invoice that its main
      // recipient never got is still a failure that the admin has to see.
      if (cc && Array.isArray(info?.rejected) && info.rejected.some((address: unknown) =>
        String((address as { address?: string })?.address ?? address).toLowerCase() === to.toLowerCase())) {
        throw Object.assign(new Error(`The mail server refused ${to}. Only the copy went to ${cc}.`), { isPermanent: true });
      }
      providerMessageId = typeof info?.messageId === 'string' ? info.messageId : null;
    } catch (err: any) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error('[InvoiceOutbox] Job %s failed (attempt %s):', jobId, claimed.attempts, errorMsg);

      telemetry.captureException(err, {
        metadata: { component: 'DurableInvoiceOutboxService', jobId, orderId: data.orderId },
      });

      await this.acknowledgeFailure(jobId, claimed, err, smtpStarted);
      return;
    }

    await this.acknowledgeDelivered(jobId, claimed, providerMessageId);
    telemetry.captureBreadcrumb('Durable invoice outbox SMTP accepted', {
      jobId,
      orderId: data.orderId,
      invoiceNo: data.invoiceNo,
    });
  }

  /** True only if the job is still processing under this exact claim. */
  private ownsLease(snap: FirebaseFirestore.DocumentSnapshot, leaseToken: string): boolean {
    if (!snap.exists) return false;
    const d = snap.data()!;
    return d.status === 'processing' && d.leaseToken === leaseToken;
  }

  private async acknowledgeDelivered(jobId: string, claimed: ClaimedJob, providerMessageId: string | null): Promise<void> {
    const db = getFirestore();
    const ref = db.collection('invoice_outbox').doc(jobId);
    const orderRef = db
      .collection(claimed.data.emailPreviewId ? 'invoice_email_previews' : 'orders')
      .doc(claimed.data.emailPreviewId || claimed.data.orderId);
    try {
      const applied = await firestoreQuota.run(() =>
        db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!this.ownsLease(snap, claimed.leaseToken)) return false;
          const mirrors = await this.jobPreviewOrders(tx, claimed.data);
          tx.update(ref, {
            status: 'delivered', // legacy status: SMTP accepted, not confirmed delivery
            smtpOutcome: 'provider_accepted',
            providerMessageId,
            acceptedAt: FieldValue.serverTimestamp(),
            lockedBy: null,
            lockedUntil: null,
            leaseToken: null,
            deliveredAt: FieldValue.serverTimestamp(),
            deliveredBy: this.workerId,
            updatedAt: FieldValue.serverTimestamp(),
          });
          const deliveredIso = new Date().toISOString();
          tx.set(
            orderRef,
            {
              ...(claimed.data.emailPreviewId ? { status: 'delivered' } : {}),
              invoiceDeliveryStatus: 'delivered',
              invoiceSmtpOutcome: 'provider_accepted',
              invoiceSmtpAcceptedAt: deliveredIso,
              invoiceDeliveredAt: deliveredIso,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          markOrdersEmailOutcome(tx, mirrors, {
            invoiceDeliveryStatus: 'delivered', invoiceDeliveryError: null, invoiceDeliveredAt: deliveredIso,
          }, claimed.data.submissionMode);
          if (
            claimed.data.submissionMode === 'petronas_collector' &&
            claimed.data.orderId &&
            claimed.data.orderId !== claimed.data.emailPreviewId
          ) {
            tx.set(
              db.collection('orders').doc(claimed.data.orderId),
              {
                collectorSubmittedAt: deliveredIso,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
          return true;
        })
      );
      if (!applied) {
        console.warn(
          `[InvoiceOutbox] Stale worker ack ignored for job ${jobId}: lease was reclaimed.`
        );
      }
    } catch (err) {
      // The send fence remains; recovery marks the outcome uncertain, never auto-resends.
      if (!isFirestoreQuotaError(err))
        console.error('[InvoiceOutbox] Failed to acknowledge delivery of job %s:', jobId, err);
    }
  }

  private async acknowledgeFailure(
    jobId: string,
    claimed: ClaimedJob,
    rawError: unknown,
    smtpStarted: boolean
  ): Promise<void> {
    const db = getFirestore();
    const ref = db.collection('invoice_outbox').doc(jobId);
    const orderRef = db
      .collection(claimed.data.emailPreviewId ? 'invoice_email_previews' : 'orders')
      .doc(claimed.data.emailPreviewId || claimed.data.orderId);
    const errorMsg = rawError instanceof Error ? rawError.message : String(rawError);
    const isPermanent =
      claimed.attempts >= claimed.maxRetries ||
      isPermanentEmailError(rawError, claimed.data?.recipientEmail);
    const nowMs = Date.now();
    const smtpError = rawError as { responseCode?: number; command?: string } | null;
    const definiteRejection = isPermanentEmailError(rawError, claimed.data?.recipientEmail) ||
      (Number(smtpError?.responseCode) >= 400 && Number(smtpError?.responseCode) < 600) ||
      /^[45]\d\d(?: |$)/.test(errorMsg) ||
      ['CONN', 'EHLO', 'HELO', 'AUTH', 'MAIL FROM', 'RCPT TO'].includes(String(smtpError?.command || '').toUpperCase());
    const uncertain = smtpStarted && !definiteRejection;

    let nextRetryAt: Timestamp | null = null;
    if (!isPermanent) {
      const delayMs = this.computeRetryDelayMs(claimed.attempts);
      nextRetryAt = Timestamp.fromMillis(nowMs + delayMs);
    }

    try {
      const applied = await firestoreQuota.run(() =>
        db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!this.ownsLease(snap, claimed.leaseToken)) return false;
          const mirrors = uncertain || isPermanent ? await this.jobPreviewOrders(tx, claimed.data) : [];
          if (uncertain) {
            this.writeUncertain(tx, ref, orderRef, 'SMTP acceptance could not be determined; reconcile before resending', mirrors, claimed.data.submissionMode);
            return true;
          }
          tx.update(ref, {
            status: 'failed',
            smtpOutcome: 'not_accepted',
            sendPhase: 'preparing',
            isPermanent,
            lockedBy: null,
            lockedUntil: null,
            leaseToken: null,
            lastError: errorMsg,
            nextRetryAt,
            ...(isPermanent ? { failedPermanentlyAt: FieldValue.serverTimestamp() } : {}),
            updatedAt: FieldValue.serverTimestamp(),
          });
          if (isPermanent) {
            tx.set(
              orderRef,
              {
                invoiceDeliveryStatus: 'failed',
                invoiceDeliveryError: errorMsg,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
            markOrdersEmailOutcome(tx, mirrors, { invoiceDeliveryStatus: 'failed', invoiceDeliveryError: errorMsg }, claimed.data.submissionMode);
          }
          return true;
        })
      );
      if (!applied) {
        console.warn(
          `[InvoiceOutbox] Stale worker failure write ignored for job ${jobId}: lease was reclaimed.`
        );
      } else if (uncertain || isPermanent) {
        await this.tellAdmins(jobId);
      }
    } catch (err) {
      if (!isFirestoreQuotaError(err))
        console.error('[InvoiceOutbox] Failed to record failure of job %s:', jobId, err);
    }
  }

  /**
   * Public alias to enqueue (backward compatible with previous in-memory queue usage)
   */
  public enqueueLegacy(job: Omit<InvoiceDeliveryJob, 'attempts' | 'maxRetries'>): void {
    this.enqueue(job as InvoiceDeliveryJob).catch((err) => {
      console.error('[InvoiceOutbox] Failed to enqueue legacy job:', err);
    });
  }
}

// Single shared service. The server entrypoint owns the polling lifecycle;
// importing a route or constructing a service does not start a worker.
const sharedService = new DurableInvoiceOutboxService();

export const invoiceQueue = {
  enqueue: (job: Omit<InvoiceDeliveryJob, 'attempts' | 'maxRetries'>) => sharedService.enqueue(job),
  /** Intentional, audited re-send as a separate job. Not wired to any route. */
  enqueueResend: (
    job: Omit<InvoiceDeliveryJob, 'attempts' | 'maxRetries'>,
    resend: InvoiceResendRequest
  ) => sharedService.enqueueResend(job as InvoiceDeliveryJob, resend),
  // Export singleton service instance
  service: sharedService,
};
