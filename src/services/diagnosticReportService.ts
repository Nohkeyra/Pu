/**
 * Sends a finished self-test to the restaurant's server. A report waits on the phone until the server
 * has it, and keeps the same id on every try, so it is stored once however often it is sent.
 */
import { Capacitor } from '@capacitor/core';
import { Device } from '@capacitor/device';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { getApiUrl } from '@/lib/api';
import type { SelfTestResult } from '@/lib/selfTest';
import { CURRENT_APP_VERSION } from './updateService';

export interface DiagnosticReportPayload {
  reportId: string;
  app: 'pu';
  version: string;
  platform: string;
  model: string;
  os: string;
  takenAt: string;
  checks: SelfTestResult[];
}
export type Delivery = 'delivered' | 'pending' | 'rejected';
interface Waiting { uid: string; report: DiagnosticReportPayload }

const KEY = 'wawasan_diag_pending';
const MOST_WAITING = 5;
const KEEP_MS = 14 * 86_400_000;
export const RETRY_DELAYS_MS = [2_000, 6_000];

function newReportId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function buildReport(checks: SelfTestResult[]): Promise<DiagnosticReportPayload> {
  const platform = Capacitor.getPlatform();
  const info = await Device.getInfo().catch(() => null);
  const system = platform === 'android' ? 'Android' : platform === 'ios' ? 'iOS' : info?.operatingSystem || 'web';
  return {
    reportId: newReportId(),
    app: 'pu',
    version: CURRENT_APP_VERSION,
    platform,
    model: [info?.manufacturer, info?.model].filter(Boolean).join(' ').slice(0, 60),
    os: `${system} ${info?.osVersion || ''}`.trim(),
    takenAt: new Date().toISOString(),
    checks,
  };
}

function waiting(): Waiting[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]') as Waiting[];
    return list.filter(item => item?.uid && item.report?.reportId && Date.now() - Date.parse(item.report.takenAt) < KEEP_MS);
  } catch {
    return [];
  }
}

function keep(list: Waiting[]): void {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-MOST_WAITING)));
    else localStorage.removeItem(KEY);
  } catch {
    // A full phone: the report is still sent now, only not kept for later.
  }
}

const forget = (reportId: string) => keep(waiting().filter(item => item.report.reportId !== reportId));

async function post(report: DiagnosticReportPayload): Promise<Delivery> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) return 'pending';
  const response = await fetch(getApiUrl('/api/diagnostics/reports'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(report),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.ok) return 'delivered';
  // Only a report the server will never take is given up.
  return response.status === 400 || response.status === 413 ? 'rejected' : 'pending';
}

const sending = new Map<string, Promise<Delivery>>();

/** Tries now and twice more; a second caller for the same report shares the same tries. */
function send(report: DiagnosticReportPayload, delays: number[]): Promise<Delivery> {
  const running = sending.get(report.reportId);
  if (running) return running;
  const work = (async () => {
    let outcome: Delivery = 'pending';
    for (let attempt = 0; ; attempt++) {
      outcome = await post(report).catch((): Delivery => 'pending');
      if (outcome !== 'pending' || attempt >= delays.length) break;
      await new Promise(resolve => setTimeout(resolve, delays[attempt]));
    }
    if (outcome !== 'pending') forget(report.reportId);
    return outcome;
  })().finally(() => sending.delete(report.reportId));
  sending.set(report.reportId, work);
  return work;
}

export function submitReport(uid: string, report: DiagnosticReportPayload, delays = RETRY_DELAYS_MS): Promise<Delivery> {
  keep([...waiting().filter(item => item.report.reportId !== report.reportId), { uid, report }]);
  return send(report, delays);
}

/** What still waits for this account, sent again. Another account's report is left for its own sign-in. */
export async function flushPendingReports(delays: number[] = []): Promise<Delivery | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  let last: Delivery | null = null;
  for (const item of waiting().filter(entry => entry.uid === uid)) last = await send(item.report, delays);
  return last;
}

/** A report that could not be sent goes out on the next start, sign-in or return of the internet. */
export function watchPendingReports(): () => void {
  const flush = () => { void flushPendingReports().catch(() => undefined); };
  window.addEventListener('online', flush);
  const stop = onAuthStateChanged(auth, user => { if (user) flush(); });
  return () => {
    window.removeEventListener('online', flush);
    stop();
  };
}
