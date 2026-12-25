import { canViewRiderTracking, getDeliveryStage } from '@/lib/riderTracking';
import { isActiveCustomerBooking, rankCustomerBookings } from '@/lib/customerBookingFocus';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { TrackingMapOrigin } from '@/components/delivery/RiderMapReveal';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/EmptyState';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import { OrderListSkeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { useToast } from '@/components/ui/Toast';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { auth } from '@/firebaseConfig';
import { getApiUrl } from '@/lib/api';
import { 
  History, 
  RotateCcw, 
  FileDown, 
  Ban,
  BellRing,
  EyeOff,
  Loader2,
  Utensils, 
  Check,
  MessageCircle,
  Pencil,
  Phone,
  Truck,
  MoreHorizontal,
  ChevronRight
} from 'lucide-react';
import { motion, useMotionValue, useTransform, useReducedMotion, animate, type Variants, type PanInfo } from 'motion/react';
import type { Order } from '@/types';
import { getDisplayInvoiceNo, getOrderDocumentNo, formatDateDisplay } from '@/lib/utils';
import { RESTORAN_CONTACT } from '@/constants/contact';
import { launchWhatsApp } from '@/lib/nativeService';
import { orderGuestCount } from '@/lib/orderCharges';
import { orderMenuLine } from '@/lib/customerOrderDetails';
import { hasIssuedInvoice } from '@/lib/invoiceBatch';
import { canRemindRestaurant } from '@/lib/orderStatus';
import { rejectionReasonText } from '@/lib/rejectionReasons';
import { cancelRequestBlock } from '@/lib/orderCancellation';
import { getOrderEventDate } from '@/lib/orderTimestamp';
import { formatEventDay, formatEventTime } from '@/lib/dateUtils';
import { getMalaysiaTodayISO } from '@/lib/adminKpiStats';
import { useLanguage } from '@/context/LanguageContext';

interface ProfileOrdersTabProps {
  /** The bell with the customer's messages, beside the heading. */
  inbox?: ReactNode;
  orders: Order[];
  isLoadingOrders: boolean;
  language: 'en' | 'bm';
  ordersError?: boolean;
  onRetryOrders?: () => void;
  focusedBookingId?: string;
  selectedOrders: Set<string>;
  isSelectMode: boolean;
  setIsSelectMode: (val: boolean | ((prev: boolean) => boolean)) => void;
  setShowCombineModal: (val: boolean) => void;
  handleToggleOrderSelect: (id: string) => void;
  handleSelectAllForCombine: () => void;
  onReorder: (order: Order) => void;
  handleRemindRestaurant: (order: Order) => Promise<void>;
  pokingOrderId: string | null;
  setPreviewOrder: (order: Order | null) => void;
  /** Opens "Lihat butiran" for one booking. */
  onOpenDetails: (order: Order) => void;
  setConfirmDialog: (val: { type: 'cancel' | 'delete'; orderId: string } | null) => void;
  cancellingOrderId: string | null;
  deletingOrderId: string | null;
  setTrackingOrder?: (order: Order | null, origin?: TrackingMapOrigin) => void;
  t: (en: string, bm: string) => string;
}

// Swipe-to-Reveal Delete Item
interface OrderItemProps {
  order: Order;
  isFocusedBooking: boolean;
  isSelected: boolean;
  isSelectMode: boolean;
  handleToggleOrderSelect: (id: string) => void;
  getStatusBadge: (status?: string) => React.ReactNode;
  onReorder: (order: Order) => void;
  setPreviewOrder: (order: Order | null) => void;
  /** Opens "Lihat butiran" for one booking. */
  onOpenDetails: (order: Order) => void;
  handleRemindRestaurant: (order: Order) => Promise<void>;
  pokingOrderId: string | null;
  setTrackingOrder?: (order: Order | null, origin?: TrackingMapOrigin) => void;
  setConfirmDialog: (val: { type: 'cancel' | 'delete'; orderId: string } | null) => void;
  setEditingOrder?: (order: Order) => void;
  cancellingOrderId: string | null;
  deletingOrderId: string | null;
  t: (en: string, bm: string) => string;
  itemVariants: Variants;
}

function OrderItem({
  order,
  isFocusedBooking,
  isSelected,
  isSelectMode,
  handleToggleOrderSelect,
  getStatusBadge,
  onReorder,
  setPreviewOrder,
  onOpenDetails,
  handleRemindRestaurant,
  pokingOrderId,
  setTrackingOrder,
  setConfirmDialog,
  setEditingOrder,
  cancellingOrderId,
  deletingOrderId,
  t,
  itemVariants
}: OrderItemProps) {
  const [actionsOpen, setActionsOpen] = useState(false);
  const { t: text } = useLanguage();
  const lang = t('en', 'bm') === 'bm' ? 'bm' : 'en';
  const cancelBlock = cancelRequestBlock(order);
  // Nothing is left to cancel once the day of the event has passed.
  const eventDate = getOrderEventDate(order);
  const eventDay = eventDate ? formatEventDay(eventDate, lang) : null;
  const eventTime = formatEventTime(order.time);
  const isUpcoming = (eventDate ?? '') >= getMalaysiaTodayISO();
  const cardRef = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const swipeOpacity = useTransform(x, [-100, -50, 0], [1, 0, 0]);
  const swipeScale = useTransform(x, [-100, -50, 0], [1, 0.8, 0.5]);
  const displayReference = getDisplayInvoiceNo(order, t('Not invoiced yet', 'Belum berinvois'));
  const bookingReferenceLabel = t('Booking reference', 'Nombor rujukan');
  const documentNo = getOrderDocumentNo(order);
  const menu = orderMenuLine(order);
  // The status already says it was rejected; this line only says why. The details hold the whole sentence.
  const rejectionReason = (order.status || '').toLowerCase() === 'rejected' ? rejectionReasonText(order.rejectionReasonCode, lang) : undefined;
  const trackOrder = order.id && canViewRiderTracking(order.status) && getDeliveryStage(order) === 'on_the_way' ? setTrackingOrder : undefined;

  useEffect(() => {
    if (!isFocusedBooking || !cardRef.current) return;
    cardRef.current.focus({ preventScroll: true });
    cardRef.current.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [isFocusedBooking]);
  
  const isDeletable = Boolean(order.id && (order.status || '').toLowerCase() === 'billed');

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x < -80 && isDeletable) {
      // Trigger delete action
      setConfirmDialog({ type: 'delete', orderId: order.id! });
      // Snap back instantly since it will open a dialog or get deleted
      animate(x, 0, { type: 'spring', stiffness: 300, damping: 30 });
    } else {
      // Snap back
      animate(x, 0, { type: 'spring', stiffness: 300, damping: 30 });
    }
  };

  return (
    <motion.div variants={itemVariants} className="profile-order relative w-full overflow-hidden touch-pan-y">
      {/* Background Actions (Revealed on Swipe only when deletable) */}
      {isDeletable && (
        <div className="absolute inset-y-0 right-0 w-32 bg-rose-600 rounded-xl flex items-center justify-end px-6 z-0">
          <motion.div 
            className="flex flex-col items-center justify-center text-white"
            style={{ opacity: swipeOpacity, scale: swipeScale }}
          >
            <EyeOff className="w-6 h-6 mb-1" />
            <span className="text-xs font-bold">{t('Hide', 'Sorok')}</span>
          </motion.div>
        </div>
      )}

      {/* Foreground Draggable Card */}
      <motion.div
        ref={cardRef}
        role={isFocusedBooking ? 'group' : undefined}
        aria-label={isFocusedBooking ? `${bookingReferenceLabel} ${order.id}` : undefined}
        tabIndex={isFocusedBooking ? -1 : undefined}
        drag={isDeletable && !isSelectMode ? "x" : false}
        dragConstraints={{ left: -100, right: 0 }}
        dragElastic={0.2}
        onDragEnd={handleDragEnd}
        style={{ x }}
        className={`profile-order-card relative z-10 transition-colors ${isFocusedBooking ? 'outline-2 -outline-offset-2 outline-[var(--ui-action)]' : ''} ${
          isSelected
            ? 'bg-card/50 dark:bg-background/30 border-primary/50 ring-2 ring-primary/20 shadow-sm'
            : order.deletedByAdmin
            ? 'bg-rose-50/20 dark:bg-rose-950/10 border-rose-200/80 dark:border-rose-900/40 hover:border-rose-300'
            : 'bg-card border-secondary/80 dark:border-foreground/10 hover:border-secondary dark:hover:border-foreground/20'
        }`}
      >
        {/* Short on purpose (owner, 2026-12-25): when, how many and what. The rest is behind "Lihat butiran". */}
        <div className="profile-order-top">
          <h4 className="profile-order-title">
            {eventDay ? <><span aria-hidden="true">{eventDay.short}</span><span className="sr-only">{eventDay.full}</span> <span className="profile-order-weekday">{eventDay.weekday}</span></> : t('No event date', 'Tiada tarikh majlis')}
          </h4>
          <span className="profile-order-status">{getStatusBadge(order.status)}</span>
        </div>
        <p className="profile-order-meta">
          {[eventTime, `${orderGuestCount(order)?.toLocaleString('en-MY') ?? '–'} ${t('guests', 'orang')}`].filter(Boolean).join(' · ')}
        </p>
        {menu && <p className="profile-order-dishes">{menu}</p>}
        {rejectionReason && <p className="profile-order-reason" data-testid="rejection-reason">{rejectionReason}</p>}
        {order.status === 'cancelled' && Boolean(order.cancellationCharge) && (
          <p className="profile-order-charge">{text('customer_cancel_charge')}: RM {order.cancellationCharge!.toFixed(2)}</p>
        )}
        {isFocusedBooking && displayReference !== order.id && (
          <p className="profile-order-focus-ref">{bookingReferenceLabel} {order.id}</p>
        )}
        <div className="profile-order-footer">
          {/* While choosing invoices to combine, the tick takes the place of "Lihat butiran". */}
          {isSelectMode && order.id ? (
            <label className="profile-order-select">
              <input type="checkbox" checked={isSelected} onChange={() => handleToggleOrderSelect(order.id!)} />
              {t('Select', 'Pilih')}<span className="sr-only"> {eventDay?.full ?? displayReference}</span>
            </label>
          ) : (
            <Button type="button" size="sm" variant="ghost" className="profile-order-details" onClick={() => onOpenDetails(order)}>
              {t('View details', 'Lihat butiran')}<ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </Button>
          )}
          {/* On the card only while the food is on its way; "Lihat butiran" also has it on the day itself. */}
          {trackOrder && (
            <Button type="button" size="sm" variant="primary" aria-label={t('Track Delivery', 'Jejak Penghantaran')}
              onClick={event => trackOrder(order, cardRef.current ? { card: cardRef.current, trigger: event.currentTarget } : undefined)}>
              <Truck className="w-4 h-4 shrink-0" aria-hidden="true" />{t('Track', 'Jejak')}
            </Button>
          )}
          <Dialog open={actionsOpen} onOpenChange={setActionsOpen}>
            <DialogTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="profile-order-more"
                aria-label={t(`Actions for order ${displayReference}`, `Tindakan tempahan ${displayReference}`)}>
                <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
              </Button>
            </DialogTrigger>
            <DialogContent className="profile-order-action-sheet">
              <DialogHeader>
                <DialogTitle>{t('Order actions', 'Tindakan tempahan')}</DialogTitle>
                <DialogDescription>{[eventDay?.short, documentNo].filter(Boolean).join(' · ') || displayReference}</DialogDescription>
              </DialogHeader>
              <div className="profile-order-actions" onClickCapture={(event) => {
                const target = event.target;
                if (target instanceof Element) {
                  const button = target.closest('button');
                  if (button && !button.disabled) setActionsOpen(false);
                }
              }}>
          {(order.status || '').toLowerCase() === 'billed' && order.id && (
            <Button
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDialog({ type: 'delete', orderId: order.id! });
              }}
              disabled={deletingOrderId === order.id}
              variant="outline"
              size="sm"
              className="rounded-lg border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-bold text-xs gap-1.5 h-8 px-3"
            >
              {deletingOrderId === order.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>{t('Hide from my list', 'Sorok dari senarai saya')}</span>
            </Button>
          )}

          <Button
            onClick={(e) => {
              e.stopPropagation();
              onReorder(order);
            }}
            variant="outline"
            size="sm"
            className="rounded-lg border-secondary text-deep-forest dark:text-foreground hover:bg-secondary font-bold text-xs gap-1.5 h-8 px-3"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--ui-action-text)]" />
            <span>{t('Reorder', 'Pesan Semula')}</span>
          </Button>

          <Button
            onClick={(e) => {
              e.stopPropagation();
              setPreviewOrder(order);
            }}
            variant="ghost"
            size="sm"
            className="rounded-lg text-deep-forest dark:text-foreground hover:bg-secondary font-bold text-xs gap-1.5 h-8 px-3"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{text(hasIssuedInvoice(order) ? 'order_details_view_invoice' : 'order_details_view_quotation')}</span>
          </Button>

          <Button
            onClick={(e) => {
              e.stopPropagation();
              const invNo = getOrderDocumentNo(order);
              const formattedDateStr = formatDateDisplay(order.date || order.eventDate || order.dateTime);
              const message = `Salam Restoran Wawasan Pak Usop, saya ingin bertanyakan tentang pesanan${invNo ? ` #${invNo}` : ''} (${order.eventType === 'pejabat' ? 'Jamuan Pejabat' : 'Majlis Katering'}, ${orderGuestCount(order) ?? '-'} pax, Tarikh: ${formattedDateStr}).`;
              launchWhatsApp({
                phone: RESTORAN_CONTACT.whatsappRaw,
                message,
              });
            }}
            variant="outline"
            size="sm"
            className="rounded-lg border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold text-xs gap-1.5 h-8 px-3"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{t('WhatsApp', 'Bantuan WA')}</span>
          </Button>

          {order.id && canRemindRestaurant(order.status) && (
            <Button
              onClick={(e) => {
                e.stopPropagation();
                handleRemindRestaurant(order);
              }}
              disabled={pokingOrderId === order.id}
              variant="outline"
              size="sm"
              className="rounded-lg border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 font-bold text-xs gap-1.5 h-8 px-3"
            >
              {pokingOrderId === order.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BellRing className="w-3.5 h-3.5" />
              )}
              <span>{t('Remind the restaurant', 'Ingatkan restoran')}</span>
            </Button>
          )}

          {order.id && order.status === 'pending' && setEditingOrder && (
            <Button
              onClick={(e) => {
                e.stopPropagation();
                setEditingOrder(order);
              }}
              variant="outline"
              size="sm"
              className="rounded-lg border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 font-bold text-xs gap-1.5 h-8 px-3"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{t('Edit Notes', 'Nota/Masa')}</span>
            </Button>
          )}

          {order.id && cancelBlock === null && (
            <Button
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDialog({ type: 'cancel', orderId: order.id! });
              }}
              disabled={cancellingOrderId === order.id}
              variant="ghost"
              size="sm"
              className="rounded-lg text-red-500 hover:text-red-600 hover:bg-red-500/10 font-bold text-xs gap-1.5 h-8 px-3"
            >
              {cancellingOrderId === order.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
              <span>{text('customer_cancel_send')}</span>
            </Button>
          )}

          {cancelBlock === 'too_late' && isUpcoming && (
            <Button asChild variant="ghost" size="sm" className="rounded-lg font-bold text-xs gap-1.5 min-h-11 h-auto px-3 py-2 whitespace-normal text-left">
              <a href={`tel:+${RESTORAN_CONTACT.phoneRaw}`}>
                <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{text('customer_cancel_too_late')}</span>
              </a>
            </Button>
          )}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function ProfileOrdersTab({
  inbox,
  orders,
  isLoadingOrders,
  language,
  ordersError = false,
  onRetryOrders,
  focusedBookingId,
  selectedOrders,
  isSelectMode,
  setIsSelectMode,
  setShowCombineModal,
  handleToggleOrderSelect,
  handleSelectAllForCombine,
  onReorder,
  handleRemindRestaurant,
  pokingOrderId,
  setPreviewOrder,
  onOpenDetails,
  setConfirmDialog,
  cancellingOrderId,
  deletingOrderId,
  setTrackingOrder,
  t,
}: ProfileOrdersTabProps) {
  const { toast } = useToast();
  const reduceMotion = useReducedMotion();
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [view, setView] = useState<'all' | 'active' | 'history'>('all');
  const ranked = rankCustomerBookings(orders);
  const activeCount = ranked.filter(isActiveCustomerBooking).length;
  const visibleOrders = isSelectMode ? orders : ranked.filter(order => {
    if (view === 'all') return true;
    return isActiveCustomerBooking(order) === (view === 'active');
  });
  const [editNotes, setEditNotes] = useState('');
  const [editTime, setEditTime] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const handleOpenEditModal = (order: Order) => {
    setEditingOrder(order);
    setEditNotes(order.notes || '');
    setEditTime(order.time || '12:00');
  };

  const handleSavePendingEdit = async () => {
    if (!editingOrder || !editingOrder.id) return;
    setIsSavingEdit(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Not authenticated');

      const response = await fetch(getApiUrl('/api/orders/update'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          orderId: editingOrder.id,
          notes: editNotes,
          time: editTime
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update order');
      }

      toast({
        title: t('Order Updated', 'Pesanan Dikemas Kini'),
        description: t('Your order notes and serving time have been updated.', 'Nota dan masa sajian anda telah dikemas kini.'),
        variant: 'success'
      });
      setEditingOrder(null);
    } catch (err: any) {
      console.error('Failed to update pending order:', err);
      toast({
        title: t('Update Failed', 'Gagal Dikemas Kini'),
        description: err.message || t('Could not update order details.', 'Gagal mengemas kini pesanan.'),
        variant: 'error'
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const listVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.08
      }
    }
  };

  const itemVariants: Variants = {
    hidden: { opacity: 0, y: 15, scale: 0.98 },
    visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 300, damping: 24 } }
  };

  const getStatusBadge = (status?: string) => (
    <OrderStatusBadge status={status} language={language} className="order-status-plain" />
  );

  return (
    <Card className="profile-section profile-orders-section bg-card dark:bg-card/40 border border-secondary/80 dark:border-foreground/10 p-5 sm:p-6 shadow-sm space-y-5">
      <CardHeader className="profile-section-header batik-header flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-secondary/80 dark:border-foreground/10 font-sans p-0 space-y-0">
        <div>
          <CardTitle className="text-base sm:text-lg font-bold text-deep-forest dark:text-foreground flex items-center gap-2">
            <History className="w-5 h-5 text-[var(--ui-action-text)]" />
            <span>{t('Your orders', 'Tempahan anda')}</span>
          </CardTitle>
        </div>
        {inbox}

        {orders.length > 1 && (
          <div className="profile-order-tools">
            {!isSelectMode ? (
              <Button
                onClick={() => setIsSelectMode(true)}
                variant="outline"
                size="sm"
                className="rounded-lg border-secondary text-deep-forest dark:text-foreground hover:bg-secondary font-bold text-xs gap-1.5"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>{t('Combine Invoices', 'Gabung Invois')}</span>
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  onClick={handleSelectAllForCombine}
                  variant="ghost"
                  size="sm"
                  className="rounded-lg text-stone hover:bg-secondary font-bold text-xs"
                >
                  {selectedOrders.size === orders.length ? t('Deselect All', 'Batal Semua') : t('Select All', 'Pilih Semua')}
                </Button>
                <Button
                  onClick={() => setIsSelectMode(false)}
                  variant="ghost"
                  size="sm"
                  className="rounded-lg text-stone hover:bg-secondary font-bold text-xs"
                >
                  {t('Done', 'Selesai')}
                </Button>
                {selectedOrders.size > 0 && (
                  <Button
                    onClick={() => setShowCombineModal(true)}
                    size="sm"
                    className="rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs"
                  >
                    {t(`Export ${selectedOrders.size} Invoices`, `Eksport ${selectedOrders.size} Invois`)}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </CardHeader>

      <CardContent className="p-0 pt-0 space-y-4">
      {!isSelectMode && ranked.length > 0 && (
        <div className="profile-order-filters" role="group" aria-label={t('Filter bookings', 'Tapis tempahan')}>
          {([
            { id: 'all', label: t('All', 'Semua'), count: ranked.length },
            { id: 'active', label: t('Active', 'Aktif'), count: activeCount },
            { id: 'history', label: t('History', 'Sejarah'), count: ranked.length - activeCount },
          ] as const).map(({ id, label, count }) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
              {label} <span>{count}</span>
            </button>
          ))}
        </div>
      )}
      {focusedBookingId && !isLoadingOrders && !ordersError && !orders.some((order) => order.id === focusedBookingId) && (
        <p role="status" className="text-sm text-[var(--ui-muted)]">
          {t('This booking is unavailable. Your booking history is shown below.', 'Tempahan ini tidak tersedia. Sejarah tempahan anda dipaparkan di bawah.')}
        </p>
      )}

      {ordersError && (
        <ErrorState
          title={t('Could not load orders', 'Tempahan tidak dapat dimuatkan')}
          description={orders.length
            ? t('Showing previously loaded orders. Check your connection and try again.', 'Memaparkan rekod yang dimuatkan sebelum ini. Semak sambungan dan cuba lagi.')
            : t('Your order history is temporarily unavailable. Check your connection and try again.', 'Sejarah tempahan belum dapat dibaca. Semak sambungan dan cuba lagi.')}
          onRetry={onRetryOrders}
          retryLabel={t('Try again', 'Cuba lagi')}
        />
      )}
      {isLoadingOrders && orders.length === 0 ? (
        <OrderListSkeleton label={t('Loading bookings', 'Memuatkan tempahan')} />
      ) : ordersError && orders.length === 0 ? null : orders.length === 0 ? (
        <EmptyState
          icon={<Utensils className="w-10 h-10 opacity-70" aria-hidden />}
          title={t('No Past Orders Found', 'Tiada Rekod Tempahan')}
          description={t(
            'Your submitted catering bookings will automatically appear here once ordered.',
            'Tempahan katering yang dihantar akan dipaparkan di sini secara automatik.'
          )}
        />
      ) : visibleOrders.length === 0 ? (
        <p role="status" className="text-sm text-[var(--ui-muted)]">{t('No bookings in this view.', 'Tiada tempahan dalam paparan ini.')}</p>
      ) : (
        <motion.div 
          className="profile-order-list"
          variants={listVariants}
          initial={reduceMotion ? false : "hidden"}
          animate="visible"
        >
          {visibleOrders.map((order, idx) => {
            const isSelected = order.id ? selectedOrders.has(order.id) : false;
            return (
              <OrderItem 
                key={order.id || `order-${idx}`}
                order={order}
                isFocusedBooking={Boolean(focusedBookingId && order.id === focusedBookingId)}
                isSelected={isSelected}
                isSelectMode={isSelectMode}
                handleToggleOrderSelect={handleToggleOrderSelect}
                getStatusBadge={getStatusBadge}
                onReorder={onReorder}
                setPreviewOrder={setPreviewOrder}
                onOpenDetails={onOpenDetails}
                handleRemindRestaurant={handleRemindRestaurant}
                pokingOrderId={pokingOrderId}
                setTrackingOrder={setTrackingOrder}
                setConfirmDialog={setConfirmDialog}
                setEditingOrder={handleOpenEditModal}
                cancellingOrderId={cancellingOrderId}
                deletingOrderId={deletingOrderId}
                t={t}
                itemVariants={itemVariants}
              />
            );
          })}
        </motion.div>
      )}

      {/* Edit Pending Order Modal */}
      <Dialog open={!!editingOrder} onOpenChange={(open: boolean) => !open && setEditingOrder(null)}>
        <DialogContent className="profile-order-edit-sheet max-w-md bg-card border-secondary dark:border-foreground/10 text-deep-forest dark:text-foreground rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Pencil className="w-4 h-4 text-amber-500" />
              <span>{t('Update order notes & serving time', 'Kemas kini nota & masa sajian')}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {t('Modify special notes or serving time before the restaurant confirms this order.', 'Tukar arahan khas atau masa sajian sebelum restoran mengesahkan tempahan ini.')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-order-time" className="text-sm font-semibold">{t('Serving time', 'Masa sajian')}</Label>
              <Input 
                type="time"
                id="profile-order-time"
                value={editTime}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditTime(e.target.value)}
                className="rounded-xl h-11 font-sans"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-order-notes" className="text-sm font-semibold">{t('Special notes', 'Nota tambahan')}</Label>
              <Textarea
                id="profile-order-notes"
                value={editNotes}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setEditNotes(e.target.value)}
                placeholder={t('Type special instructions (e.g. less spicy)', 'Taip arahan khas (cth: kurang pedas)')}
                className="rounded-xl min-h-[90px] font-sans"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setEditingOrder(null)}
              className="rounded-xl border-secondary font-bold text-xs"
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button
              onClick={handleSavePendingEdit}
              disabled={isSavingEdit}
              className="rounded-xl font-bold text-xs gap-1.5"
            >
              {isSavingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{t('Save changes', 'Simpan perubahan')}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </CardContent>
    </Card>
  );
}
