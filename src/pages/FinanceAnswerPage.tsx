import { useCallback, useEffect, useRef, useState } from 'react';
import { BadgeCheck, Ban, LinkIcon, Loader2, WifiOff } from 'lucide-react';
import BrandLogo from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';
import { getApiUrl } from '@/lib/api';
import { readFinanceLink } from '@/lib/financeEmailApproval';

type View =
  | { state: 'open' | 'accepted' | 'declined'; email: string; company: string; requester: string }
  | { state: 'closed' | 'failed' | 'loading' };

async function post(path: 'view' | 'answer', body: object, signal?: AbortSignal): Promise<View> {
  try {
    const response = await fetch(getApiUrl(`/api/finance-email/${path}`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
    });
    const data = await response.json();
    return response.ok && ['open', 'accepted', 'declined', 'closed'].includes(data?.state) ? data : { state: 'failed' };
  } catch {
    return { state: 'failed' };
  }
}

/**
 * The page behind the link in the finance office's e-mail: who asks, for which company, and two
 * buttons. No account and no app around it. Opening it answers nothing.
 */
export default function FinanceAnswerPage() {
  const { t } = useLanguage();
  const [token] = useState(() => readFinanceLink(window.location.hash).token);
  const [view, setView] = useState<View>({ state: 'loading' });
  const [answering, setAnswering] = useState<'accept' | 'decline' | null>(null);
  const [isFailedAnswer, setIsFailedAnswer] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    const next = await post('view', { token }, signal);
    if (!signal?.aborted) setView(next);
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const answer = async (accept: boolean) => {
    setAnswering(accept ? 'accept' : 'decline');
    setIsFailedAnswer(false);
    const next = await post('answer', { token, accept });
    setAnswering(null);
    // What was on the screen stays when the answer did not arrive.
    if (next.state === 'failed') { setIsFailedAnswer(true); return; }
    setView(next);
    title.current?.focus();
  };

  const retry = (
    <Button type="button" variant="outline" onClick={() => { setView({ state: 'loading' }); void load(); }}>{t('finance_page_retry')}</Button>
  );

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-background px-4 py-8 text-foreground">
      <div className="w-full max-w-md rounded-2xl border border-[var(--ui-border)] bg-card p-6 shadow-sm sm:p-8" aria-busy={view.state === 'loading'}>
        <div className="mb-6 flex items-center gap-3">
          <BrandLogo className="h-12 w-12 shrink-0" />
          <p className="font-artistic text-xl leading-tight">Restoran Wawasan</p>
        </div>

        {view.state === 'loading' && (
          <p role="status" className="flex items-center gap-2 py-6 text-base text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {t('finance_page_loading')}
          </p>
        )}

        {view.state === 'open' && (
          <>
            <h1 ref={title} tabIndex={-1} className="text-2xl font-bold leading-snug outline-none">{t('finance_page_title')}</h1>
            <dl className="my-6 space-y-4 text-base">
              {([['finance_page_company', view.company], ['finance_page_who', view.requester], ['finance_page_email', view.email]] as const)
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-muted-foreground">{t(label)}</dt>
                    <dd className="break-words font-semibold [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ))}
            </dl>
            <div className="grid gap-3">
              <Button type="button" size="lg" disabled={Boolean(answering)} onClick={() => void answer(true)}>
                {answering === 'accept' && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                {t('finance_page_accept')}
              </Button>
              <Button type="button" size="lg" variant="ghost" disabled={Boolean(answering)} onClick={() => void answer(false)}>
                {answering === 'decline' && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                {t('finance_page_decline')}
              </Button>
            </div>
            {isFailedAnswer && <p role="alert" className="mt-4 text-center text-sm text-[var(--ui-danger)]">{t('finance_email_problem_unavailable')}</p>}
          </>
        )}

        {(view.state === 'accepted' || view.state === 'declined') && (
          <Outcome titleRef={title} icon={view.state === 'accepted' ? BadgeCheck : Ban} isGood={view.state === 'accepted'}
            heading={t(`finance_page_${view.state}`)} text={t(`finance_page_${view.state}_text`)} detail={view.email} />
        )}
        {view.state === 'closed' && (
          <Outcome titleRef={title} icon={LinkIcon} heading={t('finance_page_closed')} text={t('finance_page_closed_text')} />
        )}
        {view.state === 'failed' && (
          <>
            <Outcome titleRef={title} icon={WifiOff} heading={t('finance_page_failed')} text="" />
            <div className="mt-5">{retry}</div>
          </>
        )}
      </div>
    </main>
  );
}

function Outcome({ titleRef, icon: Icon, isGood, heading, text, detail }: {
  titleRef: React.RefObject<HTMLHeadingElement | null>; icon: typeof BadgeCheck; isGood?: boolean; heading: string; text: string; detail?: string;
}) {
  return (
    <div role="status">
      <Icon className={isGood ? 'mb-4 h-12 w-12 text-[var(--ui-confirmed)]' : 'mb-4 h-10 w-10 text-muted-foreground'} aria-hidden />
      <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-bold leading-snug outline-none">{heading}</h1>
      {text && <p className="mt-2 text-base text-muted-foreground">{text}</p>}
      {detail && <p className="mt-1 text-base font-semibold [overflow-wrap:anywhere]">{detail}</p>}
    </div>
  );
}
