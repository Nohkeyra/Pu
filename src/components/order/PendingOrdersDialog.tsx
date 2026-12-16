import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, Send, Trash2, AlertTriangle, WifiOff } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import { submitOrderRequest } from '@/lib/orderSubmissionRequest';
import { triggerNotification, NotificationType } from '@/lib/haptics';
import {
  rehydrateQueueFromNative,
  getOrderSubmissionHeaders,
  removePendingOrder,
  type PendingOrder,
} from '@/lib/pendingOrdersQueue';

// F-OFFLINE (audit 2026-08-11): shown when connectivity returns and the
// queue (src/lib/pendingOrdersQueue.ts) is non-empty. Deliberately NOT
// auto-flushed — an order queued while offline may now be for a date/time
// that has already passed, so the customer reviews and confirms each one
// individually rather than the app silently re-submitting stale bookings.
interface PendingOrdersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type ItemStatus = 'idle' | 'sending' | 'sent' | 'failed';

function isEventInPast(orderPayload: Record<string, unknown>): boolean {
  const dateTime = orderPayload?.dateTime;
  if (typeof dateTime !== 'string') return false;
  const eventDate = new Date(dateTime);
  if (isNaN(eventDate.getTime())) return false;
  return eventDate.getTime() < Date.now();
}

export function PendingOrdersDialog({ open, onOpenChange }: PendingOrdersDialogProps) {
  const { language } = useLanguage();
  const { toast } = useToast();
  const tText = (en: string, bm: string) => (language === 'bm' ? bm : en);

  const [uid, setUid] = useState(() => auth.currentUser?.uid);
  const [items, setItems] = useState<PendingOrder[]>([]);
  const [loadStatus, setLoadStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const visibleItems = uid ? items.filter(item => item.orderPayload.userId === uid) : [];
  const [statusByKey, setStatusByKey] = useState<Record<string, ItemStatus>>({});

  useEffect(() => onAuthStateChanged(auth, user => setUid(user?.uid)), []);

  useEffect(() => {
    if (!open || !uid) return;
    let active = true;
    setItems([]);
    setStatusByKey({});
    setLoadStatus('loading');
    void rehydrateQueueFromNative().then(rows => {
      if (!active) return;
      setItems(rows);
      setLoadStatus('ready');
    }).catch(() => {
      if (active) setLoadStatus('error');
    });
    return () => { active = false; };
  }, [open, uid]);

  const handleSend = async (item: PendingOrder) => {
    setStatusByKey((prev) => ({ ...prev, [item.idempotencyKey]: 'sending' }));
    try {
      const headers = await getOrderSubmissionHeaders(item.orderPayload);
      await submitOrderRequest({ ...item.orderPayload, idempotencyKey: item.idempotencyKey }, headers);

      // Success — the server's idempotencyKey handling means this is safe
      // even if an earlier attempt had actually landed.
      if (auth.currentUser?.uid !== item.orderPayload.userId) return;
      await removePendingOrder(item.idempotencyKey);
      if (auth.currentUser?.uid !== item.orderPayload.userId) return;
      setItems((prev) => prev.filter((i) => i.idempotencyKey !== item.idempotencyKey));
      setStatusByKey((prev) => ({ ...prev, [item.idempotencyKey]: 'sent' }));
      triggerNotification(NotificationType.Success);
      toast({
        title: tText('Order Sent', 'Tempahan Dihantar'),
        description: tText(
          `Booking for ${String(item.orderPayload.to || '')} has been sent.`,
          `Tempahan untuk ${String(item.orderPayload.to || '')} telah dihantar.`
        ),
        variant: 'success',
      });
    } catch (err) {
      if (auth.currentUser?.uid !== item.orderPayload.userId) return;
      console.error('Failed to send queued order:', err);
      setStatusByKey((prev) => ({ ...prev, [item.idempotencyKey]: 'failed' }));
      triggerNotification(NotificationType.Error);
      toast({
        title: tText('Still Couldn\'t Send', 'Masih Gagal Dihantar'),
        description: err instanceof Error && err.message.includes('Verify your email')
          ? tText('Verify your email address before sending. The order stays saved.', 'Sahkan e-mel sebelum menghantar. Tempahan kekal disimpan.')
          : err instanceof Error && /Sign in|original account/.test(err.message)
            ? tText('Sign in to the original account before sending this saved order.', 'Log masuk ke akaun asal sebelum menghantar tempahan tersimpan.')
            : tText(
                'Connection may still be unstable. It will stay saved — try again shortly.',
                'Sambungan mungkin masih tidak stabil. Ia akan kekal disimpan — cuba lagi sebentar lagi.'
              ),
        variant: 'error',
      });
    }
  };

  const handleDiscard = async (item: PendingOrder) => {
    if (auth.currentUser?.uid !== item.orderPayload.userId) return;
    try {
      await removePendingOrder(item.idempotencyKey);
      if (auth.currentUser?.uid === item.orderPayload.userId) {
        setItems(prev => prev.filter(row => row.idempotencyKey !== item.idempotencyKey));
      }
    } catch {
      toast({ title: tText('Could not remove the saved order', 'Tempahan tersimpan gagal dibuang'), variant: 'error' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <WifiOff className="w-5 h-5 text-crisp-carrot" />
            {tText('Orders Waiting to Send', 'Tempahan Menunggu Dihantar')}
          </DialogTitle>
          <DialogDescription>
            {tText(
              'These orders couldn\'t be sent while you were offline. Review each one and choose to send or discard it.',
              'Tempahan ini tidak dapat dihantar semasa anda offline. Semak setiap satu dan pilih untuk hantar atau buang.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {visibleItems.length === 0 && (
            <p className="text-sm text-stone text-center py-4">
              {uid && loadStatus === 'loading'
                ? tText('Reading saved orders…', 'Sedang membaca tempahan tersimpan…')
                : uid && loadStatus === 'error'
                  ? tText('Could not read saved orders.', 'Tempahan tersimpan tidak dapat dibaca.')
                  : tText('Nothing pending.', 'Tiada tempahan tertangguh.')}
            </p>
          )}

          {visibleItems.map((item) => {
            const status = statusByKey[item.idempotencyKey] || 'idle';
            const stale = isEventInPast(item.orderPayload);
            const company = String(item.orderPayload.to || '');
            const eventDate = String(item.orderPayload.date || '');
            const eventTime = String(item.orderPayload.time || '');
            const guests = item.orderPayload.quantity;

            return (
              <div
                key={item.idempotencyKey}
                className="border border-stone/15 dark:border-foreground/10 rounded-2xl p-4 bg-muted/50 space-y-2"
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-deep-forest dark:text-foreground truncate">{company || tText('Private Event', 'Majlis Persendirian')}</p>
                    <p className="text-xs text-stone">
                      {eventDate} @ {eventTime} · {String(guests ?? '')} {tText('pax', 'orang')}
                    </p>
                  </div>
                  {stale && (
                    <span className="inline-flex items-center gap-1 microcopy-12 font-bold text-amber-600 bg-amber-500/10 border border-amber-500/20 px-2 py-1 rounded-full shrink-0">
                      <AlertTriangle className="w-3 h-3" />
                      {tText('Date passed', 'Tarikh telah lepas')}
                    </span>
                  )}
                </div>

                <div className="flex gap-2 pt-1">
                  <Button
                    type="button"
                    onClick={() => handleSend(item)}
                    disabled={status === 'sending' || status === 'sent'}
                    className={cn(
                      'flex-1 min-h-[44px] h-11 rounded-xl text-xs font-bold',
                      stale ? 'bg-stone/40 hover:bg-stone/50 text-white' : 'bg-[var(--ui-action)] hover:brightness-105 text-[var(--ui-on-action)]'
                    )}
                  >
                    {status === 'sending' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5 mr-1.5" />
                        <span>{tText('Send Now', 'Hantar Sekarang')}</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleDiscard(item)}
                    disabled={status === 'sending'}
                    variant="outline"
                    className="min-h-[44px] min-w-[44px] h-11 rounded-xl text-xs font-bold border-stone/20 text-stone flex items-center justify-center"
                    aria-label={tText('Discard', 'Buang')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl min-h-[44px]">
            {tText('Close', 'Tutup')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default PendingOrdersDialog;

