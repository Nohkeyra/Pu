import { calculateOrderCharges, isSelfPickup, mealGuestCount, mealPaxSummary, orderPlace, validCharge, validServiceRate } from '@/lib/orderCharges';
import { canViewRiderTracking, getDeliveryStage, type DeliveryStage } from '@/lib/riderTracking';
import React, { useRef, useState, useEffect } from 'react';
import { getApiUrl } from '@/lib/api';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { BadgeCheck, X, Loader2, CheckCircle, XCircle, Send, Copy, Trash2, Truck, MapPin, FileText, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/Toast';
import WawasanLoader from '@/components/brand/WawasanLoader';
import { formatDateTimeDisplay } from '@/lib/utils';
import { numberToWords } from '@/services/numberToWordsBM';
import type { Order } from '@/types';
import { useOverlayAccessibility } from '@/hooks/ui/useOverlayAccessibility';
import { getVerifiedOrderCompanyCode } from '@/lib/petronasAutofill';
import { formatAdminEvent, getAdminOfficialInvoiceNo, getAdminOrderPax, getAdminOrderSessions, hasInvoiceEmailProblem, invoiceEmailProblemKeys } from '@/lib/adminOrderFilters';
import { hasIndividualInvoice, type BillingMode } from '@/lib/billingMode';
import { BillingModeField } from './BillingModeField';
import { canRecordOrderPayment, type OrderPaymentStatus } from '@/lib/paymentAdvice';
import { OrderStatusTracker } from '@/components/order/OrderStatusTracker';
import { showConfirm } from '@/lib/nativeService';
import { deliveryDayConfirmation, paymentConfirmation } from '@/lib/adminConfirmations';
import { RejectionReasonNote } from '@/components/order/RejectionReasonNote';
import { REJECTION_REASON_CODES, rejectionReasonText, type RejectionReasonCode } from '@/lib/rejectionReasons';
import { PaidStamp } from '@/components/order/PaidStamp';
import { InvoiceNumberReveal } from '@/components/order/InvoiceNumberReveal';
import { useInvoiceJustIssued } from '@/hooks/ui/useInvoiceJustIssued';

interface OrderDetailModalProps {
  onReadOrder?: (order: Order) => void;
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
  getStatusBadge: (status?: string) => React.ReactNode;
  isApproving: boolean;
  handleCancelOrderAdmin: (id: string) => Promise<void> | void;
  handleApprove: (id: string) => Promise<void> | void;
  handleRejectOrder: (id: string, reasonCode?: RejectionReasonCode) => Promise<void> | void;
  handleUpdateDeliveryStage?: (id: string, stage: DeliveryStage) => Promise<boolean> | void;
  openSendDialog: (order: Order) => void;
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
    <div className="space-y-2">
      <Button variant="outline" size="sm" onClick={() => void load()} disabled={state === 'loading'}>
        {t('admin_invoice_history')}
      </Button>
      {state === 'loading' && <p role="status">{t('loading')}</p>}
      {state === 'error' && <p role="alert">{t('admin_invoice_history_error')}</p>}
      {state === 'ready' && !revisions.length && <p role="status">{t('admin_invoice_history_empty')}</p>}
      {state === 'ready' && revisions.map((revision, index) => (
        <div key={revision.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-current/10 pt-2">
          <span className="text-sm">
            {index === 0 ? t('admin_invoice_revision_latest') : t('admin_invoice_revision_older')} · {new Date(revision.issuedAt).toLocaleString(language === 'bm' ? 'ms-MY' : 'en-MY', { timeZone: 'Asia/Kuala_Lumpur' })} · RM {(revision.totalCents / 100).toFixed(2)}
          </span>
          <Button variant="outline" size="sm" onClick={() => onPreview(order, revision.id)}>
            {t('admin_invoice_revision_preview')} {revisions.length - index}
          </Button>
        </div>
      ))}
    </div>
  );
}

const pricingMealLabels: Record<string, string> = {
  breakfast: 'admin_breakfast', lunch: 'admin_lunch', dinner: 'admin_dinner',
  tea_break: 'admin_hi_tea', hi_tea: 'admin_hi_tea',
};

/**
 * Invoice summary panel. When an RW number appears while the panel is open,
 * the panel prints in and the stored number is revealed once. The number shown
 * is always the stored one: nothing is counted up or invented.
 */
function InvoiceSummaryFrame({ invoiceNo, title, numberLabel, children }: {
  invoiceNo: string;
  title: string;
  numberLabel: string;
  children: React.ReactNode;
}) {
  const justIssued = useInvoiceJustIssued(invoiceNo);
  return (
    <section className="admin-overview-panel admin-detail-invoice invoice-issued" data-revealed={justIssued || undefined}>
      <h3>{title}</h3>
      <dl><dt>{numberLabel}</dt><dd><InvoiceNumberReveal invoiceNo={invoiceNo} revealed={justIssued} /></dd></dl>
      {children}
    </section>
  );
}

export function OrderDetailModal({
  onReadOrder,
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
  getStatusBadge,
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
  const [pickingRejectReason, setPickingRejectReason] = useState(false);
  // A reason picked for one order never carries over to the next one opened.
  useEffect(() => { setPickingRejectReason(false); }, [selectedOrder?.id]);

  useOverlayAccessibility({ isOpen, onClose, containerRef: modalRef });

  if (!isOpen) return null;

  const safeMeals = Array.isArray(selectedOrder?.meals) ? selectedOrder.meals : [];
  const rawQty = Number(selectedOrder?.quantity ?? selectedOrder?.guests ?? 0);
  const safeQuantity = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
  const foodSubtotal = safeMeals.reduce((total, meal) => {
    const price = parseFloat(prices[meal] || '0');
    // Each meal counts its own pax when the order stores them (paxByMeal).
    const mealPax = selectedOrder ? mealGuestCount(selectedOrder, meal) ?? safeQuantity : safeQuantity;
    return total + (Number.isFinite(price) && price > 0 ? Math.round(price * 100) / 100 : 0) * mealPax;
  }, 0);
  const pickup = isSelfPickup(selectedOrder?.delivery);
  const deliveryStage = getDeliveryStage(selectedOrder);
  const updateDelivery = async (stage: 'on_the_way' | 'delivered') => {
    if (!selectedOrder?.id || !handleUpdateDeliveryStage) return;
    const otherDay = deliveryDayConfirmation(selectedOrder, language === 'bm' ? 'bm' : 'en');
    if (otherDay && !(await showConfirm(otherDay))) return;
    await handleUpdateDeliveryStage(selectedOrder.id, stage);
  };
  const invoiceNo = selectedOrder && (selectedOrder.consolidatedInvoiceNo || selectedOrder.invoiceBatchNo || getAdminOfficialInvoiceNo(selectedOrder));
  const buffet = selectedOrder?.preparationType === 'buffet';
  const holdingForConsolidation = Boolean(selectedOrder) && billingMode === 'consolidated'
    && !selectedOrder?.invoiceBatchNo && !hasIndividualInvoice(selectedOrder!);
  const holdLabel = language === 'bm' ? 'Simpan Harga (Konsolidasi)' : 'Save Prices (Consolidated)';
  const deliveryCharge = pickup ? 0 : Number(deliveryFee);
  const serviceChargeRate = buffet ? Number(serviceRate) : 0;
  const invalidCharges = !validCharge(deliveryCharge) || !validServiceRate(serviceChargeRate);
  const charges = calculateOrderCharges(foodSubtotal, { preparationType: selectedOrder?.preparationType, delivery: selectedOrder?.delivery, deliveryCharge: invalidCharges ? 0 : deliveryCharge, serviceChargeRate: invalidCharges ? 0 : serviceChargeRate });
  const computedGrandTotal = charges.totalAmount;
  const hasInvalidPricing =
    invalidCharges ||
    !selectedOrder ||
    safeMeals.length === 0 ||
    safeQuantity <= 0 ||
    safeMeals.some((m) => {
      const parsed = parseFloat(prices[m] || '');
      return prices[m] === undefined || prices[m] === '' || Number.isNaN(parsed) || parsed <= 0;
    });

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-detail-title"
      className="admin-order-detail-overlay fixed inset-0 z-[2000] flex items-center justify-center p-4 sm:p-6"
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
        className="w-full max-w-3xl max-h-[85dvh] bg-[var(--ui-surface)] dark:bg-[var(--ui-canvas)] border border-secondary rounded-3xl shadow-2xl flex flex-col overflow-hidden relative text-foreground"
        onClick={(e) => e.stopPropagation()}
        id="order-detail-dialog-container"
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b border-secondary flex items-center justify-between bg-card/60 dark:bg-background/60 backdrop-blur-md shrink-0"
          id="order-detail-header"
        >
          <div className="flex-1 min-w-0 pr-4">
            <h2
              id="order-detail-title"
              className="text-lg md:text-xl font-display font-bold text-deep-forest dark:text-foreground truncate"
            >
              {t('order_details')}
            </h2>
            {selectedOrder && (onReadOrder || onMessageCustomer) && (
              <div className="mt-2 flex flex-wrap gap-2">
                {onReadOrder && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onClose();
                      onReadOrder(selectedOrder);
                    }}
                  >
                    {language === 'bm' ? 'Ringkasan pesanan' : 'Order summary'}
                  </Button>
                )}
                {onMessageCustomer && selectedOrder.id && (
                  <Button variant="outline" size="sm" id="btn-message-customer" onClick={() => onMessageCustomer(selectedOrder)}>
                    <MessageSquare className="size-4" aria-hidden="true" /> {t('admin_message_title')}
                  </Button>
                )}
              </div>
            )}
            {selectedOrder && (
              <div className="flex items-center gap-2 mt-1">
                <p className="text-xs md:text-sm text-muted-foreground font-sans font-medium">
                  {selectedOrder.invoiceNo || selectedOrder.id
                    ? `Ref: ${selectedOrder.invoiceNo || selectedOrder.id}`
                    : ''}
                </p>
                {(selectedOrder.invoiceNo || selectedOrder.id) && (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      const text = selectedOrder.invoiceNo || selectedOrder.id;
                      if (!text) return;

                      try {
                        const { Clipboard } = await import('@capacitor/clipboard');
                        await Clipboard.write({ string: text });
                        toast({
                          title: language === 'bm' ? 'Disalin!' : 'Copied!',
                          description:
                            language === 'bm'
                              ? 'ID pesanan disalin ke papan keratan'
                              : 'Order ID copied to clipboard',
                          variant: 'success',
                          duration: 2000,
                        });
                      } catch (err) {
                        console.error('Clipboard failed', err);
                      }
                    }}
                    className="relative before:absolute before:-inset-3 before:content-[''] p-1 rounded-md hover:bg-secondary/60 dark:hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                    title={language === 'bm' ? 'Salin ID pesanan' : 'Copy order ID'}
                    aria-label={language === 'bm' ? 'Salin ID pesanan' : 'Copy order ID'}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="rounded-full hover:bg-secondary/60 dark:hover:bg-secondary transition-colors shrink-0"
            aria-label={t('close')}
            id="order-detail-close-btn"
          >
            <X className="w-5 h-5 text-muted-foreground hover:text-foreground" />
          </Button>
        </div>

        {/* Body - Scrollable Area */}
        <div
          className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 sm:p-4"
          id="order-detail-body"
        >
          {selectedOrder ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
              {/* Main section: All submission fields strictly aligned */}
              <div className="min-w-0 space-y-3">
                <div className="bg-card dark:bg-[var(--ui-canvas)] p-3 sm:p-4 rounded-xl border border-secondary/80 shadow-sm space-y-3">
                  {[
                    {
                      label: t('admin_event_date'),
                      value: formatAdminEvent(selectedOrder, language) || '—',
                    },
                    {
                      label: t('admin_guest_count'),
                      value: mealPaxSummary(selectedOrder)
                        ? `${mealPaxSummary(selectedOrder)} pax`
                        : getAdminOrderPax(selectedOrder) ? `${getAdminOrderPax(selectedOrder)} pax` : '—',
                    },
                    {
                      label: t('admin_serving'),
                      value: getAdminOrderSessions(selectedOrder).map((session) => t(`admin_${session}`)).join(' · ') || safeMeals.join(', ') || '—',
                    },
                    {
                      label: t('admin_menu_details'),
                      value:
                        selectedOrder.menu ||
                        (selectedOrder.dishes && selectedOrder.dishes.length > 0
                          ? selectedOrder.dishes.join(', ')
                          : '-'),
                    },
                    {
                      label: t('admin_serving_style'),
                      value:
                        selectedOrder.preparationType === 'meal_box'
                          ? t('admin_serving_style_meal_box')
                          : selectedOrder.preparationType === 'buffet'
                            ? t('admin_serving_style_buffet')
                            : '-',
                    },
                    {
                      label: t('admin_location'),
                      value: orderPlace(selectedOrder, language === 'bm') || t('admin_location_missing'),
                    },
                    ...(selectedOrder.locationDetails?.trim()
                      ? [{ label: t('admin_location_details'), value: selectedOrder.locationDetails.trim() }]
                      : []),
                    {
                      label: t('admin_fulfilment'),
                      value: t(pickup ? 'admin_pickup' : 'admin_delivery'),
                    },
                    ...(selectedOrder.status === 'cancelled' && selectedOrder.cancellationCharge
                      ? [{ label: t('admin_cancel_charge'), value: `RM ${selectedOrder.cancellationCharge.toFixed(2)}` }]
                      : []),
                    {
                      label: t('admin_field_submitted'),
                      value: formatDateTimeDisplay(selectedOrder.createdAt),
                    },
                    {
                      label: t('admin_field_client'),
                      value: selectedOrder.to || selectedOrder.company || '-',
                    },
                    {
                      label: t('admin_field_company_code'),
                      value: getVerifiedOrderCompanyCode(selectedOrder) || '-',
                    },
                    selectedOrder.department
                      ? {
                          label: t('admin_field_department'),
                          value: selectedOrder.department,
                        }
                      : null,
                    {
                      label: t('admin_field_attn'),
                      value: selectedOrder.attn || '-',
                    },
                    {
                      label: t('admin_field_contact_person'),
                      value: selectedOrder.name || '-',
                    },
                    {
                      label: t('admin_field_contact_number'),
                      value: selectedOrder.contact || '-',
                    },
                    selectedOrder.email
                      ? {
                          label: t('admin_field_email'),
                          value: selectedOrder.email,
                        }
                      : null,
                    selectedOrder.financeEmail
                      ? { label: t('admin_field_finance_email'), value: selectedOrder.financeEmail, isConfirmed: true }
                      : null,
                    selectedOrder.notes
                      ? {
                          label: t('admin_field_notes'),
                          value: selectedOrder.notes,
                        }
                      : null,
                  ]
                    .filter(Boolean)
                    .map((field, idx) => (
                      <div
                        key={idx}
                        className="pb-3 border-b border-card dark:border-secondary/80 last:border-0 last:pb-0"
                      >
                        <span className="text-xs font-bold text-orange-600 dark:text-orange-400 uppercase tracking-widest block mb-1.5">
                          {field!.label}
                        </span>
                        <p className="text-sm font-semibold text-foreground leading-snug break-words max-w-[70ch] whitespace-pre-line">
                          {field!.value}
                          {'isConfirmed' in field! && (
                            <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap align-bottom text-xs font-bold text-[var(--ui-confirmed)]">
                              <BadgeCheck className="h-4 w-4" aria-hidden /> {t('finance_email_accepted')}
                            </span>
                          )}
                        </p>
                      </div>
                    ))}
                </div>
              </div>

              {/* Sidebar section: Status & Pricing */}
              <div className="min-w-0 space-y-3">
                {/* Status Banner */}
                <div className="p-3 sm:p-4 rounded-xl bg-card dark:bg-[var(--ui-canvas)] border border-secondary/80 shadow-sm space-y-3">
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest block">
                    Status
                  </span>
                  <div className="flex items-center justify-between">
                    {getStatusBadge(selectedOrder.status)}
                  </div>
                  <OrderStatusTracker key={selectedOrder.id} order={selectedOrder} language={language === 'bm' ? 'bm' : 'en'} />
                  <RejectionReasonNote order={selectedOrder} language={language === 'bm' ? 'bm' : 'en'} />
                  {handleUpdateDeliveryStage &&
                    selectedOrder.id &&
                    ['approved', 'billed', 'in_transit'].includes(
                      selectedOrder.status?.toLowerCase() || ''
                    ) && (
                      <div className="pt-3 border-t border-card dark:border-secondary/80 space-y-2">
                        <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest block">
                          {language === 'bm' ? 'Kemaskini Penghantaran :' : 'Update Delivery :'}
                        </span>
                        {/* Rider progress only. The billing status above stays as it is. */}
                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            size="sm"
                            disabled={isApproving || deliveryStage !== null}
                            onClick={() => void updateDelivery('on_the_way')}
                            className="bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold h-9 flex items-center justify-center gap-1.5"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>{language === 'bm' ? 'Dalam Perjalanan' : 'On the Way'}</span>
                          </Button>
                          <Button
                            size="sm"
                            disabled={isApproving || deliveryStage === 'delivered'}
                            onClick={() => void updateDelivery('delivered')}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold h-9 flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>{language === 'bm' ? 'Telah Dihantar' : 'Mark Delivered'}</span>
                          </Button>
                        </div>
                      </div>
                    )}
                  {handleTrack &&
                    !pickup &&
                    selectedOrder.id &&
                    canViewRiderTracking(selectedOrder.status) && (
                      <Button
                        size="sm"
                        onClick={() => {
                          onClose();
                          handleTrack(selectedOrder);
                        }}
                        className="w-full min-h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white gap-2"
                      >
                        <MapPin className="w-4 h-4" />
                        {language === 'bm' ? 'Jejak penghantaran' : 'Track delivery'}
                      </Button>
                    )}
                </div>

                {invoiceNo && (
                  <InvoiceSummaryFrame key={selectedOrder.id} invoiceNo={invoiceNo} title={t('admin_invoice_summary')} numberLabel={t('admin_invoice_number')}>
                    {canRecordOrderPayment(selectedOrder) && (
                      <>
                        <dl>
                          <dt>{t('payment_status')}</dt>
                          <dd>
                            <span className="inline-flex items-center gap-2">
                              {selectedOrder.paymentStatus === 'paid' ? t('payment_paid') : t('payment_unpaid')}
                              <PaidStamp key={selectedOrder.id} paid={selectedOrder.paymentStatus === 'paid'} language={language === 'bm' ? 'bm' : 'en'} />
                            </span>
                            {selectedOrder.paymentStatus === 'paid' && (
                              <small className="block opacity-75">
                                {selectedOrder.paymentVerifiedBy === 'payment_advice' ? t('verified_by_payment_advice') : t('verified_by_admin')}
                                {selectedOrder.paidAt ? ` · ${formatDateTimeDisplay(selectedOrder.paidAt)}` : ''}
                              </small>
                            )}
                          </dd>
                        </dl>
                        {onUpdatePaymentStatus && selectedOrder.id && (
                          <Button
                            variant="outline"
                            disabled={isUpdatingPayment}
                            onClick={async () => {
                              if (!selectedOrder.id || isUpdatingPayment) return;
                              const paid = selectedOrder.paymentStatus !== 'paid';
                              if (!(await showConfirm(paymentConfirmation(selectedOrder, invoiceNo, paid, language === 'bm' ? 'bm' : 'en')))) return;
                              setIsUpdatingPayment(true);
                              try {
                                await onUpdatePaymentStatus(selectedOrder.id, paid ? 'paid' : 'unpaid');
                              } finally {
                                setIsUpdatingPayment(false);
                              }
                            }}
                          >
                            {isUpdatingPayment && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                            {selectedOrder.paymentStatus === 'paid' ? t('mark_as_unpaid') : t('mark_as_paid')}
                          </Button>
                        )}
                      </>
                    )}
                    {hasInvoiceEmailProblem(selectedOrder) && (
                      <div role="alert" className="w-full rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100">
                        <p className="font-bold">{t(invoiceEmailProblemKeys(selectedOrder.invoiceDeliveryStatus).title)}</p>
                        {selectedOrder.invoiceDeliveryError && (
                          <p className="mt-1 break-words">{t('admin_invoice_email_reason')}: {selectedOrder.invoiceDeliveryError}</p>
                        )}
                        <p className="mt-1">{t(invoiceEmailProblemKeys(selectedOrder.invoiceDeliveryStatus).hint)}</p>
                      </div>
                    )}
                    {onPreviewInvoice && selectedOrder.id && (
                      <Button variant="outline" onClick={() => onPreviewInvoice(selectedOrder)}>
                        <FileText size={16} aria-hidden="true" /> {t('admin_preview_invoice')}
                      </Button>
                    )}
                    {archiveAuthHeaders && onPreviewRevision && selectedOrder.id && getAdminOfficialInvoiceNo(selectedOrder) && (
                      <InvoiceHistory key={selectedOrder.id} order={selectedOrder} t={t} language={language} authHeaders={archiveAuthHeaders} onPreview={onPreviewRevision} />
                    )}
                  </InvoiceSummaryFrame>
                )}

                {/* Pricing and Grand Total */}
                <div className="p-3 sm:p-4 rounded-xl bg-card dark:bg-[var(--ui-canvas)] border border-secondary/80 shadow-sm space-y-3">
                  <h4 className="font-bold text-foreground border-b border-card dark:border-secondary/80 pb-3 uppercase tracking-wider text-xs">
                    {t('price_pax')}
                  </h4>
                  <div className="space-y-4">
                    {safeMeals.length === 0 ? (
                      <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                        {language === 'bm'
                          ? 'Tiada hidangan disenaraikan untuk pesanan ini.'
                          : 'No meal blocks listed for this order.'}
                      </p>
                    ) : (
                      safeMeals.map((meal, idx) => (
                        <div key={`${meal}-${idx}`} className="flex flex-col gap-1.5">
                          <Label className="text-xs text-muted-foreground font-bold uppercase tracking-wide dark:text-muted-foreground">
                            {pricingMealLabels[meal] ? t(pricingMealLabels[meal]) : meal}
                            {mealPaxSummary(selectedOrder) && ` · ${mealGuestCount(selectedOrder, meal)} pax`}
                          </Label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                              RM
                            </span>
                            <Input
                              id={`meal-price-${meal}`}
                              type="number"
                              min="0.01"
                              step="0.01"
                              value={prices[meal] || ''}
                              onChange={(e) =>
                                setPrices((prev) => ({
                                  ...prev,
                                  [meal]: e.target.value,
                                }))
                              }
                              className="pl-11 h-11 bg-card dark:bg-background/60 border-secondary text-foreground text-base font-bold rounded-xl focus:ring-orange-500/20 tabular-nums"
                              placeholder="0.00"
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="delivery-charge">{language === 'bm' ? 'Caj penghantaran (RM)' : 'Delivery charge (RM)'}</Label>
                    <Input id="delivery-charge" type="number" min="0" step="0.01" value={pickup ? '0' : deliveryFee} disabled={pickup} onChange={e => setDeliveryFee?.(e.target.value)} />
                    {buffet && <>
                      <Label htmlFor="service-charge-rate">{language === 'bm' ? 'Caj perkhidmatan bufet (%)' : 'Buffet service charge (%)'}</Label>
                      <Input id="service-charge-rate" type="number" min="0" max="100" step="0.01" value={serviceRate} onChange={e => setServiceRate?.(e.target.value)} />
                    </>}
                    <p className="text-xs text-muted-foreground">{language === 'bm' ? 'Maklumkan pelanggan sebelum mengenakan caj.' : 'Inform the customer before applying charges.'}</p>
                  </div>
                  {/* Total Preview */}
                  <div className="p-4 bg-orange-500/5 dark:bg-orange-500/10 rounded-xl border border-orange-500/20">
                    <div className="flex justify-between text-xs"><span>{language === 'bm' ? 'Jumlah makanan' : 'Food subtotal'}</span><span>RM {charges.foodSubtotal.toFixed(2)}</span></div>
                    {charges.deliveryCharge > 0 && <div className="flex justify-between text-xs"><span>{language === 'bm' ? 'Penghantaran' : 'Delivery'}</span><span>RM {charges.deliveryCharge.toFixed(2)}</span></div>}
                    {charges.serviceChargeAmount > 0 && <div className="flex justify-between text-xs"><span>Service Charge ({charges.serviceChargeRate}%)</span><span>RM {charges.serviceChargeAmount.toFixed(2)}</span></div>}
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">
                        {t('grand_total')}:
                      </span>
                      <span className="text-xl sm:text-2xl font-bold text-orange-600 dark:text-orange-400 tabular-nums">
                        RM {computedGrandTotal.toFixed(2)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground italic leading-relaxed font-medium">
                      {numberToWords(computedGrandTotal, selectedOrder.lang)}
                    </p>
                  </div>
                  {setBillingMode && onSetClientDefault && (
                    <BillingModeField
                      order={selectedOrder}
                      mode={billingMode}
                      onModeChange={setBillingMode}
                      clientDefaultMode={clientDefaultMode}
                      onSetClientDefault={onSetClientDefault}
                      savingClientDefault={savingClientDefault}
                      language={language}
                    />
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center space-y-4 text-muted-foreground">
              <WawasanLoader size={64} />
              <p className="font-semibold text-xs tracking-widest text-amber-800 dark:text-amber-400 uppercase animate-pulse">
                {t('admin_loading')}
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          className="px-4 py-3 border-t border-secondary bg-card/60 dark:bg-background/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 shrink-0"
          id="order-detail-footer"
        >
          {selectedOrder && (
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              {selectedOrder?.status === 'cancel_requested' ? (
                <Button
                  id="btn-answer-cancellation"
                  onClick={() => selectedOrder.id && handleCancelOrderAdmin(selectedOrder.id)}
                  disabled={isApproving}
                  className="rounded-xl px-5 h-11 font-bold text-sm"
                >
                  {t('admin_cancel_request_answer')}
                </Button>
              ) : selectedOrder?.status === 'pending' ? (
                <>
                  <Button
                    id="btn-approve-pending"
                    onClick={() => handleApprove(selectedOrder?.id || '')}
                    disabled={isApproving || hasInvalidPricing}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-6 h-11 font-bold shadow-sm transition-all active:scale-[0.96] text-sm"
                  >
                    {isApproving ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <CheckCircle className="w-4 h-4 mr-2" />
                    )}
                    {holdingForConsolidation ? holdLabel : language === 'bm' ? 'Tetapkan Harga & Dibilkan' : 'Set Pricing & Bill Order'}
                  </Button>
                  <Button
                    id="btn-reject-pending"
                    onClick={() => setPickingRejectReason((open) => !open)}
                    aria-expanded={pickingRejectReason}
                    aria-controls="reject-reason-picker"
                    disabled={isApproving}
                    variant="outline"
                    className="border-rose-300 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl px-5 h-11 font-bold transition-all active:scale-[0.96] text-sm"
                  >
                    <XCircle className="w-4 h-4 mr-2" />
                    {t('reject_order')}
                  </Button>
                  {pickingRejectReason && (
                    // Same reasons as the widget, so the customer reads one in the app and the email (audit M25).
                    <div id="reject-reason-picker" role="group" aria-label={language === 'bm' ? 'Sebab tolak' : 'Reason for rejecting'} className="w-full flex flex-wrap gap-2 pt-1">
                      {REJECTION_REASON_CODES.map((code) => (
                        <Button
                          key={code}
                          type="button"
                          variant="outline"
                          disabled={isApproving}
                          onClick={() => { setPickingRejectReason(false); if (selectedOrder?.id) void handleRejectOrder(selectedOrder.id, code); }}
                          className="rounded-xl h-11 px-4 text-sm border-rose-200 dark:border-rose-900/60"
                        >
                          {rejectionReasonText(code, language === 'bm' ? 'bm' : 'en')}
                        </Button>
                      ))}
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={isApproving}
                        onClick={() => { setPickingRejectReason(false); if (selectedOrder?.id) void handleRejectOrder(selectedOrder.id); }}
                        className="rounded-xl h-11 px-4 text-sm"
                      >
                        {language === 'bm' ? 'Tolak tanpa sebab' : 'Reject without a reason'}
                      </Button>
                    </div>
                  )}
                </>
              ) : selectedOrder?.status === 'approved' || selectedOrder?.status === 'billed' ? (
                <>
                  <Button
                    id="btn-update-invoice"
                    onClick={() => handleApprove(selectedOrder?.id || '')}
                    disabled={isApproving || hasInvalidPricing}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-5 h-11 font-bold shadow-sm transition-all active:scale-[0.96] text-sm"
                  >
                    {isApproving ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <CheckCircle className="w-4 h-4 mr-2" />
                    )}
                    {holdingForConsolidation ? holdLabel : t('update_invoice') || 'Update Invoice'}
                  </Button>
                  <Button
                    id="btn-send-invoice"
                    onClick={() => selectedOrder && openSendDialog(selectedOrder)}
                    disabled={isApproving}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-5 h-11 font-bold shadow-sm transition-all active:scale-[0.96] text-sm"
                  >
                    <Send className="w-4 h-4 mr-2" />
                    {t('send_invoice')}
                  </Button>
                  <Button
                    id="btn-cancel-order"
                    onClick={() => selectedOrder?.id && handleCancelOrderAdmin(selectedOrder.id)}
                    variant="outline"
                    className="border-secondary text-foreground dark:text-muted-foreground hover:bg-card dark:hover:bg-secondary rounded-xl px-4 h-11 font-bold transition-all active:scale-[0.96] text-sm"
                  >
                    <XCircle className="w-4 h-4 mr-2" />
                    {t('cancel_order') || 'Cancel Order'}
                  </Button>
                </>
              ) : null}
              {handleDeleteOrder && selectedOrder?.id && (
                <Button
                  id="btn-delete-order-modal"
                  onClick={() => {
                    handleDeleteOrder(selectedOrder.id!);
                    onClose();
                  }}
                  variant="outline"
                  className="border-rose-300 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl px-4 h-11 font-bold transition-all active:scale-[0.96] text-sm"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  {language === 'bm' ? 'Padam Tempahan' : 'Delete Order'}
                </Button>
              )}
            </div>
          )}
          <Button
            id="btn-close-detail"
            variant="ghost"
            onClick={onClose}
            className="text-muted-foreground hover:bg-secondary/60 dark:hover:bg-secondary rounded-xl px-5 h-11 font-bold text-sm ml-auto dark:text-muted-foreground"
          >
            {t('close')}
          </Button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
