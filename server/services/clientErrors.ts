/**
 * Errors the apps themselves hit, so the admin sees them in Settings without opening a console.
 * One document holds the newest kinds; the same error again only raises its count.
 */
import { createHash } from 'node:crypto';
import { getFirestore } from '../firebaseAdmin.js';

export const CLIENT_APPS = ['pu', 'pakhub'] as const;
export type ClientApp = (typeof CLIENT_APPS)[number];

export interface ClientErrorReport {
  app: ClientApp;
  version: string;
  device: string;
  screen: string;
  message: string;
  stack: string;
}

export interface ClientErrorEntry extends ClientErrorReport {
  key: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
}

const MAX_KINDS = 30;
/** Across all callers, so a flood cannot spend the day's database quota. */
const MAX_WRITES_PER_HOUR = 60;
let windowStart = 0;
let writesInWindow = 0;

/** Nothing that names a person or opens a door: addresses, numbers, tokens and link queries go. */
export function scrubErrorText(value: unknown, limit: number): string {
  if (typeof value !== 'string') return '';
  return value
    .slice(0, limit * 2)
    .replace(/[^\s@"'<>(),;:]+@[^\s@"'<>(),;:]+\.[A-Za-z]{2,}/g, '***')
    .replace(/\b(Bearer)\s+\S+/gi, '$1 ***')
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"')]*/g, '$1')
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '***')
    .replace(/\+?\d[\d -]{7,}\d/g, '***')
    .slice(0, limit)
    .trim();
}

export function parseClientErrorReport(body: unknown): ClientErrorReport | null {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  if (!CLIENT_APPS.includes(raw.app as ClientApp)) return null;
  const message = scrubErrorText(raw.message, 300);
  if (!message) return null;
  return {
    app: raw.app as ClientApp,
    version: scrubErrorText(raw.version, 20),
    device: scrubErrorText(raw.device, 60),
    screen: scrubErrorText(raw.screen, 60),
    message,
    stack: scrubErrorText(raw.stack, 1500),
  };
}

const ref = () => getFirestore().collection('meta').doc('client_errors');

/** False when the hour's budget is spent; the report is then dropped. */
export async function recordClientError(report: ClientErrorReport, now = Date.now()): Promise<boolean> {
  if (now - windowStart >= 3_600_000) {
    windowStart = now;
    writesInWindow = 0;
  }
  if (writesInWindow >= MAX_WRITES_PER_HOUR) return false;
  writesInWindow++;
  const key = createHash('sha256')
    .update([report.app, report.message, report.stack.split('\n', 2).join('\n'), report.screen].join('|'))
    .digest('hex')
    .slice(0, 16);
  const seen = new Date(now).toISOString();
  await getFirestore().runTransaction(async tx => {
    const items = ((await tx.get(ref())).data()?.items || []) as ClientErrorEntry[];
    const prior = items.find(item => item.key === key);
    const entry: ClientErrorEntry = {
      ...report,
      key,
      count: (prior?.count || 0) + 1,
      firstSeen: prior?.firstSeen || seen,
      lastSeen: seen,
    };
    tx.set(ref(), { items: [entry, ...items.filter(item => item.key !== key)].slice(0, MAX_KINDS) });
  });
  return true;
}

export async function listClientErrors(): Promise<ClientErrorEntry[]> {
  return ((await ref().get()).data()?.items || []) as ClientErrorEntry[];
}

/** Test seam: forget the hourly budget. */
export function resetClientErrorBudget(): void {
  windowStart = 0;
  writesInWindow = 0;
}
