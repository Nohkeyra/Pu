import React, { useState, useRef, useEffect } from 'react';
import { getApiUrl } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { 
  Database, Calendar, FileText, Smartphone, Mail, Bell, Activity, 
  Terminal, ShieldCheck, AlertTriangle, Loader2, Play, Settings, Image
} from 'lucide-react';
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

const getStatusColor = (status: string) => {
  switch (status) {
    case 'pass': return 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
    case 'fail': return 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20';
    case 'running': return 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20';
    default: return 'text-stone-500 dark:text-stone-400 bg-stone-100 dark:bg-white/5 border-stone-200 dark:border-white/10';
  }
};

const getStatusIcon = (status: string) => {
  switch (status) {
    case 'pass': return <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />;
    case 'fail': return <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400" />;
    case 'running': return <Loader2 className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-spin" />;
    default: return <Activity className="w-5 h-5 text-stone-400" />;
  }
};

const DiagCard = ({
  icon: Icon,
  title,
  description,
  state,
  onRun
}: {
  icon: React.ElementType,
  title: string,
  description: string,
  state: DiagState,
  onRun: () => void
}) => (
  <div className="bg-white dark:bg-card border border-stone-200/60 dark:border-white/10 rounded-2xl p-5 shadow-sm transition-all hover:shadow-md group">
    <div className="flex items-start justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className={cn(
          "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors",
          getStatusColor(state.status)
        )}>
          {getStatusIcon(state.status)}
        </div>
        <div>
          <h3 className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Icon className="w-4 h-4 text-stone-500" />
            {title}
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{description}</p>
        </div>
      </div>
      <Button 
        variant="outline" 
        size="sm"
        onClick={onRun}
        disabled={state.status === 'running'}
        className="shrink-0 rounded-xl h-8 text-xs font-semibold px-3"
      >
        {state.status === 'running' ? 'Running...' : 'Test'}
      </Button>
    </div>
    
    {(state.message || state.projectId || state.authStatus) && (
      <div className={cn(
        "mt-4 p-3 rounded-xl text-xs font-mono break-all",
        state.status === 'fail' ? "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300" :
        state.status === 'pass' ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" :
        "bg-stone-50 dark:bg-white/5 text-stone-600 dark:text-stone-300"
      )}>
        {state.projectId && <div>Project ID: {state.projectId}</div>}
        {state.authStatus && <div>Auth: {state.authStatus}</div>}
        {state.message && <div>Output: {state.message}</div>}
      </div>
    )}
  </div>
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
    <section className="bg-white dark:bg-card border border-current/10 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{t('ops_queue_title')}</h3>
        <Button variant="outline" onClick={() => void run(false)} disabled={busy}>{t('ops_queue_check')}</Button>
      </div>
      <p className="text-sm">{t('ops_queue_note')}</p>
      {busy && <p role="status">{t('loading')}</p>}
      {message && <p role="status">{message}</p>}
      {metrics && Object.entries(metrics).map(([group, states]) => (
        <div key={group} className="space-y-1">
          <h4 className="font-semibold">{t('ops_' + group)}</h4>
          {Object.entries(states).map(([status, metric]) => (
            <p key={status} className="text-sm">{t('ops_' + status)}: {metric.count}{metric.truncated ? '+' : ''}{metric.oldestObservedAgeMs !== null && (
              <> · {t(metric.ageComplete ? 'ops_oldest' : 'ops_observed_age')}: {Math.floor(metric.oldestObservedAgeMs / 60_000)} {t('ops_minutes')}</>
            )}</p>
          ))}
        </div>
      ))}
      {metrics && (
        <div className="space-y-2 border-t border-current/10 pt-3">
          <h4 className="font-semibold">{t('ops_failed_jobs')}</h4>
          {!jobs.length && <p>{t('ops_no_failed_jobs')}</p>}
          {truncated && <p>{t('ops_job_limit')}</p>}
          {jobs.map(job => (
            <div key={job.id} className="space-y-2 border-b border-current/10 pb-2">
              <p className="text-sm break-all">{t('ops_' + job.kind)} · {job.orderId} · {t('ops_attempts')}: {job.attempts}</p>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => { setSelected(job.id); setReason(''); setReconciled(false); }}>{t('ops_review_retry')}</Button>
              {selected === job.id && (
                <div className="space-y-2">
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
    </section>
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
  testPushTitle = '🔔 Ujian Notifikasi FCM / FCM Test Push',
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
  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-gradient-to-r from-stone-900 to-stone-800 dark:from-stone-900 dark:to-stone-950 p-6 rounded-3xl shadow-lg border border-stone-800">
        <div>
          <h2 className="text-2xl font-black text-white flex items-center gap-2">
            <Terminal className="w-6 h-6 text-emerald-400" />
            System Health
          </h2>
          <p className="text-stone-400 text-sm font-medium mt-1">
            Run diagnostic checks to verify system integrations and capabilities.
          </p>
        </div>
        <Button 
          onClick={runAllDiagnostics}
          className="bg-emerald-500 hover:bg-emerald-600 text-white border-0 shadow-emerald-500/20 shadow-lg rounded-xl font-bold px-6 h-11 shrink-0 w-full sm:w-auto flex items-center gap-2"
        >
          <Play className="w-4 h-4 fill-current" />
          Run All Checks
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <DiagCard 
          icon={Database}
          title="Firebase & Firestore"
          description="Checks connection and write permissions to the Firestore database."
          state={diagFirebase}
          onRun={runFirebaseDiag}
        />
        <DiagCard 
          icon={Bell}
          title="FCM Push Messaging"
          description="Verifies Firebase Cloud Messaging channels and admin push pipeline."
          state={diagFcm || { status: 'idle' }}
          onRun={runFcmDiag || runFirebaseDiag}
        />
        <DiagCard 
          icon={Calendar}
          title="Google Calendar API"
          description="Verifies the OAuth integration and calendar access."
          state={diagCalendar}
          onRun={runCalendarDiag}
        />
        <DiagCard 
          icon={FileText}
          title="PDF Engine"
          description="Tests the jsPDF generation pipeline."
          state={diagPdf}
          onRun={runPdfDiag}
        />
        <DiagCard 
          icon={Smartphone}
          title="Native Capabilities"
          description="Checks Capacitor plugins (Filesystem, Share, Network) for mobile."
          state={diagNative}
          onRun={runNativeDiag}
        />
        <DiagCard 
          icon={Image}
          title="Brand Image Delivery"
          description="Checks the local brand image is served as an image. External proxy repair is not covered."
          state={diagImage}
          onRun={runImageDiag}
        />
      </div>

      {queueAuthHeaders && onQueueUnauthorized && <QueueDiagnostics authHeaders={queueAuthHeaders} onUnauthorized={onQueueUnauthorized} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {/* SMTP Test Card */}
        <div className="bg-white dark:bg-card border border-stone-200/60 dark:border-white/10 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
              <Mail className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 className="font-bold text-stone-900 dark:text-stone-100">SMTP Email Delivery</h3>
              <p className="text-xs text-stone-500">Test outbound email configuration</p>
            </div>
          </div>
          
          <form onSubmit={runSendTestEmail} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-stone-700 dark:text-stone-300">Test Email Address</Label>
              <Input
                type="email"
                required
                placeholder="admin@example.com"
                value={testEmailAddress}
                onChange={(e) => setTestEmailAddress(e.target.value)}
                className="bg-stone-50 dark:bg-background/50 border-stone-200 dark:border-white/10"
              />
            </div>
            <Button 
              type="submit" 
              disabled={isSendingTestEmail || !testEmailAddress}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white rounded-xl h-10 font-bold shadow-blue-500/20 shadow-lg"
            >
              {isSendingTestEmail ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Mail className="w-4 h-4 mr-2" />}
              Send Test Invoice
            </Button>
            
            {diagEmail.status !== 'idle' && (
              <div className={cn(
                "p-3 rounded-xl text-xs font-mono mt-3",
                diagEmail.status === 'pass' ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" :
                diagEmail.status === 'fail' ? "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300" :
                "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300"
              )}>
                {diagEmail.message || (diagEmail.status === 'running' ? 'Sending email...' : '')}
              </div>
            )}
          </form>
        </div>

        {/* FCM Push Notification Test Card */}
        <div className="bg-white dark:bg-card border border-stone-200/60 dark:border-white/10 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center">
              <Bell className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h3 className="font-bold text-stone-900 dark:text-stone-100">FCM Push Notification Test</h3>
              <p className="text-xs text-stone-500">Broadcast test push to 'new_orders' topic</p>
            </div>
          </div>
          
          <form onSubmit={runSendTestPush || ((e) => e.preventDefault())} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-stone-700 dark:text-stone-300">Push Notification Title</Label>
              <Input
                type="text"
                required
                value={testPushTitle}
                onChange={(e) => setTestPushTitle && setTestPushTitle(e.target.value)}
                className="bg-stone-50 dark:bg-background/50 border-stone-200 dark:border-white/10"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold text-stone-700 dark:text-stone-300">Push Message Body</Label>
              <Input
                type="text"
                required
                value={testPushBody}
                onChange={(e) => setTestPushBody && setTestPushBody(e.target.value)}
                className="bg-stone-50 dark:bg-background/50 border-stone-200 dark:border-white/10"
              />
            </div>
            <Button 
              type="submit" 
              disabled={isSendingTestPush || !runSendTestPush}
              className="w-full bg-amber-600 hover:bg-amber-700 text-white rounded-xl h-10 font-bold shadow-amber-500/20 shadow-lg"
            >
              {isSendingTestPush ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Bell className="w-4 h-4 mr-2" />}
              Send Test Push to 'new_orders' Topic
            </Button>
          </form>
        </div>

        <div className="bg-white dark:bg-card border border-stone-200/60 dark:border-white/10 rounded-2xl p-6 shadow-sm lg:col-span-2">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 flex items-center justify-center">
              <Settings className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <h3 className="font-bold text-stone-900 dark:text-stone-100">Developer Tools</h3>
              <p className="text-xs text-stone-500">Advanced settings for debugging</p>
            </div>
          </div>
          
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 rounded-xl border border-stone-200/60 dark:border-white/10 bg-stone-50 dark:bg-white/5">
              <div className="space-y-0.5">
                <Label className="text-sm font-bold text-stone-900 dark:text-stone-100 cursor-pointer">
                  Eruda Console
                </Label>
                <p className="text-xs text-stone-500">
                  Enable mobile developer console overlay for debugging Capacitor WebView.
                </p>
              </div>
              <Switch 
                checked={erudaEnabled} 
                onCheckedChange={toggleEruda}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

