/** "Run diagnostics" for anyone signed in: the results, a count, and whether the admin has the report. */
import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLanguage } from '@/context/LanguageContext';
import { useSettings } from '@/context/SettingsContext';
import { runSelfTest, SELF_TEST_IDS, type SelfTestResult, type SelfTestStatus } from '@/lib/selfTest';
import { buildReport, flushPendingReports, submitReport, type Delivery } from '@/services/diagnosticReportService';
import { cn } from '@/lib/utils';
import { codeText, STATUS_LOOK } from './selfTestLook';

const ORDER: SelfTestStatus[] = ['fail', 'warning', 'pass', 'not_tested'];

export function SelfTestDialog({ user, open, onOpenChange }: { user: User; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLanguage();
  const { notificationsEnabled } = useSettings();
  const [results, setResults] = useState<SelfTestResult[]>([]);
  const [running, setRunning] = useState(false);
  const [delivery, setDelivery] = useState<Delivery | 'sending' | null>(null);
  const lock = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const run = async () => {
    if (lock.current) return;
    lock.current = true;
    setRunning(true);
    setResults([]);
    setDelivery(null);
    try {
      const done = await runSelfTest(user, notificationsEnabled, result => {
        if (alive.current) setResults(seen => [...seen, result]);
      });
      if (!alive.current) return;
      setRunning(false);
      setDelivery('sending');
      const outcome = await submitReport(user.uid, await buildReport(done));
      if (alive.current) setDelivery(outcome);
    } finally {
      lock.current = false;
      if (alive.current) setRunning(false);
    }
  };

  const resend = async () => {
    setDelivery('sending');
    const outcome = await flushPendingReports();
    if (alive.current) setDelivery(outcome ?? 'delivered');
  };

  const listed = SELF_TEST_IDS.map(id => results.find(result => result.id === id)).filter((result): result is SelfTestResult => Boolean(result));
  const finished = !running && listed.length === SELF_TEST_IDS.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('diag_title')}</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">{t('diag_disclosure')}</DialogDescription>
        </DialogHeader>

        <Button onClick={() => void run()} disabled={running || delivery === 'sending'}>
          {running && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {running ? t('diag_running') : t('diag_run')}
        </Button>

        {finished && (
          <p role="status" className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
            {ORDER.map(status => {
              const count = listed.filter(result => result.status === status).length;
              return count ? <span key={status} className={STATUS_LOOK[status].tone}>{count} {t(STATUS_LOOK[status].key)}</span> : null;
            })}
          </p>
        )}

        {delivery && (
          <div role="status" className="text-xs">
            <p className={delivery === 'delivered' ? 'text-[var(--ui-success)]' : delivery === 'sending' ? 'text-[color:var(--ui-muted)]' : 'text-[var(--ui-danger-text)] dark:text-[var(--ui-danger)]'}>
              {t(delivery === 'sending' ? 'diag_sending' : `diag_${delivery}`)}
            </p>
            {delivery === 'pending' && (
              <Button variant="outline" size="compact" className="mt-2" onClick={() => void resend()}>{t('diag_resend')}</Button>
            )}
          </div>
        )}

        {listed.length > 0 && (
          <ul>
            {listed.map(result => {
              const look = STATUS_LOOK[result.status];
              const Icon = look.icon;
              return (
                <li key={result.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-[var(--ui-border)] py-2.5">
                  <Icon className={cn('size-5', look.tone)} aria-hidden="true" />
                  <span className="text-sm font-semibold">{t(`diag_${result.id}`)}</span>
                  <span className={cn('text-xs font-semibold', look.tone)}>{t(look.key)}</span>
                  {result.error && result.status !== 'pass' && (
                    <span className="col-start-2 col-span-2 text-xs text-[color:var(--ui-muted)] [overflow-wrap:anywhere]">{codeText(result.error, t)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
