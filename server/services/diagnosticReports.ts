/**
 * Self-test reports that signed-in people send from Pu and PakHub, for the admin to read.
 * A report holds check results, short error codes and the phone's model and versions; no names,
 * contacts, order details, coordinates or tokens. Only the fields below are ever stored.
 */
import { createHash } from 'node:crypto';
import { getMessaging } from 'firebase-admin/messaging';
import { getAdminApp, getFirestore } from '../firebaseAdmin.js';
import { CLIENT_APPS, scrubErrorText, type ClientApp } from './clientErrors.js';
import { notifyOwner, ownerAlertRecipients } from './ownerExceptionAlerts.js';

export const CHECK_IDS = [
  'network', 'backend', 'authentication', 'session', 'firebase', 'firestore',
  'notifications', 'location', 'menu', 'storage', 'version',
] as const;
export type CheckId = (typeof CHECK_IDS)[number];
export const CHECK_STATUSES = ['pass', 'fail', 'warning', 'not_tested'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];
const PLATFORMS = ['android', 'ios', 'web'] as const;

export interface DiagnosticCheck { id: CheckId; status: CheckStatus; error: string }
export interface DiagnosticReportInput {
  reportId: string;
  app: ClientApp;
  version: string;
  platform: (typeof PLATFORMS)[number];
  model: string;
  os: string;
  takenAt: string;
  checks: DiagnosticCheck[];
}
export interface DiagnosticReport extends DiagnosticReportInput {
  id: string;
  role: 'admin' | 'customer';
  receivedAt: string;
}
export interface DiagnosticSummary {
  total: number;
  withFailures: number;
  failures: Array<{ id: CheckId; count: number }>;
  versions: Array<{ app: ClientApp; version: string; reports: number; withFailures: number }>;
  errors: Array<{ id: CheckId; error: string; count: number }>;
}

const COLLECTION = 'diagnostic_reports';
export const LISTED_REPORTS = 100;
const ALERT_EVERY_MS = 60 * 60_000;

/** Null for anything that is not a report as the apps build it. */
export function parseDiagnosticReport(body: unknown): DiagnosticReportInput | null {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  if (typeof raw.reportId !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(raw.reportId)) return null;
  if (!CLIENT_APPS.includes(raw.app as ClientApp)) return null;
  if (!PLATFORMS.includes(raw.platform as DiagnosticReportInput['platform'])) return null;
  const takenAt = typeof raw.takenAt === 'string' && raw.takenAt.length <= 40 ? Date.parse(raw.takenAt) : NaN;
  if (!Number.isFinite(takenAt)) return null;
  if (!Array.isArray(raw.checks) || !raw.checks.length || raw.checks.length > CHECK_IDS.length) return null;

  const checks: DiagnosticCheck[] = [];
  for (const item of raw.checks as unknown[]) {
    const check = item as Record<string, unknown> | null;
    if (!check || typeof check !== 'object') return null;
    if (!CHECK_IDS.includes(check.id as CheckId) || !CHECK_STATUSES.includes(check.status as CheckStatus)) return null;
    if (checks.some(seen => seen.id === check.id)) return null;
    // Codes such as "HTTP 503" or "auth/network-request-failed"; anything else is cut down and cleaned.
    const error = scrubErrorText(check.error, 80).replace(/[^A-Za-z0-9 _./:*-]/g, '');
    checks.push({ id: check.id as CheckId, status: check.status as CheckStatus, error });
  }

  return {
    reportId: raw.reportId,
    app: raw.app as ClientApp,
    version: scrubErrorText(raw.version, 20),
    platform: raw.platform as DiagnosticReportInput['platform'],
    model: scrubErrorText(raw.model, 60),
    os: scrubErrorText(raw.os, 30),
    takenAt: new Date(takenAt).toISOString(),
    checks,
  };
}

/** The same report from the same account is one document, however often it is sent. */
const reportKey = (uid: string, reportId: string) =>
  createHash('sha256').update(`${uid}|${reportId}`).digest('hex').slice(0, 32);

export async function saveDiagnosticReport(
  uid: string,
  role: DiagnosticReport['role'],
  report: DiagnosticReportInput,
  now = Date.now(),
): Promise<{ id: string; duplicate: boolean }> {
  const id = reportKey(uid, report.reportId);
  try {
    await getFirestore().collection(COLLECTION).doc(id)
      .create({ ...report, uid, role, receivedAt: new Date(now).toISOString() });
    return { id, duplicate: false };
  } catch (error) {
    // Firestore's ALREADY_EXISTS: an earlier try arrived, only its answer was lost.
    if ((error as { code?: unknown }).code === 6) return { id, duplicate: true };
    throw error;
  }
}

export function summariseReports(reports: DiagnosticReport[]): DiagnosticSummary {
  const failures = new Map<CheckId, number>();
  const versions = new Map<string, DiagnosticSummary['versions'][number]>();
  const errors = new Map<string, DiagnosticSummary['errors'][number]>();
  let withFailures = 0;
  for (const report of reports) {
    const failed = report.checks.some(check => check.status === 'fail');
    if (failed) withFailures++;
    const versionKey = `${report.app}|${report.version}`;
    const version = versions.get(versionKey) ?? { app: report.app, version: report.version, reports: 0, withFailures: 0 };
    version.reports++;
    if (failed) version.withFailures++;
    versions.set(versionKey, version);
    for (const check of report.checks) {
      if (check.status === 'fail') failures.set(check.id, (failures.get(check.id) ?? 0) + 1);
      if ((check.status === 'fail' || check.status === 'warning') && check.error) {
        const key = `${check.id}|${check.error}`;
        const entry = errors.get(key) ?? { id: check.id, error: check.error, count: 0 };
        entry.count++;
        errors.set(key, entry);
      }
    }
  }
  return {
    total: reports.length,
    withFailures,
    failures: [...failures].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
    versions: [...versions.values()].sort((a, b) => b.withFailures - a.withFailures || b.reports - a.reports),
    errors: [...errors.values()].sort((a, b) => b.count - a.count).slice(0, 10),
  };
}

/** The newest reports, without the account id they were stored under. */
export async function listDiagnosticReports(): Promise<{ reports: DiagnosticReport[]; summary: DiagnosticSummary }> {
  const snapshot = await getFirestore().collection(COLLECTION).orderBy('receivedAt', 'desc').limit(LISTED_REPORTS).get();
  const reports = snapshot.docs.map(doc => {
    const report = { ...doc.data() } as DiagnosticReport & { uid?: string };
    delete report.uid;
    return { ...report, id: doc.id };
  });
  return { reports, summary: summariseReports(reports) };
}

/** A customer's report with a failure reaches the admin's phone, at most once an hour. */
export async function alertNewFailure(
  report: DiagnosticReportInput,
  now = Date.now(),
  send: typeof notifyOwner = notifyOwner,
): Promise<boolean> {
  const failed = report.checks.filter(check => check.status === 'fail').length;
  // Without internet the other failures are the person's connection, not something for the admin to fix.
  if (!failed || report.checks.some(check => check.id === 'network' && check.status === 'fail')) return false;
  const db = getFirestore();
  const ref = db.collection('meta').doc('diagnostic_alert');
  const due = await db.runTransaction(async tx => {
    if (now - Number((await tx.get(ref)).data()?.at || 0) < ALERT_EVERY_MS) return false;
    tx.set(ref, { at: now });
    return true;
  });
  if (!due) return false;
  const app = report.app === 'pakhub' ? 'Wawasan✘Order' : 'Wawasan Hub';
  const message = {
    title: 'Wawasan: laporan diagnostik',
    body: `${failed} ujian gagal (${app} ${report.version}). Buka Kesihatan sistem.`,
  };
  let told = false;
  for (const uid of await ownerAlertRecipients()) {
    told = (await send(uid, message).catch(() => false)) || told;
  }
  return told;
}

/**
 * Whether the server can still reach this account's phone. A dry run: Firebase checks the saved
 * address and delivers nothing.
 */
export async function checkOwnPush(
  token: unknown,
  send = (address: string) => getMessaging(getAdminApp()).send({ token: address, data: { type: 'health_check' } }, true),
  device = '',
): Promise<'ok' | 'none' | 'other' | 'invalid' | 'unavailable'> {
  if (typeof token !== 'string' || !token.trim()) return 'none';
  // One address is kept per account. A working one of another app or phone says nothing about this one.
  if (/^[a-f0-9]{64}$/.test(device) && createHash('sha256').update(token.trim()).digest('hex') !== device) return 'other';
  try {
    await send(token.trim());
    return 'ok';
  } catch (error) {
    const code = (error as { code?: string }).code || '';
    return /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code) ? 'invalid' : 'unavailable';
  }
}
