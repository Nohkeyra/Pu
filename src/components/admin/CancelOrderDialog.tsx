import { useState } from 'react';
import type { Order } from '@/types';
import { useLanguage } from '@/context/LanguageContext';
import { parseCancellationCharge } from '@/lib/orderCancellation';
import { hasIndividualInvoice } from '@/lib/billingMode';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  order: Order;
  busy: boolean;
  onClose: () => void;
  /** Cancels the order; the charge is what the customer owes for ingredients or food, in ringgit. */
  onCancelOrder: (cancellationCharge?: number) => void;
  /** Turns the customer's cancellation request down. */
  onKeepOrder: () => void;
}

/**
 * The one place where an admin cancels an order or answers a customer's request to cancel.
 * Each button names what happens to the order, so "approve" can never be read two ways.
 */
export function CancelOrderDialog({ order, busy, onClose, onCancelOrder, onKeepOrder }: Props) {
  const { t } = useLanguage();
  const [charging, setCharging] = useState(false);
  const [amount, setAmount] = useState('');
  const requested = order.status === 'cancel_requested';
  const charge = parseCancellationCharge(amount);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(requested ? 'admin_cancel_request_title' : 'admin_cancel_order_title')}</DialogTitle>
          <DialogDescription>
            {order.to || order.name}. {t(requested ? 'admin_cancel_request_body' : 'admin_cancel_order_confirm')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {charging ? (
            <form
              className="grid gap-2"
              onSubmit={(event) => { event.preventDefault(); if (charge && !busy) onCancelOrder(charge); }}
            >
              <Label htmlFor="cancellation-charge">{t('admin_cancel_charge_label')}</Label>
              <Input
                id="cancellation-charge"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                maxLength={10}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                aria-describedby="cancellation-charge-hint"
                aria-invalid={amount.trim() !== '' && !charge}
              />
              <p id="cancellation-charge-hint" className="text-sm text-muted-foreground">
                {t(hasIndividualInvoice(order) ? 'admin_cancel_charge_hint_billed' : 'admin_cancel_charge_hint')}
              </p>
              <Button type="submit" variant="destructive" className="min-h-11" disabled={!charge || busy}>
                {t('admin_cancel_with_charge')}{charge ? `, RM ${charge.toFixed(2)}` : ''}
              </Button>
              <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setCharging(false)}>
                {t('admin_cancel_back')}
              </Button>
            </form>
          ) : (
            <>
              <div className="grid gap-1">
                <Button variant="destructive" className="min-h-11" disabled={busy} onClick={() => onCancelOrder()}>
                  {t('admin_cancel_without_charge')}
                </Button>
                <p className="text-sm text-muted-foreground">{t('admin_cancel_without_charge_hint')}</p>
              </div>
              <div className="grid gap-1">
                <Button variant="destructive" className="min-h-11" disabled={busy} onClick={() => setCharging(true)}>
                  {t('admin_cancel_with_charge')}
                </Button>
                <p className="text-sm text-muted-foreground">{t('admin_cancel_with_charge_hint')}</p>
              </div>
              <div className="grid gap-1">
                <Button variant="outline" className="min-h-11" disabled={busy} onClick={requested ? onKeepOrder : onClose}>
                  {t(requested ? 'admin_keep_order' : 'admin_cancel_order_no')}
                </Button>
                {requested && <p className="text-sm text-muted-foreground">{t('admin_keep_order_hint')}</p>}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
