/** The admin's view of the self-tests people sent: what keeps failing, then each report. */
import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { getApiUrl } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { codeText, STATUS_LOOK } from '@/components/system/selfTestLook';
import type { SelfTestId, SelfTestResult } from '@/lib/selfTest';
import { cn } from '@/lib/utils';

interface Report {
  id: string;
  app: 'pu' | 'pakhub';
  version: string;
  model: string;
  os: string;
  role: 'admin' | 'customer';
  takenAt: string;
  receivedAt: string;
  checks: SelfTestResult[];
}
interface Answer {
  reports: Report[];
  summary: {
    total: number;
    withFailures: number;
    failures: Array<{ id: SelfTestId; count: number }>;
    versions: Array<{ app: Report['app']; version: string; reports: number; withFailures: number }>;
    errors: Array<{ id: SelfTestId; error: string; count: number }>;
  };
}

const APP = { pu: 'Wawasan Hub', pakhub: 'Wawasan✘Order' } as const;

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="grid gap-1">
    <h5 className="text-xs font-semibold text-[color:var(--ui-muted)]">{title}</h5>
    {children}
  </div>
);

const Line = ({ name, value }: { name: string; value: string | number }) => (
  <p className="flex justify-between gap-3 text-xs [overflow-wrap:anywhere]"><span>{name}</span><span className="shrink-0 font-semibold tabular-nums">{value}</span></p>
);

export function UserReports({ authHeaders, onUnauthorized }: {
  authHeaders: () => HeadersInit;
  onUnauthorized: (response: Response) => Promise<boolean>;
}) {
  const { t, language } = useLanguage();
  const [data, setData] = useState<Answer | null>(null);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setFailed(false);
    try {
      const response = await fetch(getApiUrl('/api/diagnostics/reports'), { headers: authHeaders() });
      if (await onUnauthorized(response) || !response.ok) throw new Error('unavailable');
      setData(await response.json());
    } catch {
      setFailed(true);
    }
  };
  const when = (iso: string) => new Date(iso).toLocaleString(language === 'bm' ? 'ms-MY' : 'en-MY', { dateStyle: 'medium', timeStyle: 'short' });
  const name = (id: SelfTestId) => t(`diag_${id}`);

  return (
    <details className="group border-t border-[var(--ui-border)]" onToggle={event => { if (event.currentTarget.open) void load(); }}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {t('diag_reports')}
        <ChevronDown className="size-4 text-[color:var(--ui-muted)] transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="grid gap-3 pb-4">
        {failed && <p role="status" className="text-xs text-[var(--ui-danger-text)]">{t('diag_reports_error')}</p>}
        {data && !data.reports.length && <p className="text-xs text-[color:var(--ui-muted)]">{t('diag_reports_none')}</p>}
        {data && data.reports.length > 0 && (
          <>
            <p className="text-sm font-semibold">
              {data.summary.total} {t('diag_reports_count')} · {data.summary.withFailures} {t('diag_reports_failing')}
            </p>
            {data.summary.failures.length > 0 && (
              <Group title={t('diag_reports_recurring')}>
                {data.summary.failures.map(item => <Line key={item.id} name={name(item.id)} value={`${item.count}×`} />)}
              </Group>
            )}
            <Group title={t('diag_reports_versions')}>
              {data.summary.versions.map(item => (
                <Line key={`${item.app} ${item.version}`} name={`${APP[item.app]} ${item.version}`} value={`${item.withFailures}/${item.reports} ${t('diag_fail')}`} />
              ))}
            </Group>
            {data.summary.errors.length > 0 && (
              <Group title={t('diag_reports_errors')}>
                {data.summary.errors.map(item => <Line key={`${item.id} ${item.error}`} name={`${name(item.id)}: ${codeText(item.error, t)}`} value={`${item.count}×`} />)}
              </Group>
            )}
            <ul>
              {data.reports.map(report => {
                const failures = report.checks.filter(check => check.status === 'fail').length;
                const warnings = report.checks.filter(check => check.status === 'warning').length;
                const worst = failures ? 'fail' : warnings ? 'warning' : 'pass';
                return (
                  <li key={report.id} className="border-t border-[var(--ui-border)]">
                    <details>
                      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-2 text-xs [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          <span className="block font-semibold">{when(report.takenAt)}</span>
                          <span className="block text-[color:var(--ui-muted)]">
                            {t(`diag_reports_${report.role}`)} · {APP[report.app]} {report.version}
                          </span>
                        </span>
                        <span className={cn('shrink-0 font-semibold', STATUS_LOOK[worst].tone)}>
                          {worst === 'pass' ? t('diag_pass') : `${failures || warnings} ${t(STATUS_LOOK[worst].key)}`}
                        </span>
                      </summary>
                      <div className="grid gap-1 pb-3">
                        <p className="text-xs text-[color:var(--ui-muted)]">{report.model} · {report.os}</p>
                        {report.checks.map(check => (
                          <p key={check.id} className="flex justify-between gap-3 text-xs [overflow-wrap:anywhere]">
                            <span>{name(check.id)}{check.error && check.status !== 'pass' ? `: ${codeText(check.error, t)}` : ''}</span>
                            <span className={cn('shrink-0 font-semibold', STATUS_LOOK[check.status].tone)}>{t(STATUS_LOOK[check.status].key)}</span>
                          </p>
                        ))}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}
