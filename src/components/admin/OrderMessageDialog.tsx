import { useState } from 'react';
import { ChevronDown, Loader2, MessageCircle, Send } from 'lucide-react';
import type { Order } from '@/types';
import { useLanguage } from '@/context/LanguageContext';
import { useOrderMessages, type SendProblem } from '@/hooks/admin/useOrderMessages';
import { isValidOrderMessage, ORDER_MESSAGE_MAX_LENGTH, type OrderMessage } from '@/lib/orderMessages';
import { launchWhatsApp } from '@/lib/nativeService';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  order: Order & { id: string };
  authHeaders: () => HeadersInit;
  onClose: () => void;
}

const problemKeys: Record<Exclude<SendProblem, 'no_account'>, string> = {
  uncertain: 'admin_message_uncertain',
  too_many: 'admin_message_too_many',
  refused: 'admin_message_refused',
};

/**
 * The restaurant's own words to the customer of one order: write, read them once more as the customer
 * will, then send. The customer answers on WhatsApp, so this is not a chat.
 */
export function OrderMessageDialog({ order, authHeaders, onClose }: Props) {
  const { t, language } = useLanguage();
  const { recipient, messages, failed, reload, text, write, send, sending } = useOrderMessages(order.id, authHeaders);
  const [checking, setChecking] = useState(false);
  const [sent, setSent] = useState<OrderMessage | null>(null);
  const [problem, setProblem] = useState<SendProblem | null>(null);

  const name = recipient?.name || order.name || recipient?.company || order.to || t('admin_message_customer');
  const phone = (order.contact || '').replace(/\D/g, '').replace(/^0/, '60');
  const when = (at: string) => new Intl.DateTimeFormat(language === 'bm' ? 'ms-MY' : 'en-MY', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur',
  }).format(new Date(at));

  const confirm = async () => {
    setProblem(null);
    const result = await send();
    if (result === null) return;
    if (typeof result === 'string') { setProblem(result); return; }
    setSent(result);
    setChecking(false);
  };

  const whatsapp = phone.length >= 9 && (
    <Button type="button" className="min-h-11" onClick={() => void launchWhatsApp({ phone })}>
      <MessageCircle className="size-4" aria-hidden="true" /> {t('admin_message_whatsapp')}
    </Button>
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !sending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(checking ? 'admin_message_check_title' : sent ? 'admin_message_done' : 'admin_message_title')}</DialogTitle>
          <DialogDescription>
            {t('admin_message_to')} <strong className="font-semibold text-foreground">{name}</strong>
          </DialogDescription>
        </DialogHeader>

        {failed ? (
          <div role="alert" className="grid justify-items-start gap-3 text-sm text-foreground">
            <p>{t('admin_message_load_failed')}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void reload()}>{t('customer_bookings_retry')}</Button>
          </div>
        ) : !recipient ? (
          <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p>
        ) : !recipient.hasAppAccount ? (
          <div role="status" className="grid justify-items-start gap-3 text-sm text-foreground">
            <p>{t('admin_message_no_account')}</p>
            {whatsapp}
          </div>
        ) : checking ? (
          <div className="grid gap-4">
            <blockquote className="whitespace-pre-wrap break-words rounded-2xl border border-border bg-[var(--color-surface-muted)] p-4 text-sm text-foreground">{text}</blockquote>
            <p className="text-sm text-muted-foreground">{t('admin_message_check_hint')}</p>
            {problem && problem !== 'no_account' && <p role="alert" className="text-sm font-semibold text-destructive">{t(problemKeys[problem])}</p>}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" className="min-h-11" disabled={sending} onClick={() => { setProblem(null); setChecking(false); }}>
                {t('admin_message_edit')}
              </Button>
              <Button type="button" className="min-h-11" disabled={sending} onClick={() => void confirm()}>
                {sending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                {t('admin_message_send')}
              </Button>
            </div>
          </div>
        ) : sent ? (
          <div className="grid gap-4">
            <p role="status" className="text-sm text-foreground">
              <span className="sr-only">{t('admin_message_done')}. </span>
              {t(`admin_message_state_${sent.notification}`)}
            </p>
            <div className="flex flex-wrap gap-2">
              {sent.notification !== 'sent' && whatsapp}
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setSent(null)}>{t('admin_message_another')}</Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); if (isValidOrderMessage(text)) setChecking(true); }}>
              <Label htmlFor="order-message">{t('admin_message_label')}</Label>
              <Textarea
                id="order-message"
                rows={4}
                maxLength={ORDER_MESSAGE_MAX_LENGTH}
                value={text}
                onChange={(event) => write(event.target.value)}
              />
              {text.length > ORDER_MESSAGE_MAX_LENGTH - 100 && (
                <p className="text-right text-xs tabular-nums text-muted-foreground">{text.length}/{ORDER_MESSAGE_MAX_LENGTH}</p>
              )}
              <Button type="submit" className="min-h-11" disabled={!isValidOrderMessage(text)}>{t('admin_message_next')}</Button>
            </form>
            {messages.length > 0 && (
              <details className="group border-t border-border">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm text-muted-foreground [&::-webkit-details-marker]:hidden">
                  {messages.length} {t(messages.length === 1 ? 'admin_message_history_one' : 'admin_message_history')}
                  <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <ul className="divide-y divide-border">
                  {messages.map((message) => (
                    <li key={message.id} className="py-3">
                      <p className="whitespace-pre-wrap break-words text-sm text-foreground">{message.text}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        <time dateTime={message.at}>{when(message.at)}</time> · {t(`admin_message_state_${message.notification}`)}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
