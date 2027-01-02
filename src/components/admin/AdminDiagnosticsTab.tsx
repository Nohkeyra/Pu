import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { getApiUrl } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { useSettings } from '@/context/SettingsContext';
import { AlertTriangle, ChevronDown, ChevronRight, CircleCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import { runPhoneChecks, type HealthRow } from '@/lib/phoneChecks';
import { UserReports } from './UserReports';

interface AdminDiagnosticsTabProps {
  authHeaders: () => HeadersInit;
  /** True when the answer was an expired sign-in, which is then already handled. */
  onUnauthorized: (response: Response) => Promise<boolean>;
  erudaEnabled: boolean;
  toggleEruda: () => void;
  onOpenConsole: () => void;
}

/** One thing, one line. What to do shows under it only when it fails. */
function CheckList({ title, rows, bm }: { title: string; rows: HealthRow[]; bm: boolean }) {
  if (!rows.length) return null;
  return (
    <section aria-label={title}>
      <h4 className="pt-1 text-xs font-semibold text-[color:var(--ui-muted)]">{title}</h4>
      <ul>
        {rows.map(row => (
          <li key={row.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 border-t border-[var(--ui-border)] py-2.5 first:border-t-0">
            {row.ok
              ? <CircleCheck className="size-5 text-[var(--ui-success)]" aria-label="OK" />
              : <AlertTriangle className="size-5 text-[var(--ui-danger)]" aria-label={bm ? 'Masalah' : 'Problem'} />}
            <span className="text-sm font-semibold">{bm ? row.name.bm : row.name.en}</span>
            {!row.ok && row.help && (
              <p className="col-start-2 text-xs leading-relaxed text-[var(--ui-danger-text)] [overflow-wrap:anywhere]">
                {bm ? row.help.bm : row.help.en}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

interface AppError { key: string; app: string; version: string; device: string; screen: string; message: string; count: number; lastSeen: string }

function AppErrors({ authHeaders, onUnauthorized, bm }: {
  authHeaders: () => HeadersInit;
  onUnauthorized: (response: Response) => Promise<boolean>;
  bm: boolean;
}) {
  const [errors, setErrors] = useState<AppError[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setFailed(false);
    try {
      const response = await fetch(getApiUrl('/api/diagnostics/client-errors'), { headers: authHeaders() });
      if (await onUnauthorized(response) || !response.ok) throw new Error('unavailable');
      setErrors((await response.json()).errors || []);
    } catch {
      setFailed(true);
    }
  };
  return (
    <Fold title={bm ? 'Ralat app' : 'App errors'} onOpen={() => void load()}>
      {failed && <p role="status" className="text-xs text-[var(--ui-danger-text)]">{bm ? 'Tak dapat dibaca. Cuba lagi.' : 'Could not read them. Try again.'}</p>}
      {errors && !errors.length && <p className="text-xs text-[color:var(--ui-muted)]">{bm ? 'Tiada ralat direkodkan.' : 'No errors recorded.'}</p>}
      <ul className="grid gap-2">
        {errors?.map(item => (
          <li key={item.key} className="border-b border-current/10 pb-2 text-xs [overflow-wrap:anywhere]">
            <p className="font-semibold">{item.message}</p>
            <p className="text-[color:var(--ui-muted)]">
              {item.app === 'pakhub' ? 'Wawasan✘Order' : 'Wawasan Hub'} {item.version} · {item.device} · {item.screen} · {item.count}× · {new Date(item.lastSeen).toLocaleString(bm ? 'ms-MY' : 'en-MY')}
            </p>
          </li>
        ))}
      </ul>
    </Fold>
  );
}

const Fold = ({ title, children, onOpen }: { title: string; children: React.ReactNode; onOpen?: () => void }) => (
  <details className="group border-t border-[var(--ui-border)]" onToggle={(event) => { if (event.currentTarget.open) onOpen?.(); }}>
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
      {title}
      <ChevronDown className="size-4 text-[color:var(--ui-muted)] transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
    </summary>
    <div className="pb-4">{children}</div>
  </details>
);

interface QueueMetric { count: number; truncated: boolean; oldestObservedAgeMs: number | null; ageComplete: boolean }
interface FailedBookingJob { id: string; orderId: string; kind: string; attempts: number }

function QueueDiagnostics({ authHeaders, onUnauthorized }: {
  authHeaders: () => HeadersInit;
  onUnauthorized: (response: Response) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [metrics, setMetrics] = useState<Record<string, Record<string, QueueMetric>> | null>(null);
  const [jobs, setJobs] = useState<FailedBookingJob[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState('');
  const [reason, setReason] = useState('');
  const [reconciled, setReconciled] = useState(false);
  const lock = useRef(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const load = async (signal: AbortSignal) => {
    const [counts, failed] = await Promise.all([
      fetch(getApiUrl('/api/diagnostics/queues'), { headers: authHeaders(), signal }),
      fetch(getApiUrl('/api/diagnostics/booking-jobs/failed'), { headers: authHeaders(), signal }),
    ]);
    for (const response of [counts, failed]) {
      if (!response.ok) {
        await onUnauthorized(response);
        throw new Error('Queue data unavailable');
      }
    }
    const a = await counts.json();
    const b = await failed.json();
    if (!a.queues || !Array.isArray(b.jobs)) throw new Error('Invalid queue response');
    if (signal.aborted) return;
    setMetrics(a.queues);
    setJobs(b.jobs);
    setTruncated(Boolean(b.truncated));
  };
  const run = async (retry: boolean) => {
    if (lock.current) return;
    lock.current = true;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage('');
    let queued = false;
    try {
      if (retry) {
        const response = await fetch(getApiUrl(`/api/diagnostics/booking-jobs/${encodeURIComponent(selected)}/retry`), {
          method: 'POST', headers: authHeaders(), signal: controller.signal,
          body: JSON.stringify({ reason: reason.trim(), reconciled }),
        });
        if (!response.ok) {
          await onUnauthorized(response);
          throw new Error('Retry rejected');
        }
        queued = true;
        setSelected('');
        setReason('');
        setReconciled(false);
      }
      await load(controller.signal);
      if (!controller.signal.aborted && queued) setMessage(t('ops_retry_queued'));
    } catch {
      if (!controller.signal.aborted) {
        setMetrics(null);
        setJobs([]);
        setSelected('');
        setReason('');
        setReconciled(false);
        setMessage(t(queued ? 'ops_retry_refresh_error' : 'ops_queue_error'));
      }
    } finally {
      lock.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return (
    <Fold title={t('ops_queue_title')}>
      <div className="grid gap-3">
      <Button variant="outline" size="compact" className="justify-self-start" onClick={() => void run(false)} disabled={busy}>{t('ops_queue_check')}</Button>
      <p className="text-xs text-muted-foreground">{t('ops_queue_note')}</p>
      {busy && <p role="status">{t('loading')}</p>}
      {message && <p role="status">{message}</p>}
      {metrics && Object.entries(metrics).map(([group, states]) => (
        <div key={group} className="space-y-1">
          <h4 className="font-semibold">{t('ops_' + group)}</h4>
          {Object.entries(states).map(([status, metric]) => (
            <p key={status} className="text-xs">{t('ops_' + status)}: {metric.count}{metric.truncated ? '+' : ''}{metric.oldestObservedAgeMs !== null && (
              <> · {t(metric.ageComplete ? 'ops_oldest' : 'ops_observed_age')}: {Math.floor(metric.oldestObservedAgeMs / 60_000)} {t('ops_minutes')}</>
            )}</p>
          ))}
        </div>
      ))}
      {metrics && (
        <div className="space-y-2 border-t border-current/10 pt-2.5">
          <h4 className="font-semibold">{t('ops_failed_jobs')}</h4>
          {!jobs.length && <p>{t('ops_no_failed_jobs')}</p>}
          {truncated && <p>{t('ops_job_limit')}</p>}
          {jobs.map(job => (
            <div key={job.id} className="space-y-1.5 border-b border-current/10 pb-2">
              <p className="text-xs break-all">{t('ops_' + job.kind)} · {job.orderId} · {t('ops_attempts')}: {job.attempts}</p>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => { setSelected(job.id); setReason(''); setReconciled(false); }}>{t('ops_review_retry')}</Button>
              {selected === job.id && (
                <div className="space-y-1.5">
                  <Label htmlFor="ops-retry-reason">{t('ops_reason')}</Label>
                  <Input id="ops-retry-reason" value={reason} maxLength={500} onChange={event => setReason(event.target.value)} disabled={busy} />
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" checked={reconciled} onChange={event => setReconciled(event.target.checked)} disabled={busy} />
                    {t('ops_reconcile')}
                  </label>
                  <Button variant="outline" disabled={busy || !reconciled || !reason.trim()} onClick={() => void run(true)}>{t('ops_retry')}</Button>
                  <Button variant="ghost" disabled={busy} onClick={() => setSelected('')}>{t('cancel')}</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      </div>
    </Fold>
  );
}

export function AdminDiagnosticsTab({ authHeaders, onUnauthorized, erudaEnabled, toggleEruda, onOpenConsole }: AdminDiagnosticsTabProps) {
  const { language } = useLanguage();
  const { notificationsEnabled } = useSettings();
  const { toast } = useToast();
  const bm = language === 'bm';
  const text = (en: string, ms: string) => (bm ? ms : en);
  const [server, setServer] = useState<HealthRow[]>([]);
  const [phone, setPhone] = useState<HealthRow[]>([]);
  const [running, setRunning] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [sending, setSending] = useState<'email' | 'push' | null>(null);
  const native = Capacitor.isNativePlatform();

  // The callbacks are rebuilt on every render of Settings; the check must not restart with them.
  const latest = useRef({ authHeaders, onUnauthorized, notificationsEnabled });
  useEffect(() => { latest.current = { authHeaders, onUnauthorized, notificationsEnabled }; });
  const run = useCallback(async () => {
    setRunning(true);
    setUnreachable(false);
    const fromPhone = runPhoneChecks(latest.current.notificationsEnabled).then(setPhone);
    try {
      const response = await fetch(getApiUrl('/api/diagnostics/health'), { headers: latest.current.authHeaders() });
      if (!(await latest.current.onUnauthorized(response))) {
        const data = response.ok ? await response.json() : null;
        if (!Array.isArray(data?.checks)) throw new Error('No checks in the answer');
        setServer(data.checks);
      }
    } catch {
      setServer([]);
      setUnreachable(true);
    }
    await fromPhone;
    setRunning(false);
  }, []);
  useEffect(() => { void run(); }, [run]);

  const send = async (kind: 'email' | 'push') => {
    setSending(kind);
    try {
      const response = await fetch(getApiUrl(kind === 'email' ? '/api/diagnostics/email' : '/api/admin/send-test-push'), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(kind === 'email' ? {} : {
          target: 'token',
          token: localStorage.getItem('wawasan_fcm_token') || '',
          title: 'Ujian Wawasan',
          body: text('Notifications reach this phone.', 'Notifikasi sampai ke telefon ini.'),
        }),
      });
      if (await onUnauthorized(response)) return;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || String(response.status));
      toast({
        title: kind === 'email' ? text('Test email sent', 'E-mel ujian dihantar') : text('Test notification sent', 'Notifikasi ujian dihantar'),
        description: kind === 'email' ? data.to : text('It should appear on this phone.', 'Ia patut muncul pada telefon ini.'),
        variant: 'success',
      });
    } catch (error) {
      toast({ title: text('Not sent', 'Tidak dihantar'), description: error instanceof Error ? error.message : '', variant: 'error' });
    } finally {
      setSending(null);
    }
  };

  const problems = [...server, ...phone].filter(row => !row.ok).length + (unreachable ? 1 : 0);

  return (
    <div className="grid gap-3 py-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">{text('System health', 'Kesihatan sistem')}</h3>
          <p role="status" className={cn('text-xs', !running && problems ? 'text-[var(--ui-danger-text)]' : 'text-[color:var(--ui-muted)]')}>
            {running ? text('Checking…', 'Menyemak…') : problems ? text(`${problems} to fix`, `${problems} perlu dibaiki`) : text('All OK', 'Semua OK')}
          </p>
        </div>
        <Button size="compact" onClick={() => void run()} disabled={running}>
          {running && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {text('Test everything', 'Uji semua')}
        </Button>
      </div>

      {unreachable && <p className="text-xs text-[var(--ui-danger-text)]">{text('The server checks could not be read.', 'Semakan server tak dapat dibaca.')}</p>}
      <CheckList bm={bm} title="Server" rows={server} />
      <CheckList bm={bm} title={text('This phone', 'Telefon ini')} rows={phone} />

      <div className="grid gap-2">
        <Button variant="outline" size="compact" isLoading={sending === 'email'} disabled={sending !== null} onClick={() => void send('email')}>
          {text('Send me a test email', 'Hantar e-mel ujian kepada saya')}
        </Button>
        {native && (
          <Button variant="outline" size="compact" isLoading={sending === 'push'} disabled={sending !== null} onClick={() => void send('push')}>
            {text('Send this phone a test notification', 'Hantar notifikasi ujian ke telefon ini')}
          </Button>
        )}
      </div>

      <div className="border-b border-[var(--ui-border)]">
        <QueueDiagnostics authHeaders={authHeaders} onUnauthorized={onUnauthorized} />
        <AppErrors authHeaders={authHeaders} onUnauthorized={onUnauthorized} bm={bm} />
        <UserReports authHeaders={authHeaders} onUnauthorized={onUnauthorized} />
        <button type="button" onClick={onOpenConsole}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 border-t border-[var(--ui-border)] text-left text-sm font-semibold">
          {text('Diagnostics console', 'Konsol diagnostik')}
          <ChevronRight className="size-4 text-[color:var(--ui-muted)]" aria-hidden="true" />
        </button>
        <label htmlFor="eruda-switch" className="flex min-h-12 cursor-pointer items-center justify-between gap-3 border-t border-[var(--ui-border)] text-sm font-semibold">
          {text('Developer console (Eruda)', 'Konsol pembangun (Eruda)')}
          <Switch id="eruda-switch" size="lg" checked={erudaEnabled} onCheckedChange={toggleEruda} />
        </label>
      </div>
    </div>
  );
}
