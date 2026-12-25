import type { ReactNode } from 'react';
import { ChevronDown, FileText, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import { useLanguage } from '@/context/LanguageContext';
import { isAwaitingConsolidation } from '@/lib/billingMode';
import { getMalaysiaTodayISO } from '@/lib/adminKpiStats';
import { orderMealKeys, orderMenuGroups, orderPrice } from '@/lib/customerOrderDetails';
import { formatEventDay, formatEventTime } from '@/lib/dateUtils';
import { hasIssuedInvoice } from '@/lib/invoiceBatch';
import { isSelfPickup, orderGuestCount } from '@/lib/orderCharges';
import { getOrderStatus } from '@/lib/orderStatus';
import { getOrderEventDate } from '@/lib/orderTimestamp';
import { canViewRiderTracking, getDeliveryStage } from '@/lib/riderTracking';
import { rejectionReasonText } from '@/lib/rejectionReasons';
import { getOrderDocumentNo } from '@/lib/utils';
import { RESTORAN_CONTACT } from '@/constants/contact';
import type { Order } from '@/types';

interface OrderDetailsSheetProps {
  /** The live stored order; null closes the sheet. */
  order: Order | null;
  onClose: () => void;
  onOpenDocument: (order: Order) => void;
  onTrack: (order: Order) => void;
}

const ringgit = (amount: number) =>
  `RM ${amount.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function Section({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section className="order-details-section">
      <div className="order-details-section-head">
        <h3>{title}</h3>
        {aside && <span>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/**
 * "Lihat butiran": everything stored about one booking, in reading order: when, what, where, how much, who (folded).
 * The card stays short because this holds the rest. The quotation or invoice PDF opens from the foot.
 */
export function OrderDetailsSheet({ order, onClose, onOpenDocument, onTrack }: OrderDetailsSheetProps) {
  return (
    <Dialog open={order !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      {order && <DetailsContent order={order} onOpenDocument={onOpenDocument} onTrack={onTrack} />}
    </Dialog>
  );
}

function DetailsContent({ order, onOpenDocument, onTrack }: { order: Order } & Pick<OrderDetailsSheetProps, 'onOpenDocument' | 'onTrack'>) {
  const { language, t } = useLanguage();
  const eventDate = getOrderEventDate(order);
  const day = eventDate ? formatEventDay(eventDate, language) : null;
  const status = getOrderStatus(order.status, language).key;
  const guests = orderGuestCount(order);
  const groups = orderMenuGroups(order);
  const shown = new Set(groups.map((group) => group.key));
  const mealsWithoutDishes = orderMealKeys(order).filter((meal) => !shown.has(meal));
  const price = orderPrice(order);
  const closed = status === 'cancelled' || status === 'rejected';
  const rejectionReason = status === 'rejected' ? rejectionReasonText(order.rejectionReasonCode, language) : undefined;
  const charge = status === 'cancelled' ? order.cancellationCharge ?? 0 : 0;
  const pickup = isSelfPickup(order.delivery);
  const documentNo = getOrderDocumentNo(order);
  const trackable = Boolean(order.id) && canViewRiderTracking(order.status);
  const live = trackable && getDeliveryStage(order) === 'on_the_way';
  // Before the day of the event there is no rider to follow.
  const canTrack = live || (trackable && !pickup && eventDate === getMalaysiaTodayISO());

  const name = clean(order.name);
  const attn = clean(order.attn);
  const company = clean(order.to);
  // A private booking is stored with this text in place of a company (OrderForm).
  const isCompany = company !== '' && company !== 'Majlis Persendirian';
  const people = [
    { label: t('order_details_company'), value: isCompany ? company : '' },
    { label: t('order_details_department'), value: clean(order.department) || clean(order.division) },
    // Without a boss's name the form stores the customer's own name as Attn; saying it twice helps nobody.
    { label: t('attn'), value: attn !== name ? attn : '' },
    { label: isCompany ? t('review_name_pic') : t('name'), value: name },
    { label: t('order_details_phone'), value: clean(order.contact) || clean(order.phone) },
    { label: t('order_details_email'), value: clean(order.email) },
  ].filter((row) => row.value);

  return (
    <DialogContent className="order-details-sheet">
      <div className="order-details-top">
        <OrderStatusBadge status={order.status} language={language} className="order-status-plain" />
        <DialogTitle className="order-details-date">
          <span className="sr-only">{t('order_details_title')}: </span>
          {day ? <><span aria-hidden="true">{day.short}</span><span className="sr-only">{day.full}</span> <span className="order-details-weekday">{day.weekday}</span></>
            : t('order_details_title')}
        </DialogTitle>
        <DialogDescription className="order-details-when">
          {[
            formatEventTime(order.time),
            guests !== null ? `${guests} ${t('order_details_people')}` : '',
            order.preparationType === 'buffet' || order.preparationType === 'meal_box' ? t(`order_details_${order.preparationType}`) : '',
          ].filter(Boolean).join(' · ')}
        </DialogDescription>
      </div>

      <div className="order-details-body" tabIndex={0} role="group" aria-label={t('order_details_title')}>
        {(rejectionReason || charge > 0 || status === 'cancel_requested') && (
          <div className="order-details-notice">
            {status === 'cancel_requested' && <p>{t('order_details_cancel_waiting')}</p>}
            {rejectionReason && <p>{rejectionReason}</p>}
            {charge > 0 && <p className="order-details-charge"><span>{t('customer_cancel_charge')}</span><strong>{ringgit(charge)}</strong></p>}
          </div>
        )}

        <Section title={t('order_details_menu')} aside={mealsWithoutDishes.map((meal) => t(`order_details_menu_${meal}`)).join(', ')}>
          {groups.length === 0 && <p className="order-details-muted">{t('order_details_no_menu')}</p>}
          {groups.map((group) => (
            <div key={group.key} className="order-details-group">
              <h4>
                {t(`order_details_menu_${group.key}`)}
                {group.pax !== null && <span> · {group.pax} {t('order_details_people')}</span>}
              </h4>
              <ul>{group.items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
            </div>
          ))}
        </Section>

        <Section title={t(pickup ? 'order_details_pickup' : 'order_details_delivery')}>
          <p>{pickup ? RESTORAN_CONTACT.address : clean(order.location) || t('order_details_no_place')}</p>
          {!pickup && clean(order.locationDetails) && <p className="order-details-muted">{clean(order.locationDetails)}</p>}
        </Section>

        {(price || !closed) && (
          <Section title={t('order_details_price')} aside={price ? undefined
            : t(status === 'billed' && isAwaitingConsolidation(order) ? 'customer_booking_billed_held' : 'order_details_price_pending')}>
            {price && (
              <dl className="order-details-price">
                {price.lines.map((line, index) => (
                  <div key={index}>
                    <dt>
                      {line.kind === 'meal' ? t(line.meal ? `order_details_menu_${line.meal}` : 'order_details_price_meal') : t(`order_details_price_${line.kind}`)}
                      {line.unit !== null && <span>{line.pax} × {ringgit(line.unit)}</span>}
                    </dt>
                    <dd>{ringgit(line.amount)}</dd>
                  </div>
                ))}
                <div className="order-details-total"><dt>{t('order_details_price_total')}</dt><dd>{ringgit(price.total)}</dd></div>
              </dl>
            )}
          </Section>
        )}

        {clean(order.notes) && <Section title={t('order_details_notes')}><p className="order-details-notes">{clean(order.notes)}</p></Section>}

        {/* The customer knows who they are: a name is enough until they ask for the rest. */}
        {people.length > 0 && (
          <details className="order-details-section order-details-fold">
            <summary>
              <h3>{t('order_details_booked_by')}</h3>
              <span>{name || people[0].value}</span>
              <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
            </summary>
            <dl className="order-details-rows">
              {people.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
            </dl>
          </details>
        )}
      </div>

      <div className="order-details-foot">
        {documentNo && <p className="order-details-ref">{documentNo}</p>}
        <div className="order-details-actions">
          {canTrack && (
            <Button type="button" variant={live ? 'primary' : 'outline'} aria-label={t('order_details_track_label')} onClick={() => onTrack(order)}>
              <Truck className="size-4 shrink-0" aria-hidden="true" />{t('order_details_track')}
            </Button>
          )}
          <Button type="button" variant={live || closed ? 'outline' : 'primary'} onClick={() => onOpenDocument(order)}>
            <FileText className="size-4 shrink-0" aria-hidden="true" />
            {t(hasIssuedInvoice(order) ? 'order_details_view_invoice' : 'order_details_view_quotation')}
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}
