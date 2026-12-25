import React, { useState, useRef, useEffect } from 'react';
import { getApiUrl } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { AlertTriangle, ChevronDown, Circle, CircleCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface DiagState {
  status: 'idle' | 'running' | 'pass' | 'fail';
  projectId?: string;
  authStatus?: string;
  message?: string;
}

interface AdminDiagnosticsTabProps {
  queueAuthHeaders?: () => HeadersInit;
  onQueueUnauthorized?: (response: Response) => Promise<boolean>;
  diagFirebase: DiagState;
  diagFcm?: DiagState;
  diagCalendar: DiagState;
  diagPdf: DiagState;
  diagNative: DiagState;
  diagEmail: DiagState;
  diagImage: DiagState;
  diagTests: { id: string; status: 'idle' | 'running' | 'pass' | 'fail'; name: string }[];
  testEmailAddress: string;
  isSendingTestEmail: boolean;
  testPushTitle?: string;
  testPushBody?: string;
  isSendingTestPush?: boolean;
  erudaEnabled: boolean;
  runAllDiagnostics: () => void;
  runFirebaseDiag: () => void;
  runFcmDiag?: () => void;
  runCalendarDiag: () => void;
  runPdfDiag: () => void;
  runNativeDiag: () => void;
  runImageDiag: () => void;
  runSendTestEmail: (e: React.FormEvent) => void;
  runSendTestPush?: (e: React.FormEvent) => void;
  toggleEruda: () => void;
  setTestEmailAddress: (val: string) => void;
  setTestPushTitle?: (val: string) => void;
  setTestPushBody?: (val: string) => void;
  setDiagTests: React.Dispatch<React.SetStateAction<{ id: string; status: 'idle' | 'running' | 'pass' | 'fail'; name: string }[]>>;
}

const StatusIcon = ({ status }: { status: DiagState['status'] }) => {
  if (status === 'pass') return <CircleCheck className="size-5 text-[var(--ui-success)]" aria-hidden="true" />;
  if (status === 'fail') return <AlertTriangle className="size-5 text-[var(--ui-danger)]" aria-hidden="true" />;
  if (status === 'running') return <Loader2 className="size-5 animate-spin text-[var(--ui-action-text)] motion-reduce:animate-none" aria-hidden="true" />;
  return <Circle className="size-5 text-[color:var(--ui-muted)]" aria-hidden="true" />;
};

/** One service, one line. What the check answered shows under it only once it has run. */
function DiagRow({ title, state, onRun, bm }: { title: string; state: DiagState; onRun: () => void; bm: boolean }) {
  const detail = [state.projectId && `Project ID: ${state.projectId}`, state.authStatus && `Auth: ${state.authStatus}`, state.message]
    .filter(Boolean).join(' · ');
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-[var(--ui-border)] py-1 first:border-t-0">
      <StatusIcon status={state.status} />
      <span className="text-sm font-semibold">{title}</span>
      <Button variant="ghost" size="compact" onClick={onRun} disabled={state.status === 'running'}
        aria-label={`${bm ? 'Uji' : 'Test'} ${title}`} className="text-[var(--ui-action-text)] dark:text-[var(--ui-action-text)]">
        {bm ? 'Uji' : 'Test'}
      </Button>
      {detail && (
        <p role="status" className={cn('col-span-2 col-start-2 pb-2 text-xs leading-relaxed [overflow-wrap:anywhere]',
          state.status === 'fail' ? 'text-[var(--ui-danger-text)]' : 'text-[color:var(--ui-muted)]')}>
          {detail}
        </p>
      )}
    </li>
  );
}

const Fold = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <details className="group border-t border-[var(--ui-border)]">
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

export function AdminDiagnosticsTab({
  queueAuthHeaders,
  onQueueUnauthorized,
  diagFirebase,
  diagFcm,
  diagCalendar,
  diagPdf,
  diagNative,
  diagEmail,
  diagImage,
  testEmailAddress,
  isSendingTestEmail,
  testPushTitle = 'Ujian Notifikasi FCM / FCM Test Push',
  testPushBody = 'Notifikasi tolak berfungsi dengan cemerlang pada peranti anda!',
  isSendingTestPush = false,
  erudaEnabled,
  runAllDiagnostics,
  runFirebaseDiag,
  runFcmDiag,
  runCalendarDiag,
  runPdfDiag,
  runNativeDiag,
  runImageDiag,
  runSendTestEmail,
  runSendTestPush,
  toggleEruda,
  setTestEmailAddress,
  setTestPushTitle,
  setTestPushBody
}: AdminDiagnosticsTabProps) {
  const { language } = useLanguage();
  const bm = language === 'bm';
  const text = (en: string, ms: string) => (bm ? ms : en);
  const field = 'grid gap-1.5 text-sm font-semibold';

  return (
    <div className="grid gap-3 py-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{text('System health', 'Kesihatan sistem')}</h3>
        <Button size="compact" onClick={runAllDiagnostics}>{text('Test everything', 'Uji semua')}</Button>
      </div>

      <ul>
        <DiagRow bm={bm} title={text('Database (Firebase)', 'Pangkalan data (Firebase)')} state={diagFirebase} onRun={runFirebaseDiag} />
        <DiagRow bm={bm} title={text('Notifications', 'Notifikasi')} state={diagFcm || { status: 'idle' }} onRun={runFcmDiag || runFirebaseDiag} />
        <DiagRow bm={bm} title="Google Calendar" state={diagCalendar} onRun={runCalendarDiag} />
        <DiagRow bm={bm} title={text('Invoice PDF', 'PDF invois')} state={diagPdf} onRun={runPdfDiag} />
        <DiagRow bm={bm} title={text('Phone functions', 'Fungsi telefon')} state={diagNative} onRun={runNativeDiag} />
        <DiagRow bm={bm} title={text('Brand pictures', 'Gambar jenama')} state={diagImage} onRun={runImageDiag} />
      </ul>

      <div className="border-b border-[var(--ui-border)]">
        {queueAuthHeaders && onQueueUnauthorized && <QueueDiagnostics authHeaders={queueAuthHeaders} onUnauthorized={onQueueUnauthorized} />}

        <Fold title={text('Send a test email', 'Hantar e-mel ujian')}>
          <form onSubmit={runSendTestEmail} className="grid gap-3">
            <label className={field}>
              {text('Email address', 'Alamat e-mel')}
              <Input name="test-email" type="email" autoComplete="off" spellCheck={false} required placeholder="admin@example.com…"
                value={testEmailAddress} onChange={(e) => setTestEmailAddress(e.target.value)} />
            </label>
            <Button type="submit" variant="outline" isLoading={isSendingTestEmail} disabled={!testEmailAddress}>
              {text('Send a sample invoice', 'Hantar contoh invois')}
            </Button>
            {diagEmail.status !== 'idle' && (
              <p role="status" className={cn('text-xs [overflow-wrap:anywhere]',
                diagEmail.status === 'fail' ? 'text-[var(--ui-danger-text)]' : 'text-[color:var(--ui-muted)]')}>
                {diagEmail.message || (diagEmail.status === 'running' ? text('Sending…', 'Menghantar…') : '')}
              </p>
            )}
          </form>
        </Fold>

        <Fold title={text('Send a test notification', 'Hantar notifikasi ujian')}>
          <form onSubmit={runSendTestPush || ((e) => e.preventDefault())} className="grid gap-3">
            <label className={field}>
              {text('Title', 'Tajuk')}
              <Input name="test-push-title" autoComplete="off" required value={testPushTitle} onChange={(e) => setTestPushTitle && setTestPushTitle(e.target.value)} />
            </label>
            <label className={field}>
              {text('Message', 'Mesej')}
              <Input name="test-push-body" autoComplete="off" required value={testPushBody} onChange={(e) => setTestPushBody && setTestPushBody(e.target.value)} />
            </label>
            <Button type="submit" variant="outline" isLoading={isSendingTestPush} disabled={!runSendTestPush}>
              {text('Send to admin phones', 'Hantar ke telefon admin')}
            </Button>
          </form>
        </Fold>

        <label htmlFor="eruda-switch" className="flex min-h-12 cursor-pointer items-center justify-between gap-3 border-t border-[var(--ui-border)] text-sm font-semibold">
          {text('Developer console (Eruda)', 'Konsol pembangun (Eruda)')}
          <Switch id="eruda-switch" size="lg" checked={erudaEnabled} onCheckedChange={toggleEruda} />
        </label>
      </div>
    </div>
  );
}
