import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useCustomerInbox } from '@/hooks/ui/useCustomerInbox';
import { getCustomerBookingPath } from '@/lib/appEntryRoutes';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

/**
 * One row that shows the latest message and opens the list. With `quiet` it shows up only while something is unread.
 * Around `children` (the bookings) it stands above them only when there is news, so that on a small phone
 * the first booking and its buttons stay above the bottom bar.
 */
export function CustomerInbox({ quiet = false, children }: { quiet?: boolean; children?: ReactNode }) {
  const { language, t } = useLanguage();
  const { messages, unread, state, reload, markRead } = useCustomerInbox();
  const [open, setOpen] = useState(false);
  if (quiet && unread === 0 && !open) return null;

  const when = (at: string) => new Intl.DateTimeFormat(language === 'bm' ? 'ms-MY' : 'en-MY', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur',
  }).format(new Date(at));

  // The marks of this load, not the count: opening the list must not move the row under the finger.
  const hasNews = quiet || messages.some((message) => message.unread);
  const row = (
    <DialogTrigger asChild>
      <button
        type="button"
        className={cn(
          'flex min-h-14 w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left text-foreground',
          children && (hasNews ? 'mb-4' : 'mt-4'),
        )}
      >
        <Bell className="size-5 shrink-0 text-[var(--ui-action-text)]" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">
            {t('inbox_title')}{unread > 0 ? ` (${unread} ${t('inbox_unread')})` : ''}
          </span>
          {messages[0] && <span className="block truncate text-sm text-muted-foreground">{messages[0].title}</span>}
        </span>
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </button>
    </DialogTrigger>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) void markRead(); }}>
      {hasNews && row}
      {children}
      {!hasNews && row}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('inbox_title')}</DialogTitle>
          <DialogDescription>{t('inbox_description')}</DialogDescription>
        </DialogHeader>
        {messages.length > 0 ? (
          <ul className="divide-y divide-border">
            {messages.map((message) => (
              <li key={message.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-bold text-foreground">
                    {message.title}
                    {message.unread && <span className="ml-2 text-xs font-semibold text-[var(--ui-action-text)]">{t('inbox_unread')}</span>}
                  </h3>
                  <time dateTime={message.at} className="shrink-0 text-xs text-muted-foreground">{when(message.at)}</time>
                </div>
                <p className="mt-1 text-sm text-foreground">{message.body}</p>
                <Link
                  to={getCustomerBookingPath(message.orderId)}
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--ui-action-text)] underline-offset-4 hover:underline"
                >
                  {t('inbox_open_order')}
                </Link>
              </li>
            ))}
          </ul>
        ) : state === 'failed' ? (
          <div role="alert" className="grid justify-items-start gap-3 text-sm text-foreground">
            <p>{t('inbox_failed')}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void reload()}>{t('customer_bookings_retry')}</Button>
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">{t(state === 'loading' ? 'inbox_loading' : 'inbox_empty')}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
