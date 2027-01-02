import React, { useRef, useState, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Ban, BellRing, CheckCircle, Copy, FileText, Loader2, MapPin, MessageSquare, MoreHorizontal, Send, Trash2, Truck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LitCheck } from '@/components/ui/LitCheck';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/Toast';
import WawasanLoader from '@/components/brand/WawasanLoader';
import { InvoiceNumberReveal } from '@/components/order/InvoiceNumberReveal';
import { OrderDetailsFold, OrderDetailsMenu, OrderDetailsRows, OrderDetailsSection } from '@/components/order/OrderDetailsParts';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import { OrderStatusTracker } from '@/components/order/OrderStatusTracker';
import { PaidStamp } from '@/components/order/PaidStamp';
import { useInvoiceJustIssued } from '@/hooks/ui/useInvoiceJustIssued';
import { useOverlayAccessibility } from '@/hooks/ui/useOverlayAccessibility';
import { deliveryDayConfirmation, paymentConfirmation } from '@/lib/adminConfirmations';
import { getMalaysiaTodayISO } from '@/lib/adminKpiStats';
import { getAdminOfficialInvoiceNo, getAdminOrderPax, hasInvoiceEmailProblem, invoiceEmailProblemKeys } from '@/lib/adminOrderFilters';
import { getApiUrl } from '@/lib/api';
import { hasIndividualInvoice, type BillingMode } from '@/lib/billingMode';
import { formatEventDay, formatEventTime, formatMoment } from '@/lib/dateUtils';
import { showConfirm } from '@/lib/nativeService';
import { calculateOrderCharges, isSelfPickup, mealGuestCount, mealPaxSummary, orderPlace, validCharge, validServiceRate } from '@/lib/orderCharges';
import { DELIVERY_OPEN_STATUSES, getOrderStatus } from '@/lib/orderStatus';
import { getOrderEventDate } from '@/lib/orderTimestamp';
import { canRecordOrderPayment, type OrderPaymentStatus } from '@/lib/paymentAdvice';
import { canSendReminder, isOrderUnpaid, lastReminderMs, reminderDueDays } from '@/lib/paymentReminder';
import { getVerifiedOrderCompanyCode } from '@/lib/petronasAutofill';
import { REJECTION_REASON_CODES, rejectionReasonText, type RejectionReasonCode } from '@/lib/rejectionReasons';
import { canViewRiderTracking, getDeliveryStage, type DeliveryStage } from '@/lib/riderTracking';
import { formatRinggit } from '@/lib/utils';
import type { Order } from '@/types';
import { BillingModeField } from './BillingModeField';

interface OrderDetailModalProps {
  onMessageCustomer?: (order: Order) => void;
  isOpen: boolean;
  onClose: () => void;
  selectedOrder: Order | null;
  t: (key: string) => string;
  language: string;
  prices: Record<string, string>;
  setPrices: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  deliveryFee?: string;
  setDeliveryFee?: (value: string) => void;
  serviceRate?: string;
  setServiceRate?: (value: string) => void;
  isApproving: boolean;
  handleCancelOrderAdmin: (id: string) => Promise<void> | void;
  handleApprove: (id: string) => Promise<void> | void;
  handleRejectOrder: (id: string, reasonCode?: RejectionReasonCode) => Promise<void> | void;
  handleUpdateDeliveryStage?: (id: string, stage: DeliveryStage) => Promise<boolean> | void;
  openSendDialog: (order: Order, mode?: 'payment_reminder') => void;
  handleTrack?: (order: Order) => void;
  onPreviewInvoice?: (order: Order) => void;
  onPreviewRevision?: (order: Order, revisionId: string) => void;
  archiveAuthHeaders?: () => HeadersInit;
  handleDeleteOrder?: (id: string) => void;
  billingMode?: BillingMode;
  setBillingMode?: (mode: BillingMode) => void;
  clientDefaultMode?: BillingMode;
  onSetClientDefault?: (mode: BillingMode) => void;
  savingClientDefault?: boolean;
  onUpdatePaymentStatus?: (orderId: string, paymentStatus: OrderPaymentStatus) => Promise<boolean>;
}

interface InvoiceRevision {
  id: string;
  issuedAt: string;
  totalCents: number;
}

function InvoiceHistory({ order, t, language, authHeaders, onPreview }: {
  order: Order;
  t: (key: string) => string;
  language: string;
  authHeaders: () => HeadersInit;
  onPreview: (order: Order, revisionId: string) => void;
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [revisions, setRevisions] = useState<InvoiceRevision[]>([]);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const load = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    try {
      const response = await fetch(getApiUrl(`/api/admin/invoice/${encodeURIComponent(order.id || '')}/revisions`), {
        headers: authHeaders(), signal: controller.signal,
      });
      if (!response.ok) throw new Error('Archive unavailable');
      const data = await response.json();
      if (!Array.isArray(data.revisions)) throw new Error('Invalid archive response');
      if (controller.signal.aborted) return;
      setRevisions(data.revisions);
      setState('ready');
    } catch {
      if (!controller.signal.aborted) setState('error');
    }
  };
  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => void load()} disabled={state === 'loading'}>
        {t('admin_invoice_history')}
      </Button>
      {state === 'loading' && <p role="status">{t('loading')}</p>}
      {state === 'error' && <p role="alert">{t('admin_invoice_history_error')}</p>}
      {state === 'ready' && !revisions.length && <p role="status">{t('admin_invoice_history_empty')}</p>}
      {state === 'ready' && revisions.map((revision, index) => (
        <div key={revision.id} className="admin-details-revision">
          <span>
            {index === 0 ? t('admin_invoice_revision_latest') : t('admin_invoice_revision_older')} · {new Date(revision.issuedAt).toLocaleString(language === 'bm' ? 'ms-MY' : 'en-MY', { timeZone: 'Asia/Kuala_Lumpur' })} · RM {(revision.totalCents / 100).toFixed(2)}
          </span>
          <Button variant="outline" size="sm" onClick={() => onPreview(order, revision.id)}>
            {t('admin_invoice_revision_preview')} {revisions.length - index}
          </Button>
        </div>
      ))}
    </>
  );
}

const pricingMealLabels: Record<string, string> = {
  breakfast: 'order_details_menu_breakfast', lunch: 'order_details_menu_lunch', dinner: 'admin_dinner',
  tea_break: 'order_details_menu_hi_tea', hi_tea: 'order_details_menu_hi_tea',
};

/**
 * The invoice section. When an RW number appears while the details are open, the section
 * prints in and the stored number is revealed once. The number shown is always the stored one:
 * nothing is counted up or invented.
 */
function InvoiceSection({ invoiceNo, title, copy, children }: { invoiceNo: string; title: string; copy: ReactNode; children: ReactNode }) {
  const justIssued = useInvoiceJustIssued(invoiceNo);
  return (
    <div className="admin-details-invoice invoice-issued" data-revealed={justIssued || undefined}>
      <OrderDetailsSection title={title} aside={<><InvoiceNumberReveal invoiceNo={invoiceNo} revealed={justIssued} />{copy}</>}>
        {children}
      </OrderDetailsSection>
    </div>
  );
}

const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/**
 * "Butiran tempahan" for the admin (owner, 2026-12-25: simple first, tap for more). On top: when, how many
 * and for whom. Then the menu, the place and the price. One main action at the foot, chosen by status; the
 * rest is quiet, and cancelling and deleting wait behind the three dots.
 */
export function OrderDetailModal({
  onMessageCustomer,
  isOpen,
  onClose,
  selectedOrder,
  t,
  language,
  prices,
  setPrices,
  deliveryFee = '0',
  setDeliveryFee,
  serviceRate = '0',
  setServiceRate,
  isApproving,
  handleCancelOrderAdmin,
  handleApprove,
  handleRejectOrder,
  handleUpdateDeliveryStage,
  openSendDialog,
  handleTrack,
  onPreviewInvoice,
  onPreviewRevision,
  archiveAuthHeaders,
  handleDeleteOrder,
  billingMode = 'individual',
  setBillingMode,
  clientDefaultMode = 'individual',
  onSetClientDefault,
  savingClientDefault = false,
  onUpdatePaymentStatus,
}: OrderDetailModalProps) {
  const { toast } = useToast();
  const modalRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [isUpdatingPayment, setIsUpdatingPayment] = useState(false);
  // What the foot has opened: the reasons for rejecting, or the actions behind the three dots.
  const [footPanel, setFootPanel] = useState<'reject' | 'more' | null>(null);
  // Nothing opened for one order carries over to the next one.
  useEffect(() => { setFootPanel(null); }, [selectedOrder?.id, isOpen]);

  useOverlayAccessibility({ isOpen, onClose, containerRef: modalRef });

  if (!isOpen) return null;

  const lang = language === 'bm' ? 'bm' : 'en';
  const bm = lang === 'bm';
  const eventDate = selectedOrder ? getOrderEventDate(selectedOrder) : null;
  const day = eventDate ? formatEventDay(eventDate, lang) : null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-detail-title"
      className="admin-order-detail-overlay"
      onClick={onClose}
      id="order-detail-dialog-overlay"
    >
      {/* Backdrop with blur - separate from content to avoid layout issues */}
      <div className="absolute inset-0 bg-[var(--ui-scrim)] backdrop-blur-md" />

      <motion.div
        ref={modalRef}
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="admin-details"
        onClick={(e) => e.stopPropagation()}
        id="order-detail-dialog-container"
      >
        <div className="order-details-top" id="order-detail-header">
          {selectedOrder && <OrderStatusBadge status={selectedOrder.status} language={lang} className="order-status-plain" />}
          <h2 id="order-detail-title" className="order-details-date">
            <span className={day ? 'sr-only' : undefined}>{t('order_details')}{day ? ': ' : ''}</span>
            {day && <><span aria-hidden="true">{day.short}</span><span className="sr-only">{day.full}</span> <span className="order-details-weekday">{day.weekday}</span></>}
          </h2>
          {selectedOrder && (
            <>
              <p className="order-details-when">
                {[
                  formatEventTime(selectedOrder.time),
                  getAdminOrderPax(selectedOrder) ? `${getAdminOrderPax(selectedOrder).toLocaleString('en-MY')} ${t('order_details_people')}` : '',
                  selectedOrder.preparationType === 'meal_box' ? t('admin_serving_style_meal_box')
                    : selectedOrder.preparationType === 'buffet' ? t('admin_serving_style_buffet') : '',
                ].filter(Boolean).join(' · ')}
              </p>
              <div className="admin-details-client">
                <p>{clientName(selectedOrder)}</p>
                {onMessageCustomer && selectedOrder.id && (
                  <Button id="btn-message-customer" type="button" variant="ghost" size="sm" onClick={() => onMessageCustomer(selectedOrder)}>
                    <MessageSquare className="size-4" aria-hidden="true" />{t('admin_message_title')}
                  </Button>
                )}
              </div>
            </>
          )}
          <Button type="button" variant="ghost" size="icon" onClick={onClose} className="admin-details-close" aria-label={t('close')} id="order-detail-close-btn">
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>

        {selectedOrder ? renderOrder(selectedOrder) : (
          <div className="admin-details-loading" role="status">
            <WawasanLoader size={64} />
            <p>{t('admin_loading')}</p>
          </div>
        )}
      </motion.div>
    </div>,
    document.body
  );

  function clientName(order: Order) {
    const client = clean(order.to) || clean(order.company);
    // A private booking is stored with this text in place of a company (OrderForm).
    return client && client !== 'Majlis Persendirian' ? client : clean(order.name) || client;
  }

  function renderOrder(order: Order) {
    const status = getOrderStatus(order.status, lang).key;
    const pickup = isSelfPickup(order.delivery);
    const buffet = order.preparationType === 'buffet';
    const meals = Array.isArray(order.meals) ? order.meals : [];
    const quantity = Math.max(0, Number(order.quantity ?? order.guests ?? 0) || 0);
    const invoiceNo = order.consolidatedInvoiceNo || order.invoiceBatchNo || getAdminOfficialInvoiceNo(order);
    const canPrice = ['pending', 'approved', 'billed'].includes((order.status || '').toLowerCase());

    // Each meal counts its own pax when the order stores them (paxByMeal).
    const foodSubtotal = meals.reduce((total, meal) => {
      const price = parseFloat(prices[meal] || '0');
      return total + (Number.isFinite(price) && price > 0 ? Math.round(price * 100) / 100 : 0) * (mealGuestCount(order, meal) ?? quantity);
    }, 0);
    const deliveryCharge = pickup ? 0 : Number(deliveryFee);
    const serviceChargeRate = buffet ? Number(serviceRate) : 0;
    const invalidCharges = !validCharge(deliveryCharge) || !validServiceRate(serviceChargeRate);
    const charges = calculateOrderCharges(foodSubtotal, {
      preparationType: order.preparationType, delivery: order.delivery,
      deliveryCharge: invalidCharges ? 0 : deliveryCharge, serviceChargeRate: invalidCharges ? 0 : serviceChargeRate,
    });
    const hasInvalidPricing = invalidCharges || meals.length === 0 || quantity <= 0
      || meals.some((meal) => !(parseFloat(prices[meal] || '') > 0));

    const missingPrice = meals.find((meal) => !(parseFloat(prices[meal] || '') > 0));
    const holding = billingMode === 'consolidated' && !order.invoiceBatchNo && !hasIndividualInvoice(order);
    const priceAction = holding ? t('admin_details_hold') : invoiceNo ? t('update_invoice') : t('admin_details_set_price');

    const stage = getDeliveryStage(order);
    const today = getMalaysiaTodayISO();
    // The rider's steps matter from the day of the event; before that they wait behind the three dots.
    const isDue = stage === 'on_the_way' || (eventDate !== null && eventDate <= today);
    const updateDelivery = async (next: 'on_the_way' | 'delivered') => {
      if (!order.id || !handleUpdateDeliveryStage) return;
      const otherDay = deliveryDayConfirmation(order, lang);
      if (otherDay && !(await showConfirm(otherDay))) return;
      await handleUpdateDeliveryStage(order.id, next);
    };
    const canMove = Boolean(handleUpdateDeliveryStage && order.id) && DELIVERY_OPEN_STATUSES.has((order.status || '').toLowerCase());
    const deliveryActions = (
      <>
        {canMove && stage === null && !pickup && (
          <Button type="button" variant="outline" disabled={isApproving} onClick={() => void updateDelivery('on_the_way')}>
            <Truck className="size-4" aria-hidden="true" />{t('admin_details_on_the_way')}
          </Button>
        )}
        {canMove && stage !== 'delivered' && (
          <Button type="button" variant="outline" disabled={isApproving} onClick={() => void updateDelivery('delivered')}>
            <CheckCircle className="size-4" aria-hidden="true" />{t('admin_details_delivered')}
          </Button>
        )}
        {handleTrack && !pickup && order.id && canViewRiderTracking(order.status) && (
          <Button type="button" variant="outline" aria-label={t('order_details_track_label')} onClick={() => { onClose(); handleTrack(order); }}>
            <MapPin className="size-4" aria-hidden="true" />{t(isDue ? 'order_details_track' : 'order_details_track_label')}
          </Button>
        )}
      </>
    );

    // The invoice number once there is one; before that, the order's own reference.
    const reference = invoiceNo || order.invoiceNo || order.id;
    const copyReference = async () => {
      if (!reference) return;
      try {
        const { Clipboard } = await import('@capacitor/clipboard');
        await Clipboard.write({ string: reference });
        toast({ title: t('admin_details_copied'), variant: 'success', duration: 2000 });
      } catch (err) {
        console.error('Clipboard failed', err);
      }
    };
    const copyButton = (
      <Button type="button" variant="ghost" size="icon" className="admin-details-copy" onClick={() => void copyReference()} aria-label={t('admin_details_copy')}>
        <Copy className="size-4" aria-hidden="true" />
      </Button>
    );
    const name = clean(order.name);
    const attn = clean(order.attn);
    const people = [
      { label: t('review_name_pic'), value: name },
      { label: t('order_details_phone'), value: clean(order.contact) || clean(order.phone) },
      { label: t('order_details_email'), value: clean(order.email) },
      {
        // Only an address its owner accepted is ever stored on an order; the invoice goes there.
        label: t('order_review_finance_email'),
        value: order.financeEmail ? (
          <>
            {order.financeEmail}{' '}
            <span className="inline-flex items-center gap-1 whitespace-nowrap font-bold !text-[var(--ui-confirmed)]">
              <LitCheck aria-hidden="true" /> {t('finance_email_accepted')}
            </span>
          </>
        ) : '',
      },
      { label: t('order_details_department'), value: clean(order.department) },
      // Without a boss's name the form stores the customer's own name as Attn.
      { label: t('admin_field_attn'), value: attn !== name ? attn : '' },
      { label: t('admin_field_company_code'), value: getVerifiedOrderCompanyCode(order) || '' },
      { label: t('admin_field_submitted'), value: order.createdAt ? formatMoment(order.createdAt, lang) : '' },
      {
        label: t('admin_details_reference'),
        value: reference && !invoiceNo ? <span className="admin-details-reference">{reference}{copyButton}</span> : '',
      },
    ].filter((row) => row.value);

    const totals = (
      <dl className="order-details-price">
        {(charges.deliveryCharge > 0 || charges.serviceChargeAmount > 0) && !(canPrice && missingPrice) && (
          <div><dt>{t('admin_details_food')}</dt><dd>{formatRinggit(charges.foodSubtotal)}</dd></div>
        )}
        {charges.deliveryCharge > 0 && <div><dt>{t('order_details_price_delivery')}</dt><dd>{formatRinggit(charges.deliveryCharge)}</dd></div>}
        {charges.serviceChargeAmount > 0 && <div><dt>{t('order_details_price_service')} ({charges.serviceChargeRate}%)</dt><dd>{formatRinggit(charges.serviceChargeAmount)}</dd></div>}
        <div className="order-details-total"><dt>{t('order_details_price_total')}</dt><dd>{canPrice && missingPrice ? t('order_details_price_pending') : formatRinggit(charges.totalAmount)}</dd></div>
      </dl>
    );
    // With a price still missing, the button says so and takes the admin to the field; it never bills.
    const savePrice = () => {
      if (!hasInvalidPricing) return handleApprove(order.id || '');
      const field = modalRef.current?.querySelector<HTMLInputElement>(missingPrice ? `#meal-price-${CSS.escape(missingPrice)}` : '#delivery-charge, #service-charge-rate');
      field?.focus();
      field?.scrollIntoView({ block: 'center' });
    };
    const saveButton = (id: string, variant: 'primary' | 'outline') => (
      <Button id={id} type="button" variant={variant} disabled={isApproving || (hasInvalidPricing && !missingPrice)} onClick={() => void savePrice()}>
        {isApproving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        {missingPrice ? t('admin_details_enter_price') : priceAction}
      </Button>
    );
    const priceEditor = (
      <div className="admin-details-prices">
        {meals.length === 0 && <p className="order-details-muted">{t('admin_details_no_meals')}</p>}
        {meals.map((meal, index) => (
          <div key={`${meal}-${index}`} className="admin-details-price-row">
            <label htmlFor={`meal-price-${meal}`}>
              {pricingMealLabels[meal] ? t(pricingMealLabels[meal]) : meal}
              <span>{mealPaxSummary(order) ? `${mealGuestCount(order, meal)} × ` : ''}{t('admin_details_per_person')}</span>
            </label>
            <Input id={`meal-price-${meal}`} type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="0.00" value={prices[meal] || ''}
              onChange={(e) => setPrices((prev) => ({ ...prev, [meal]: e.target.value }))} />
          </div>
        ))}
        {!pickup && (
          <div className="admin-details-price-row">
            <label htmlFor="delivery-charge">{t('order_details_price_delivery')}<span>RM</span></label>
            <Input id="delivery-charge" type="number" inputMode="decimal" min="0" step="0.01" value={deliveryFee} onChange={(e) => setDeliveryFee?.(e.target.value)} />
          </div>
        )}
        {buffet && (
          <div className="admin-details-price-row">
            <label htmlFor="service-charge-rate">{t('order_details_price_service')}<span>%</span></label>
            <Input id="service-charge-rate" type="number" inputMode="decimal" min="0" max="100" step="0.01" value={serviceRate} onChange={(e) => setServiceRate?.(e.target.value)} />
          </div>
        )}
        {totals}
      </div>
    );

    const paid = order.paymentStatus === 'paid';
    const waitingDays = reminderDueDays(order);
    const remindedAt = lastReminderMs(order);
    const reminderProblem = !paid && (order.paymentReminderStatus === 'failed' || order.paymentReminderStatus === 'uncertain');
    const togglePayment = async () => {
      if (!order.id || !onUpdatePaymentStatus || isUpdatingPayment) return;
      if (!(await showConfirm(paymentConfirmation(order, invoiceNo || '', !paid, lang)))) return;
      setIsUpdatingPayment(true);
      try {
        await onUpdatePaymentStatus(order.id, paid ? 'unpaid' : 'paid');
      } finally {
        setIsUpdatingPayment(false);
      }
    };

    const rejectionReason = status === 'rejected' ? rejectionReasonText(order.rejectionReasonCode, lang) : undefined;
    const cancelCharge = status === 'cancelled' ? order.cancellationCharge ?? 0 : 0;
    // A debt stays on the list until it is paid or cancelled.
    const canDelete = Boolean(handleDeleteOrder && order.id) && !isOrderUnpaid(order);
    const showMore = Boolean(canPrice && status !== 'pending') || canDelete || (!isDue && canMove);

    return (
      <>
        <div className="order-details-body" id="order-detail-body">
          <OrderStatusTracker key={order.id} order={order} language={lang} />
          {rejectionReason && <div className="order-details-notice"><p data-testid="rejection-reason">{rejectionReason}</p></div>}
          {cancelCharge > 0 && (
            <div className="order-details-notice">
              <p className="order-details-charge"><span>{t('admin_cancel_charge')}</span><strong>{formatRinggit(cancelCharge)}</strong></p>
            </div>
          )}
          {invoiceNo && hasInvoiceEmailProblem(order) && (
            <div role="alert" className="order-details-notice admin-details-alert">
              <p><strong>{t(invoiceEmailProblemKeys(order.invoiceDeliveryStatus).title)}</strong></p>
              {order.invoiceDeliveryError && <p>{t('admin_invoice_email_reason')}: {order.invoiceDeliveryError}</p>}
              <p>{t(invoiceEmailProblemKeys(order.invoiceDeliveryStatus).hint)}</p>
            </div>
          )}

          <div className="admin-details-columns">
            <div>
              <OrderDetailsMenu order={order} t={t} />
              <OrderDetailsSection title={t(pickup ? 'admin_pickup' : 'admin_delivery')}>
                <p>{orderPlace(order, bm) || t('admin_location_missing')}</p>
                {clean(order.locationDetails) && <p className="order-details-muted">{clean(order.locationDetails)}</p>}
                {isDue && <div className="admin-details-inline">{deliveryActions}</div>}
              </OrderDetailsSection>
              {clean(order.notes) && (
                <OrderDetailsSection title={t('admin_field_notes')}><p className="order-details-notes">{clean(order.notes)}</p></OrderDetailsSection>
              )}
            </div>

            <div>
              {invoiceNo && (
                <InvoiceSection key={order.id} invoiceNo={invoiceNo} title={t('admin_details_invoice')} copy={copyButton}>
                  {canRecordOrderPayment(order) && (
                    <div className="admin-details-payment">
                      <p>
                        <span className="admin-details-paid">
                          {t(paid ? 'payment_paid' : 'payment_unpaid')}
                          <PaidStamp key={order.id} paid={paid} language={lang} />
                        </span>
                        {paid && (
                          <small>
                            {t(order.paymentVerifiedBy === 'payment_advice' ? 'verified_by_payment_advice' : 'verified_by_admin')}
                            {order.paidAt ? ` · ${formatMoment(order.paidAt, lang)}` : ''}
                          </small>
                        )}
                        {waitingDays > 0 && (
                          <small>
                            {waitingDays} {t('payment_days_unpaid')}
                            {remindedAt > 0 ? ` · ${t('payment_reminder_sent')} ${formatEventDay(getMalaysiaTodayISO(new Date(remindedAt)), lang).short}` : ''}
                          </small>
                        )}
                        {reminderProblem && (
                          <small role="alert">
                            {t(`payment_reminder_${order.paymentReminderStatus}`)} {order.paymentReminderError}
                          </small>
                        )}
                      </p>
                      {canSendReminder(order) && (
                        <Button type="button" id="btn-payment-reminder" variant="primary" size="sm" onClick={() => openSendDialog(order, 'payment_reminder')}>
                          <BellRing className="size-4" aria-hidden="true" />{t('payment_reminder')}
                        </Button>
                      )}
                      {onUpdatePaymentStatus && order.id && (
                        <Button type="button" variant={paid ? 'ghost' : 'outline'} size="sm" disabled={isUpdatingPayment} onClick={() => void togglePayment()}>
                          {isUpdatingPayment && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                          {t(paid ? 'mark_as_unpaid' : 'mark_as_paid')}
                        </Button>
                      )}
                    </div>
                  )}
                  <div className="admin-details-links">
                    {onPreviewInvoice && order.id && (
                      <Button type="button" variant="ghost" size="sm" onClick={() => onPreviewInvoice(order)}>
                        <FileText className="size-4" aria-hidden="true" />{t('order_details_view_invoice')}
                      </Button>
                    )}
                    {archiveAuthHeaders && onPreviewRevision && order.id && getAdminOfficialInvoiceNo(order) && (
                      <InvoiceHistory key={order.id} order={order} t={t} language={language} authHeaders={archiveAuthHeaders} onPreview={onPreviewRevision} />
                    )}
                  </div>
                </InvoiceSection>
              )}
              {canPrice && !invoiceNo && <OrderDetailsSection title={t('order_details_price')}>{priceEditor}</OrderDetailsSection>}
              {canPrice && invoiceNo && (
                <OrderDetailsFold title={t('order_details_price')} aside={formatRinggit(charges.totalAmount)}>
                  {priceEditor}
                  <div className="admin-details-inline">{saveButton('btn-update-invoice', 'outline')}</div>
                </OrderDetailsFold>
              )}
              {!canPrice && charges.totalAmount > 0 && <OrderDetailsSection title={t('order_details_price')}>{totals}</OrderDetailsSection>}
              {setBillingMode && onSetClientDefault && canPrice && !invoiceNo && (
                <OrderDetailsFold title={t('admin_details_billing')} aside={t(billingMode === 'consolidated' ? 'admin_details_billing_consolidated' : 'admin_details_billing_individual')}>
                  <BillingModeField
                    order={order}
                    mode={billingMode}
                    onModeChange={setBillingMode}
                    clientDefaultMode={clientDefaultMode}
                    onSetClientDefault={onSetClientDefault}
                    savingClientDefault={savingClientDefault}
                    language={language}
                  />
                </OrderDetailsFold>
              )}
              {people.length > 0 && (
                <OrderDetailsFold title={t('order_details_booked_by')} aside={name || clean(order.contact)}><OrderDetailsRows rows={people} /></OrderDetailsFold>
              )}
            </div>
          </div>
        </div>

        <div className="order-details-foot" id="order-detail-footer">
          {footPanel === 'reject' && (
            // Same reasons as the widget, so the customer reads one in the app and the email (audit M25).
            <div id="reject-reason-picker" role="group" aria-label={t('admin_details_reject_reason')} className="admin-details-panel">
              {REJECTION_REASON_CODES.map((code) => (
                <Button key={code} type="button" variant="ghost" disabled={isApproving}
                  onClick={() => { setFootPanel(null); if (order.id) void handleRejectOrder(order.id, code); }}>
                  {rejectionReasonText(code, lang)}
                </Button>
              ))}
              <Button type="button" variant="ghost" disabled={isApproving}
                onClick={() => { setFootPanel(null); if (order.id) void handleRejectOrder(order.id); }}>
                {t('admin_details_reject_plain')}
              </Button>
            </div>
          )}
          {footPanel === 'more' && (
            <div id="order-detail-more" role="group" aria-label={t('admin_details_more')} className="admin-details-panel">
              {!isDue && deliveryActions}
              {canPrice && status !== 'pending' && !invoiceNo && (
                <Button id="btn-send-invoice" type="button" variant="ghost" disabled={isApproving} onClick={() => openSendDialog(order)}>
                  <Send className="size-4" aria-hidden="true" />{t('admin_details_send_invoice')}
                </Button>
              )}
              {canPrice && status !== 'pending' && (
                <Button id="btn-cancel-order" type="button" variant="ghost" onClick={() => order.id && handleCancelOrderAdmin(order.id)}>
                  <Ban className="size-4" aria-hidden="true" />{t('admin_details_cancel')}
                </Button>
              )}
              {canDelete && handleDeleteOrder && (
                <Button id="btn-delete-order-modal" type="button" variant="ghost" className="admin-details-delete"
                  onClick={() => { handleDeleteOrder(order.id!); onClose(); }}>
                  <Trash2 className="size-4" aria-hidden="true" />{t('admin_details_delete')}
                </Button>
              )}
            </div>
          )}
          <div className="order-details-actions">
            {status === 'cancel_requested' && (
              <Button id="btn-answer-cancellation" type="button" variant="primary" disabled={isApproving} onClick={() => order.id && handleCancelOrderAdmin(order.id)}>
                {t('admin_cancel_request_answer')}
              </Button>
            )}
            {canPrice && !invoiceNo && saveButton(status === 'pending' ? 'btn-approve-pending' : 'btn-update-invoice', 'primary')}
            {canPrice && status !== 'pending' && invoiceNo && (
              <Button id="btn-send-invoice" type="button" variant="primary" disabled={isApproving} onClick={() => openSendDialog(order)}>
                <Send className="size-4" aria-hidden="true" />{t('admin_details_send_invoice')}
              </Button>
            )}
            {status === 'pending' && (
              <Button id="btn-reject-pending" type="button" variant="outline" disabled={isApproving} aria-expanded={footPanel === 'reject'} aria-controls="reject-reason-picker"
                className="admin-details-quiet" onClick={() => setFootPanel((open) => (open === 'reject' ? null : 'reject'))}>
                {t('admin_details_reject')}
              </Button>
            )}
            {showMore && (
              <Button type="button" variant="ghost" className="admin-details-icon" aria-label={t('admin_details_more')} aria-expanded={footPanel === 'more'} aria-controls="order-detail-more"
                onClick={() => setFootPanel((open) => (open === 'more' ? null : 'more'))}>
                <MoreHorizontal className="size-5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </>
    );
  }
}
