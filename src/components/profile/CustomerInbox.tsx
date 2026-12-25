import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bell, MessageCircle } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useCustomerInbox } from '@/hooks/ui/useCustomerInbox';
import { getCustomerBookingPath } from '@/lib/appEntryRoutes';
import { launchWhatsApp } from '@/lib/nativeService';
import { orderReply } from '@/lib/orderMessages';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

/**
 * A bell with the number of new messages; it opens the list. It stands in the heading of the bookings and
 * takes no height of its own, so news never pushes a booking's buttons under the bottom bar of a small phone.
 */
export function CustomerInbox() {
  const { language, t } = useLanguage();
  const { messages, unread, state, reload, markRead } = useCustomerInbox();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.has('inbox');
  const [open, setOpen] = useState(requested);

  // A tapped notification of the restaurant's own words leads here.
  useEffect(() => {
    if (!requested) return;
    setOpen(true);
    setSearchParams((previous) => { const next = new URLSearchParams(previous); next.delete('inbox'); return next; }, { replace: true });
  }, [requested, setSearchParams]);
  // Also what arrives, or finishes loading, while the list is open.
  useEffect(() => { if (open && unread > 0) void markRead(); }, [open, unread, markRead]);

  const when = (at: string) => new Intl.DateTimeFormat(language === 'bm' ? 'ms-MY' : 'en-MY', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur',
  }).format(new Date(at));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative -my-3 size-11 shrink-0 text-[var(--ui-action-text)]"
          aria-label={`${t('inbox_title')}${unread > 0 ? ` (${unread} ${t('inbox_unread')})` : ''}`}
        >
          <Bell className="size-5" aria-hidden="true" />
          {unread > 0 && (
            <span aria-hidden="true" className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-xs font-bold text-destructive-foreground">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('inbox_title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('inbox_description')}</DialogDescription>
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
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">{message.body}</p>
                <div className="flex flex-wrap items-center gap-x-4">
                {message.status === 'message' && (
                  <Button type="button" variant="outline" className="my-2 min-h-11" onClick={() => void launchWhatsApp(orderReply(message.orderNo, language))}>
                    <MessageCircle className="size-4" aria-hidden="true" /> {t('inbox_reply_whatsapp')}
                  </Button>
                )}
                <Link
                  to={getCustomerBookingPath(message.orderId)}
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--ui-action-text)] underline-offset-4 hover:underline"
                >
                  {t('inbox_open_order')}
                </Link>
                </div>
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
