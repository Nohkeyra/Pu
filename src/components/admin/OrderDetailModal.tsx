import { calculateOrderCharges, isSelfPickup, validCharge, validServiceRate } from '@/lib/orderCharges';
import { canViewRiderTracking } from '@/lib/riderTracking';
import React, { useRef, useState, useEffect } from 'react';
import { getApiUrl } from '@/lib/api';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { X, Loader2, CheckCircle, XCircle, Send, Copy, Trash2, Truck, MapPin, FileText } from 'lucide-react';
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
import { formatAdminEvent, getAdminOfficialInvoiceNo, getAdminOrderPax, getAdminOrderSessions } from '@/lib/adminOrderFilters';
import { hasIndividualInvoice, type BillingMode } from '@/lib/billingMode';
import { BillingModeField } from './BillingModeField';

interface OrderDetailModalProps {
  onReadOrder?: (order: Order) => void;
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
  handleRejectCancellation: (id: string) => Promise<void> | void;
  handleApprove: (id: string) => Promise<void> | void;
  handleRejectOrder: (id: string) => Promise<void> | void;
  handleUpdateStatus?: (id: string, status: string) => Promise<void> | void;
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
  onUpdatePaymentStatus?: (orderId: string, paymentStatus: 'unpaid' | 'paid', paymentReference?: string) => Promise<boolean>;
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

export function OrderDetailModal({
  onReadOrder,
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
  handleRejectCancellation,
  handleApprove,
  handleRejectOrder,
  handleUpdateStatus,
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

  useOverlayAccessibility({ isOpen, onClose, containerRef: modalRef });

  if (!isOpen) return null;

  const safeMeals = Array.isArray(selectedOrder?.meals) ? selectedOrder.meals : [];
  const rawQty = Number(selectedOrder?.quantity ?? selectedOrder?.guests ?? 0);
  const safeQuantity = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
  const foodSubtotal = safeMeals.reduce((total, meal) => {
    const price = parseFloat(prices[meal] || '0');
    return total + (Number.isFinite(price) && price > 0 ? Math.round(price * 100) / 100 : 0) * safeQuantity;
  }, 0);
  const pickup = isSelfPickup(selectedOrder?.delivery);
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
      <div className="absolute inset-0 bg-deep-forest/80 backdrop-blur-md" />

      <motion.div
        ref={modalRef}
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-3xl max-h-[85dvh] bg-[var(--ui-surface)] dark:bg-[var(--ui-canvas)] border border-stone-200 dark:border-stone-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden relative text-stone-900 dark:text-stone-100"
        onClick={(e) => e.stopPropagation()}
        id="order-detail-dialog-container"
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-white/60 dark:bg-stone-900/60 backdrop-blur-md shrink-0"
          id="order-detail-header"
        >
          <div className="flex-1 min-w-0 pr-4">
            <h2
              id="order-detail-title"
              className="text-lg md:text-xl font-display font-bold text-deep-forest dark:text-white truncate"
            >
              {t('order_details')}
            </h2>
            {selectedOrder && onReadOrder && (
              <Button
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => {
                  onClose();
                  onReadOrder(selectedOrder);
                }}
              >
                {language === 'bm' ? 'Ringkasan pesanan' : 'Order summary'}
              </Button>
            )}
            {selectedOrder && (
              <div className="flex items-center gap-2 mt-1">
                <p className="text-xs md:text-sm text-stone-500 dark:text-stone-400 font-sans font-medium">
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
                    className="p-1 rounded-md hover:bg-stone-200/60 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
                    title="Copy ID"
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
            className="rounded-full hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors shrink-0"
            aria-label="Close"
            id="order-detail-close-btn"
          >
            <X className="w-5 h-5 text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-100" />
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
                <div className="bg-white dark:bg-[var(--ui-canvas)] p-3 sm:p-4 rounded-xl border border-stone-200/80 dark:border-stone-800/80 shadow-sm space-y-3">
                  {[
                    {
                      label: t('admin_event_date'),
                      value: formatAdminEvent(selectedOrder, language) || '—',
                    },
                    {
                      label: t('admin_guest_count'),
                      value: getAdminOrderPax(selectedOrder) ? `${getAdminOrderPax(selectedOrder)} pax` : '—',
                    },
                    {
                      label: t('admin_serving'),
                      value: getAdminOrderSessions(selectedOrder).map((session) => t(`admin_${session}`)).join(' · ') || safeMeals.join(', ') || '—',
                    },
                    {
                      label: 'MENU DETAILS :',
                      value:
                        selectedOrder.menu ||
                        (selectedOrder.dishes && selectedOrder.dishes.length > 0
                          ? selectedOrder.dishes.join(', ')
                          : '-'),
                    },
                    {
                      label: 'PREPARATION TYPE :',
                      value:
                        selectedOrder.preparationType === 'meal_box'
                          ? 'Meal Box'
                          : selectedOrder.preparationType === 'buffet'
                            ? 'Buffet'
                            : '-',
                    },
                    {
                      label: t('admin_location'),
                      value: selectedOrder.location?.trim() || t('admin_location_missing'),
                    },
                    ...(selectedOrder.locationDetails?.trim()
                      ? [{ label: t('admin_location_details'), value: selectedOrder.locationDetails.trim() }]
                      : []),
                    {
                      label: t('admin_fulfilment'),
                      value: t(pickup ? 'admin_pickup' : 'admin_delivery'),
                    },
                    {
                      label: 'SUBMITTED DATE :',
                      value: formatDateTimeDisplay(selectedOrder.createdAt),
                    },
                    {
                      label: 'CLIENT / ORGANIZATION :',
                      value: selectedOrder.to || selectedOrder.company || '-',
                    },
                    {
                      label:
                        language === 'bm'
                          ? 'KOD SYARIKAT PETRONAS :'
                          : 'PETRONAS COMPANY CODE :',
                      value: getVerifiedOrderCompanyCode(selectedOrder) || '-',
                    },
                    selectedOrder.department
                      ? {
                          label: language === 'bm' ? 'DEPARTMENT :' : 'DEPARTMENT :',
                          value: selectedOrder.department,
                        }
                      : null,
                    {
                      label: language === 'bm' ? 'ATTN :' : 'ATTN :',
                      value: selectedOrder.attn || '-',
                    },
                    {
                      label: language === 'bm' ? 'CONTACT PERSON :' : 'CONTACT PERSON :',
                      value: selectedOrder.name || '-',
                    },
                    {
                      label: language === 'bm' ? 'CONTACT NUMBER :' : 'CONTACT NUMBER :',
                      value: selectedOrder.contact || '-',
                    },
                    selectedOrder.email
                      ? {
                          label: language === 'bm' ? 'EMAIL ADDRESS :' : 'EMAIL ADDRESS :',
                          value: selectedOrder.email,
                        }
                      : null,
                    selectedOrder.notes
                      ? {
                          label: language === 'bm' ? 'NOTES :' : 'NOTES :',
                          value: selectedOrder.notes,
                        }
                      : null,
                  ]
                    .filter(Boolean)
                    .map((field, idx) => (
                      <div
                        key={idx}
                        className="pb-3 border-b border-stone-100 dark:border-stone-800/80 last:border-0 last:pb-0"
                      >
                        <span className="text-xs font-bold text-orange-600 dark:text-orange-400 uppercase tracking-widest block mb-1.5">
                          {field!.label}
                        </span>
                        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-snug break-words max-w-[70ch] whitespace-pre-line">
                          {field!.value}
                        </p>
                      </div>
                    ))}
                </div>
              </div>

              {/* Sidebar section: Status & Pricing */}
              <div className="min-w-0 space-y-3">
                {/* Status Banner */}
                <div className="p-3 sm:p-4 rounded-xl bg-white dark:bg-[var(--ui-canvas)] border border-stone-200/80 dark:border-stone-800/80 shadow-sm space-y-3">
                  <span className="text-xs font-bold text-stone-500 dark:text-stone-400 uppercase tracking-widest block">
                    Status
                  </span>
                  <div className="flex items-center justify-between">
                    {getStatusBadge(selectedOrder.status)}
                  </div>
                  {handleUpdateStatus &&
                    selectedOrder.id &&
                    ['approved', 'billed', 'in_transit', 'delivered'].includes(
                      selectedOrder.status?.toLowerCase() || ''
                    ) && (
                      <div className="pt-3 border-t border-stone-100 dark:border-stone-800/80 space-y-2">
                        <span className="text-xs font-bold text-stone-500 dark:text-stone-400 uppercase tracking-widest block">
                          {language === 'bm' ? 'Kemaskini Penghantaran :' : 'Update Delivery :'}
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            size="sm"
                            disabled={
                              isApproving ||
                              !['approved', 'billed'].includes(
                                selectedOrder.status?.toLowerCase() || ''
                              )
                            }
                            onClick={() => handleUpdateStatus(selectedOrder.id!, 'in_transit')}
                            className="bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold h-9 flex items-center justify-center gap-1.5"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>{language === 'bm' ? 'Dalam Perjalanan' : 'In Transit'}</span>
                          </Button>
                          <Button
                            size="sm"
                            disabled={
                              isApproving || selectedOrder.status?.toLowerCase() === 'delivered'
                            }
                            onClick={() => handleUpdateStatus(selectedOrder.id!, 'delivered')}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold h-9 flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>
                              {language === 'bm' ? 'Dihantar / Selesai' : 'Mark Delivered'}
                            </span>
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

                {/* Payment Status */}
                {selectedOrder?.id &&
                  ['billed', 'in_transit', 'delivered', 'completed'].includes(selectedOrder.status || '') && (
                    <div className="p-3 sm:p-4 rounded-xl bg-white dark:bg-[var(--ui-canvas)] border border-stone-200/80 dark:border-stone-800/80 shadow-sm space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-stone-500 dark:text-stone-400 uppercase tracking-widest">
                          {t('payment_status')}
                        </span>
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${
                            selectedOrder.paymentStatus === 'paid'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                              : selectedOrder.paymentStatus === 'payment_submitted'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                                : 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          {selectedOrder.paymentStatus === 'paid'
                            ? t('payment_paid')
                            : selectedOrder.paymentStatus === 'payment_submitted'
                              ? t('payment_submitted')
                              : t('payment_unpaid')}
                        </span>
                      </div>
                      {selectedOrder.paymentStatus === 'paid' && (
                        <div className="text-xs text-stone-600 dark:text-stone-400 space-y-0.5">
                          <p className="font-medium text-stone-700 dark:text-stone-300">
                            {selectedOrder.paymentVerifiedBy === 'payment_advice'
                              ? t('verified_by_payment_advice')
                              : t('verified_by_admin')}
                          </p>
                          {selectedOrder.paidAt && (
                            <p>{new Date(selectedOrder.paidAt).toLocaleString(language === 'bm' ? 'ms-MY' : 'en-MY')}</p>
                          )}
                        </div>
                      )}
                      {onUpdatePaymentStatus && (
                        <Button
                          size="sm"
                          variant={selectedOrder.paymentStatus === 'paid' ? 'outline' : 'default'}
                          disabled={isUpdatingPayment}
                          onClick={async () => {
                            if (!selectedOrder.id || isUpdatingPayment) return;
                            setIsUpdatingPayment(true);
                            try {
                              const nextStatus = selectedOrder.paymentStatus === 'paid' ? 'unpaid' : 'paid';
                              await onUpdatePaymentStatus(selectedOrder.id, nextStatus);
                            } finally {
                              setIsUpdatingPayment(false);
                            }
                          }}
                          className="w-full min-h-[44px] rounded-xl text-xs font-bold"
                        >
                          {selectedOrder.paymentStatus === 'paid' ? t('mark_as_unpaid') : t('mark_as_paid')}
                        </Button>
                      )}
                    </div>
                  )}
                {invoiceNo && (
                  <section className="admin-overview-panel admin-detail-invoice">
                    <h3>{t('admin_invoice_summary')}</h3>
                    <dl><dt>{t('admin_invoice_number')}</dt><dd>{invoiceNo}</dd></dl>
                    {onPreviewInvoice && selectedOrder.id && (
                      <Button variant="outline" onClick={() => onPreviewInvoice(selectedOrder)}>
                        <FileText size={16} aria-hidden="true" /> {t('admin_preview_invoice')}
                      </Button>
                    )}
                    {archiveAuthHeaders && onPreviewRevision && selectedOrder.id && getAdminOfficialInvoiceNo(selectedOrder) && (
                      <InvoiceHistory key={selectedOrder.id} order={selectedOrder} t={t} language={language} authHeaders={archiveAuthHeaders} onPreview={onPreviewRevision} />
                    )}
                  </section>
                )}

                {/* Pricing and Grand Total */}
                <div className="p-3 sm:p-4 rounded-xl bg-white dark:bg-[var(--ui-canvas)] border border-stone-200/80 dark:border-stone-800/80 shadow-sm space-y-3">
                  <h4 className="font-bold text-stone-900 dark:text-white border-b border-stone-100 dark:border-stone-800/80 pb-3 uppercase tracking-wider text-xs">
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
                          <Label className="text-xs text-stone-600 dark:text-stone-400 font-bold uppercase tracking-wide">
                            {pricingMealLabels[meal] ? t(pricingMealLabels[meal]) : meal}
                          </Label>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-stone-400">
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
                              className="pl-11 h-11 bg-stone-50 dark:bg-stone-900/60 border-stone-200 dark:border-stone-800 text-stone-900 dark:text-white text-base font-bold rounded-xl focus:ring-orange-500/20 tabular-nums"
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
                    <p className="text-xs text-stone-500">{language === 'bm' ? 'Maklumkan pelanggan sebelum mengenakan caj.' : 'Inform the customer before applying charges.'}</p>
                  </div>
                  {/* Total Preview */}
                  <div className="p-4 bg-orange-500/5 dark:bg-orange-500/10 rounded-xl border border-orange-500/20">
                    <div className="flex justify-between text-xs"><span>{language === 'bm' ? 'Jumlah makanan' : 'Food subtotal'}</span><span>RM {charges.foodSubtotal.toFixed(2)}</span></div>
                    {charges.deliveryCharge > 0 && <div className="flex justify-between text-xs"><span>{language === 'bm' ? 'Penghantaran' : 'Delivery'}</span><span>RM {charges.deliveryCharge.toFixed(2)}</span></div>}
                    {charges.serviceChargeAmount > 0 && <div className="flex justify-between text-xs"><span>Service Charge ({charges.serviceChargeRate}%)</span><span>RM {charges.serviceChargeAmount.toFixed(2)}</span></div>}
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs font-bold text-stone-500 dark:text-stone-400 uppercase tracking-widest">
                        {t('grand_total')}:
                      </span>
                      <span className="text-xl sm:text-2xl font-black text-orange-600 dark:text-orange-400 tabular-nums">
                        RM {computedGrandTotal.toFixed(2)}
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 italic leading-relaxed font-medium">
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
            <div className="h-full flex flex-col items-center justify-center space-y-4 text-stone-400">
              <WawasanLoader size={64} />
              <p className="font-semibold text-xs tracking-widest text-amber-800 dark:text-amber-400 uppercase animate-pulse">
                Loading order details...
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          className="px-4 py-3 border-t border-stone-200 dark:border-stone-800 bg-white/60 dark:bg-stone-900/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 shrink-0"
          id="order-detail-footer"
        >
          {selectedOrder && (
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              {selectedOrder?.status === 'cancel_requested' ? (
                <>
                  <Button
                    id="btn-approve-cancellation"
                    onClick={() => selectedOrder.id && handleCancelOrderAdmin(selectedOrder.id)}
                    disabled={isApproving}
                    className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl px-5 h-11 font-bold shadow-sm transition-all active:scale-[0.96] text-sm"
                  >
                    {isApproving ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <CheckCircle className="w-4 h-4 mr-2" />
                    )}
                    {t('approve_cancellation') || 'Approve Cancellation'}
                  </Button>
                  <Button
                    id="btn-reject-cancellation"
                    onClick={() => selectedOrder.id && handleRejectCancellation(selectedOrder.id)}
                    disabled={isApproving}
                    variant="outline"
                    className="border-rose-300 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl px-5 h-11 font-bold transition-all active:scale-[0.96] text-sm"
                  >
                    <XCircle className="w-4 h-4 mr-2" />
                    {t('reject_cancellation') || 'Reject Cancellation'}
                  </Button>
                </>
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
                    onClick={() => selectedOrder?.id && handleRejectOrder(selectedOrder.id)}
                    disabled={isApproving}
                    variant="outline"
                    className="border-rose-300 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl px-5 h-11 font-bold transition-all active:scale-[0.96] text-sm"
                  >
                    <XCircle className="w-4 h-4 mr-2" />
                    {t('reject_order') || 'Reject Order'}
                  </Button>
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
                    {t('send_invoice') || 'Send Invoice'}
                  </Button>
                  <Button
                    id="btn-cancel-order"
                    onClick={() => selectedOrder?.id && handleCancelOrderAdmin(selectedOrder.id)}
                    variant="outline"
                    className="border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl px-4 h-11 font-bold transition-all active:scale-[0.96] text-sm"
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
            className="text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 rounded-xl px-5 h-11 font-bold text-sm ml-auto"
          >
            {t('close')}
          </Button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
