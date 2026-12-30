/** How each result looks, the same in a person's own test and in the admin's reports. */
import { AlertTriangle, CircleCheck, CircleMinus, CircleX } from 'lucide-react';
import { NEEDS_SIGN_IN, type SelfTestId, type SelfTestResult, type SelfTestStatus } from '@/lib/selfTest';
import type { DiagnosticReportPayload } from '@/services/diagnosticReportService';

export const STATUS_LOOK: Record<SelfTestStatus, { key: string; icon: typeof CircleCheck; tone: string }> = {
  pass: { key: 'diag_pass', icon: CircleCheck, tone: 'text-[var(--ui-success)]' },
  fail: { key: 'diag_fail', icon: CircleX, tone: 'text-[var(--ui-danger-text)] dark:text-[var(--ui-danger)]' },
  warning: { key: 'diag_warning', icon: AlertTriangle, tone: 'text-[var(--ui-action-text)]' },
  not_tested: { key: 'diag_not_tested', icon: CircleMinus, tone: 'text-[color:var(--ui-muted)]' },
};

/** A check's code in plain words; a code without words (such as "HTTP 503") stays as it is. */
export function codeText(code: string, t: (key: string) => string): string {
  if (code.startsWith('latest ')) return `${t('diag_code_latest')} ${code.slice(7)}`;
  const key = `diag_code_${code.replace(/-/g, '_')}`;
  const words = t(key);
  return words === key ? code : words;
}

export interface ResultRow { ids: SelfTestId[]; status: SelfTestStatus; error: string }

/** One row for each check, and one row together for what only needs a sign-in. */
export function resultRows(results: SelfTestResult[]): ResultRow[] {
  const locked = results.filter(result => result.error === NEEDS_SIGN_IN).map(result => result.id);
  const rows = results.filter(result => result.error !== NEEDS_SIGN_IN)
    .map((result): ResultRow => ({ ids: [result.id], status: result.status, error: result.error }));
  return locked.length ? [...rows, { ids: locked, status: 'not_tested', error: NEEDS_SIGN_IN }] : rows;
}

export const rowName = (row: ResultRow, t: (key: string) => string) => row.ids.map(id => t(`diag_${id}`)).join(', ');

/** What a guest copies: the fields the admin's report has, in words, and nothing about the person. */
export function resultText(report: DiagnosticReportPayload, t: (key: string) => string, language: string): string {
  const takenAt = new Intl.DateTimeFormat(language === 'bm' ? 'ms-MY' : 'en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(report.takenAt));
  return [
    `${t('diag_title')}: Wawasan Hub ${report.version} (${report.platform})`,
    [report.model, report.os].filter(Boolean).join(', '),
    takenAt,
    ...resultRows(report.checks).map(row => {
      const why = row.error && row.status !== 'pass' ? ` (${codeText(row.error, t)})` : '';
      return `${rowName(row, t)}: ${t(STATUS_LOOK[row.status].key)}${why}`;
    }),
  ].join('\n');
}
