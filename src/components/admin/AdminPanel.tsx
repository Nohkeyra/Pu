import { getOrderStatus } from '@/lib/orderStatus';
import { showConfirm } from '@/lib/nativeService';
import { billingConfirmation } from '@/lib/adminConfirmations';
import { withBatchFinanceEmail } from '@/lib/invoiceRecipients';
import { calculateOrderCharges, isSelfPickup, mealGuestCount, validCharge, validServiceRate } from '@/lib/orderCharges';
import {
  useRememberedState,
  useRememberedPageScroll,
  adminViewScope,
  clearRememberedViews,
} from '@/hooks/ui/useRememberedView';
import { OrderReadingCard } from './OrderReadingCard';
import { useEffect, useLayoutEffect, useState, useMemo, useRef, useCallback, Suspense } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { usePullToRefresh } from '@/hooks/ui/usePullToRefresh';
import { DeletedOrdersDialog } from './DeletedOrdersDialog';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import ScheduleSwitch from './ScheduleSwitch';
import { AlertTriangle, ArchiveRestore, ArrowLeft, CalendarDays, ChevronRight, CirclePlus, Ellipsis, FileText, House, Mail, RefreshCw, Share2, Utensils, X } from 'lucide-react';
import { useShareOrderLink } from '@/hooks/ui/useShareOrderLink';
import { useToast } from '@/components/ui/Toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import WawasanLoader from '@/components/brand/WawasanLoader';
import { OrderListSkeleton } from '@/components/ui/Skeleton';
import BrandLogo from '@/components/brand/BrandLogo';
import { getApiUrl } from '@/lib/api';
import type { Order } from '@/types';
import { AdminHeader } from './AdminHeader';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminTablesTab } from './AdminTablesTab';
import AdminMenuTab from './AdminMenuTab';
import { AdminOverview } from './AdminOverview';
import AdminPaymentAdviceTab from './AdminPaymentAdviceTab';
import { AdminOrderSearch, type AdminOrderLayout, type AdminOrderSearchState } from './AdminOrderSearch';
import { getMalaysiaTodayISO } from '@/lib/adminKpiStats';
import { adminNavigationDestination, adminViewTitleKey, isAdminMoreSubpage, parseAdminView, type AdminView } from '@/lib/adminViews';
import { filterAdminOrders, getAdminConflictOrderIds, getAdminOfficialInvoiceNo, matchesAdminOrderFilter, type AdminScheduleRange } from '@/lib/adminOrderFilters';
import '../ui/presentation.css';
import './admin-panel.css';

// Hooks
import { useAdminOrders } from '@/hooks/admin/useAdminOrders';
import { usePaymentAdvice } from '@/hooks/admin/usePaymentAdvice';
import { ErrorState } from '@/components/ui/ErrorState';
import { useAdminPdf } from '@/hooks/admin/useAdminPdf';
import { useAdminMessaging } from '@/hooks/admin/useAdminMessaging';
import { useBillingDefaults } from '@/hooks/admin/useBillingDefaults';
import { CancelOrderDialog } from './CancelOrderDialog';
import { OrderMessageDialog } from './OrderMessageDialog';
import { InvoiceBatchDialog } from './InvoiceBatchDialog';
import { hasIndividualInvoice, orderBillingMode, type BillingMode } from '@/lib/billingMode';
import { lazyWithRetry } from '@/lib/lazyWithRetry';

const OrderDetailModal = lazyWithRetry(
  () => import('./OrderDetailModal').then((m) => ({ default: m.OrderDetailModal })),
  'OrderDetailModal'
);
const SendInvoiceModal = lazyWithRetry(
  () => import('./SendInvoiceModal').then((m) => ({ default: m.SendInvoiceModal })),
  'SendInvoiceModal'
);
const AdminPdfShareModal = lazyWithRetry(
  () => import('./AdminPdfShareModal').then((m) => ({ default: m.AdminPdfShareModal })),
  'AdminPdfShareModal'
);
const DeliveryMap = lazyWithRetry(
  () => import('../delivery/DeliveryMap').then((m) => ({ default: m.DeliveryMap })),
  'DeliveryMap'
);

const adminDestinations = [
  { id: 'today', icon: House },
  { id: 'orders', icon: FileText },
  { id: 'schedule', icon: CalendarDays },
  { id: 'more', icon: Ellipsis },
] as const;

type AdminDestination = AdminView;

export default function AdminPanel({
  adminToken,
  onLogout,
  notice,
}: {
  adminToken?: string;
  onLogout?: () => void | Promise<void>;
  /** A warning about the session. It sits under the top bar, which keeps clear of the status bar. */
  notice?: React.ReactNode;
}) {
  const { t, language, setLanguage } = useLanguage();
  const { shareOrder, isSharing } = useShareOrderLink();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const reduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view');
  const activeTab = parseAdminView(view);
  const isMoreSubpage = isAdminMoreSubpage(activeTab);
  const currentDestination = adminNavigationDestination(activeTab);
  const pageTitleKey = adminViewTitleKey(activeTab);
  const mainRef = useRef<HTMLDivElement>(null);
  const focusDestination = useRef(false);
  const goTo = (next: AdminDestination) => {
    if (next === activeTab) return;
    focusDestination.current = true;
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (next === 'today') params.delete('view');
      else params.set('view', next);
      return params;
    });
  };
  useEffect(() => {
    if (focusDestination.current) {
      mainRef.current?.focus({ preventScroll: true });
      focusDestination.current = false;
    }
  }, [activeTab]);

  const [today, setToday] = useState(() => getMalaysiaTodayISO());
  useEffect(() => {
    const updateToday = () => setToday(getMalaysiaTodayISO());
    const timer = window.setInterval(updateToday, 30_000);
    document.addEventListener('visibilitychange', updateToday);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateToday);
    };
  }, []);
  const [scheduleRange, setScheduleRange] = useState<AdminScheduleRange>('today');
  const viewScope = adminViewScope(adminToken);
  const [readingOrder, setReadingOrder] = useState<Order | null>(null);
  const logout = async () => {
    await onLogout?.();
    clearRememberedViews(viewScope);
  };

  const {
    orders,
    conflicts,
    loading,
    ordersError,
    isApproving,
    fetchOrders,
    fetchConflicts,
    dismissConflict,
    handleUpdateOrderStatus,
    handleUpdatePaymentStatus,
    handleUpdateDeliveryStage,
    handleDeleteOrder,
    handleBatchDelete,
    authHeaders,
  } = useAdminOrders({
    adminToken,
    onLogout: () => {
      void logout();
    },
    toast,
    t,
    language,
  });

  const {
    isPreviewOpen,
    setIsPreviewOpen,
    previewPdfUrl,
    previewFileName,
    isGeneratingConsolidated,
    consolidatedInvoiceNo,
    setConsolidatedInvoiceNo,
    showConsolidateModal,
    setShowConsolidateModal,
    handlePreviewPDF,
    handleDownloadPDF,
    prepareConsolidateModal,
    handleGenerateConsolidatedInvoice,
    previewConsolidatedInvoice,
  } = useAdminPdf({ t, language, toast, authHeaders });
  const { defaultModeFor, setClientDefault, savingDefault } = useBillingDefaults({
    authHeaders, toast, language, enabled: Boolean(adminToken),
  });

  const {
    isSendDialogOpen,
    setIsSendDialogOpen,
    sendOrder,
    recipientEmail,
    setRecipientEmail,
    recipientCc,
    setRecipientCc,
    recipientPhone,
    setRecipientPhone,
    submissionMode,
    setSubmissionMode,
    collectorEligible,
    setCollectorEligible,
    supportingFiles,
    addSupportingFiles,
    removeSupportingFile,
    sendingEmail,
    emailPreview,
    emailPdfUrl,
    preparingEmail,
    prepareEmailPreview,
    openEmailAttachment,
    openSendDialog: openInvoiceSender,
    handleSendEmail,
    handleSendWhatsApp,
  } = useAdminMessaging({ t, language, toast, authHeaders });

  const detailOrigin = useRef<HTMLElement | null>(null);
  const trackingOrigin = useRef<HTMLElement | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [messaging, setMessaging] = useState<Order | null>(null);
  const openCancelDialog = (orderId: string) => {
    const order = orders.find((candidate) => candidate.id === orderId);
    if (!order) return;
    // The detail sheet lies above every dialog.
    setIsDetailOpen(false);
    setCancelling(order);
  };
  const openSendDialog = (order: Order, mode?: 'payment_reminder') => {
    setIsDetailOpen(false);
    openInvoiceSender(withBatchFinanceEmail(order, orders), mode);
  };
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null);
  useEffect(() => {
    const openRequestedOrder = () => {
      const requested = sessionStorage.getItem('wawasan_open_rider_order');
      const match = requested ? orders.find((order) => order.id === requested) : null;
      if (match) {
        sessionStorage.removeItem('wawasan_open_rider_order');
        setTrackingOrder(match);
      }
    };
    openRequestedOrder();
    window.addEventListener('rider:open-order', openRequestedOrder);
    return () => window.removeEventListener('rider:open-order', openRequestedOrder);
  }, [orders]);

  const [prices, setPrices] = useState<Record<string, string>>({});
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [serviceRate, setServiceRate] = useState('0');
  const [billingMode, setBillingMode] = useState<BillingMode>('individual');
  const [statusFilter, setStatusFilter] = useRememberedState<string>(
    viewScope + ':statusFilter',
    'all'
  );
  const [dateFromFilter, setDateFromFilter] = useRememberedState<string>(
    viewScope + ':dateFromFilter',
    ''
  );
  const [dateToFilter, setDateToFilter] = useRememberedState<string>(
    viewScope + ':dateToFilter',
    ''
  );
  const [search, setSearch] = useRememberedState<string>(viewScope + ':orders:search', '');
  const [clientFilter, setClientFilter] = useRememberedState<string>(viewScope + ':tables:clientFilter', 'all');
  const [tablePage, setTablePage] = useRememberedState<number>(viewScope + ':tables:currentPage', 1);
  const [preferredLayout, setPreferredLayout] = useRememberedState<AdminOrderLayout | 'auto'>(viewScope + ':orders:layout', 'auto');
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const update = () => setCompact(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const layout = preferredLayout === 'auto' ? (compact ? 'list' : 'table') : preferredLayout;
  const setOrderFilters = (filters: Partial<AdminOrderSearchState>) => {
    setTablePage(1);
    if (filters.search !== undefined) setSearch(filters.search);
    if (filters.status !== undefined) setStatusFilter(filters.status);
    if (filters.client !== undefined) setClientFilter(filters.client);
    if (filters.from !== undefined) setDateFromFilter(filters.from);
    if (filters.to !== undefined) setDateToFilter(filters.to);
  };
  const openFilteredOrders = (filter: string) => {
    if (filter !== 'all') setOrderFilters({ status: filter, search: '', client: 'all', from: '', to: '' });
    goTo('orders');
  };

  useRememberedPageScroll(viewScope + ':' + activeTab + ':scroll', !loading);

  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  // The export sheet selects orders, then opens the consolidated flow on the next tick;
  // read the selection from a ref so that call sees the committed selection.
  const selectedOrderIdsRef = useRef(selectedOrderIds);
  useLayoutEffect(() => {
    selectedOrderIdsRef.current = selectedOrderIds;
  }, [selectedOrderIds]);
  const [showDeleted, setShowDeleted] = useState(false);
  const [orderToolsSlot, setOrderToolsSlot] = useState<HTMLElement | null>(null);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [filterBySameEmail, setFilterBySameEmail] = useState(true);

  const menuRefreshRef = useRef<(() => Promise<void>) | null>(null);
  const registerMenuRefresh = useCallback((fn: () => Promise<void>) => {
    menuRefreshRef.current = fn;
    return () => {
      if (menuRefreshRef.current === fn) menuRefreshRef.current = null;
    };
  }, []);

  const refreshAdminWorkspace = useCallback(async () => {
    const tasks: Promise<unknown>[] = [fetchOrders(true), fetchConflicts()];
    if (menuRefreshRef.current) tasks.push(menuRefreshRef.current());
    await Promise.all(tasks);
  }, [fetchOrders, fetchConflicts]);

  const { pullDistance, isRefreshing } = usePullToRefresh({
    enabled: !loading,
    onRefresh: refreshAdminWorkspace,
  });

  const paymentAdvice = usePaymentAdvice(adminToken);

  const [calendarState, setCalendarState] = useState<{
    ok: boolean;
    error?: string;
    loading: boolean;
  }>({
    ok: false,
    loading: Boolean(adminToken),
  });

  useEffect(() => {
    if (!adminToken) {
      setCalendarState({ ok: false, loading: false });
      return;
    }
    const controller = new AbortController();
    setCalendarState((prev) => ({ ...prev, loading: true }));
    fetch(getApiUrl('/api/diagnostics/calendar'), {
      headers: { Authorization: `Bearer ${adminToken}` },
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        setCalendarState({
          ok: Boolean(res.ok && data?.ok),
          error: data?.message || data?.error,
          loading: false,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCalendarState({
          ok: false,
          error: err instanceof Error ? err.message : 'Calendar diagnostic failed',
          loading: false,
        });
      });

    return () => controller.abort();
  }, [adminToken]);

  const handleApprove = async (orderId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;

    const safeMeals = Array.isArray(order.meals) ? order.meals : [];
    const rawQty = Number(order.quantity ?? order.guests ?? 0);
    const safeQty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;

    if (safeMeals.length === 0 || safeQty <= 0) {
      toast({
        title: language === 'bm' ? 'Data tidak lengkap' : 'Incomplete order data',
        description:
          language === 'bm'
            ? 'Tempahan mesti mempunyai hidangan dan bilangan pax yang sah.'
            : 'Order must have at least one meal and a positive guest count.',
        variant: 'warning',
      });
      return;
    }

    let total = 0;
    const mealPrices: Record<string, number> = {};
    for (const meal of safeMeals) {
      const price = parseFloat(prices[meal] || '0');
      if (!Number.isFinite(price) || price <= 0) {
        toast({
          title: language === 'bm' ? 'Harga tidak sah' : 'Invalid unit price',
          description:
            language === 'bm'
              ? 'Setiap hidangan mesti mempunyai harga positif melebihi RM 0.00.'
              : 'Each meal must have a positive unit price greater than RM 0.00.',
          variant: 'warning',
        });
        return;
      }
      const roundedPrice = Math.round(price * 100) / 100;
      mealPrices[meal] = roundedPrice;
      total += roundedPrice * (mealGuestCount(order, meal) ?? safeQty);
    }

    const deliveryCharge = isSelfPickup(order.delivery) ? 0 : Number(deliveryFee);
    const serviceChargeRate = order.preparationType === 'buffet' ? Number(serviceRate) : 0;
    if (!validCharge(deliveryCharge) || !validServiceRate(serviceChargeRate)) {
      toast({ title: language === 'bm' ? 'Caj tidak sah' : 'Invalid charges', variant: 'warning' });
      return;
    }
    const charges = calculateOrderCharges(total, { ...order, deliveryCharge, serviceChargeRate });
    const heldForConsolidation = billingMode === 'consolidated' && !hasIndividualInvoice(order);
    const existingNonQtInvoiceNo =
      order.invoiceNo && !order.invoiceNo.startsWith('QT') ? order.invoiceNo : undefined;
    let allocatedInvoiceNo = existingNonQtInvoiceNo;
    if (!(await showConfirm(billingConfirmation(order, charges.totalAmount, heldForConsolidation ? 'consolidated' : 'individual', language)))) return;

    const success = await handleUpdateOrderStatus(
      orderId,
      {
        prices: mealPrices,
        deliveryCharge: charges.deliveryCharge,
        serviceChargeRate: charges.serviceChargeRate,
        serviceChargeAmount: charges.serviceChargeAmount,
        totalAmount: charges.totalAmount,
        // Held for a consolidated invoice: prices only, the RW number comes from the invoice page.
        ...(order.invoiceBatchNo ? {} : { billingMode: heldForConsolidation ? 'consolidated' : 'individual' }),
        status: 'billed',
        approvedAt: order.approvedAt || new Date().toISOString(),
        billedAt: order.billedAt || new Date().toISOString(),
      },
      heldForConsolidation
        ? language === 'bm' ? 'Harga disimpan, menunggu invois konsolidasi' : 'Prices saved, waiting for a consolidated invoice'
        : language === 'bm' ? 'Harga ditetapkan & invois dihasilkan' : 'Pricing set & order billed',
      (saved) => {
        if (saved.invoiceNo) allocatedInvoiceNo = saved.invoiceNo;
      },
      // What the price boxes were filled from: the order as it was opened, not the live copy.
      Number((selectedOrder?.id === orderId ? selectedOrder : order).totalAmount ?? 0)
    );

    if (success && heldForConsolidation) {
      setPrices({});
      setSelectedOrder(null);
      setIsDetailOpen(false);
    } else if (success) {
      handleDownloadPDF(
        {
          ...order,
          prices: mealPrices,
          deliveryCharge: charges.deliveryCharge,
          serviceChargeRate: charges.serviceChargeRate,
          serviceChargeAmount: charges.serviceChargeAmount,
          totalAmount: charges.totalAmount,
          invoiceNo: allocatedInvoiceNo || order.invoiceNo,
          status: 'billed',
        },
        true
      );
      setPrices({});
      setSelectedOrder(null);
      setIsDetailOpen(false);
    }
  };

  const openOrderDetail = (order: Order) => {
    detailOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedOrder(order);
    setDeliveryFee(String(isSelfPickup(order.delivery) ? 0 : order.deliveryCharge ?? 0));
    setServiceRate(String(order.preparationType === 'buffet' ? order.serviceChargeRate ?? 0 : 0));
    setBillingMode(order.billingMode ? orderBillingMode(order) : defaultModeFor(order));
    if (order.prices && Object.keys(order.prices).length > 0) {
      const priceStrings = Object.keys(order.prices).reduce(
        (acc, key) => {
          acc[key] = order.prices![key].toString();
          return acc;
        },
        {} as Record<string, string>
      );
      setPrices(priceStrings);
    } else {
      setPrices({});
    }
    setIsDetailOpen(true);
  };

  const getStatusBadge = (status?: string) => (
    <OrderStatusBadge status={status} language={language} />
  );

  const conflictIds = useMemo(() => getAdminConflictOrderIds(conflicts), [conflicts]);
  const filteredOrders = useMemo(() => filterAdminOrders({
    orders, searchTerm: search, statusFilter, clientFilter, dateFromFilter, dateToFilter, today, conflictIds,
  }), [orders, search, statusFilter, clientFilter, dateFromFilter, dateToFilter, today, conflictIds]);
  const clients = useMemo(() => [...new Set(orders.map((order) => order.to).filter(Boolean))].sort(), [orders]);
  const cancelRequests = filteredOrders.filter((order) => matchesAdminOrderFilter(order, 'cancel_requested', today));
  const showOrderData = (!loading && !ordersError) || orders.length > 0;
  const effectiveOrder = selectedOrder?.id
    ? orders.find((order) => order.id === selectedOrder.id) ?? selectedOrder
    : selectedOrder;
  const overviewProps = {
    orders, today, range: scheduleRange, onRangeChange: setScheduleRange, conflictIds,
    onOpenOrder: openOrderDetail,
    onOpenOrders: openFilteredOrders,
    onOpenDelivery: (order: Order) => {
      trackingOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setTrackingOrder(order);
    },
    onOpenSchedule: () => goTo('schedule'),
  };
  const navigation = (
    <nav className="admin-destinations" aria-label={t('admin_nav')}>
      {adminDestinations.map(({ id, icon: Icon }) => (
        <button key={id} type="button" aria-current={currentDestination === id ? 'page' : undefined}
          onClick={() => goTo(id)}>
          <Icon size={19} aria-hidden="true" /> <span>{t(`admin_${id}`)}</span>
        </button>
      ))}
    </nav>
  );

  return (
    <div className="wawasan-admin-shell">
      <motion.div
        aria-hidden={!(pullDistance > 10 || isRefreshing)}
        className="fixed top-0 left-0 right-0 z-[60] flex justify-center pointer-events-none pt-[calc(var(--sat)+1rem)]"
        animate={{
          y: reduceMotion ? 0 : isRefreshing ? 20 : Math.max(0, Math.min(pullDistance - 40, 20)),
          opacity: pullDistance > 10 || isRefreshing ? 1 : 0,
          scale: reduceMotion || pullDistance > 10 || isRefreshing ? 1 : 0.8,
        }}
        transition={reduceMotion ? { duration: 0 } : undefined}
      >
        <div className="bg-card shadow-premium rounded-full px-3.5 py-2 border border-[var(--color-sunshine-cta)]/20 flex items-center gap-2">
          <RefreshCw
            className={`w-4 h-4 text-[var(--ui-action-text)] ${isRefreshing ? 'animate-spin' : ''}`}
          />
          <span className="microcopy-12-upper font-bold text-deep-forest dark:text-[var(--ui-ink)]">
            {isRefreshing
              ? t('admin_refreshing')
              : pullDistance > 80
                ? t('pull_refresh_release')
                : t('pull_refresh_pulling')}
          </span>
        </div>
      </motion.div>

      <aside className="wawasan-admin-sidebar">
        <button type="button" className="admin-brand" onClick={() => goTo('today')}>
          <BrandLogo variant="mark" lightSrc="/assets/brand/wawasan_logo.png" alt="" className="admin-brand-logo" />
          <span className="font-artistic">Restoran Wawasan</span>
        </button>
        {navigation}
        <div className="admin-rail-batik" aria-hidden="true" />
      </aside>

      <AdminHeader
        language={language}
        theme={theme}
        toggleTheme={toggleTheme}
        calendarState={calendarState}
        navigate={navigate}
        t={t}
        title={t(pageTitleKey)}
        onToggleLanguage={() => setLanguage(language === 'bm' ? 'en' : 'bm')}
        onRefresh={() => { void refreshAdminWorkspace(); }}
        refreshDisabled={loading}
        onLogout={logout}
      />

      <div id="admin-content" ref={mainRef} tabIndex={-1} className="wawasan-admin-content">
        {notice}
        {isMoreSubpage && (
          <button className="admin-text-button admin-back" type="button" onClick={() => goTo('more')}><ArrowLeft size={18} aria-hidden="true" />{t('admin_back_more')}</button>
        )}
        {(activeTab !== 'today' || !showOrderData) && (
          <div className="admin-page-heading">
            <h1>{t(pageTitleKey)}</h1>
            {activeTab === 'schedule' && <p>{t('admin_schedule_description')}</p>}
          </div>
        )}
        {activeTab === 'schedule' && <ScheduleSwitch current="list" />}
        {activeTab !== 'menu' && activeTab !== 'more' && activeTab !== 'payment-advice' && loading && !showOrderData && (
          activeTab === 'orders'
            ? <OrderListSkeleton label={t('admin_loading')} count={4} compact className="admin-orders-skeleton" />
            : <div className="admin-loading" role="status"><WawasanLoader size={65} /><p>{t('admin_loading')}</p></div>
        )}
        {activeTab !== 'menu' && activeTab !== 'more' && activeTab !== 'payment-advice' && ordersError && (
          <ErrorState
            title={t('admin_orders_unavailable')}
            description={t(orders.length > 0 ? 'admin_orders_retained' : 'admin_orders_retry')}
            onRetry={() => { void fetchOrders(); }}
            retryLabel={t('admin_retry')}
            className="mb-3"
          />
        )}
        {activeTab === 'payment-advice' && <AdminPaymentAdviceTab advice={paymentAdvice} />}
        {activeTab === 'today' && showOrderData && <AdminOverview {...overviewProps} compact />}
        {activeTab === 'schedule' && showOrderData && <AdminOverview {...overviewProps} />}
        {activeTab === 'more' && (
          <div className="admin-rows">
            <button type="button" className="admin-row-button" onClick={() => navigate('/order')}>
              <CirclePlus aria-hidden="true" size={20} />
              <strong>{t('admin_new_booking')}</strong>
              <ChevronRight aria-hidden="true" size={18} />
            </button>
            <button type="button" className="admin-row-button" onClick={() => goTo('menu')}>
              <Utensils aria-hidden="true" size={20} />
              <strong>{t('admin_menu')}</strong>
              <ChevronRight aria-hidden="true" size={18} />
            </button>
            <button type="button" className="admin-row-button" onClick={() => openFilteredOrders('invoiced')}>
              <FileText aria-hidden="true" size={20} />
              <span>
                <strong>{t('admin_filter_invoiced')}</strong>
                {showOrderData && !ordersError && (
                  <small>
                    {orders.filter((order) => matchesAdminOrderFilter(order, 'invoiced', today)).length} {t('admin_billed_count')}
                    {' · '}
                    {new Set(orders.filter((order) => !order.deletedByAdmin).map(getAdminOfficialInvoiceNo).filter(Boolean)).size} {t('admin_official_invoice_count')}
                  </small>
                )}
              </span>
              <ChevronRight aria-hidden="true" size={18} />
            </button>
            <button type="button" className="admin-row-button" onClick={() => goTo('payment-advice')}>
              <Mail aria-hidden="true" size={20} />
              <strong>
                {t('admin_payment_advice')}
                {paymentAdvice.unreviewedCount > 0 && (
                  <span className="admin-advice-count" aria-label={`${paymentAdvice.unreviewedCount} ${t('admin_advice_unreviewed')}`}>
                    {paymentAdvice.unreviewedCount}
                  </span>
                )}
              </strong>
              <ChevronRight aria-hidden="true" size={18} />
            </button>
            <button type="button" className="admin-row-button" onClick={() => setShowDeleted(true)}>
              <ArchiveRestore aria-hidden="true" size={20} />
              <strong>{t('admin_deleted_title')}</strong>
              <ChevronRight aria-hidden="true" size={18} />
            </button>
            <button type="button" className="admin-row-button" disabled={isSharing} onClick={() => { void shareOrder(); }}>
              <Share2 aria-hidden="true" size={20} />
              <strong>{t('share_order_btn')}</strong>
              <ChevronRight aria-hidden="true" size={18} />
            </button>
          </div>
        )}

        {showDeleted && (
          <DeletedOrdersDialog authHeaders={authHeaders} onRestored={() => void fetchOrders(true)} onClose={() => setShowDeleted(false)} />
        )}

        {activeTab === 'orders' && showOrderData && (
          <AdminOrderSearch
            filters={{ search, status: statusFilter, client: clientFilter, from: dateFromFilter, to: dateToFilter }}
            onChange={setOrderFilters}
            clients={clients}
            resultCount={filteredOrders.length}
            layout={layout}
            onLayoutChange={(mode) => {
              if (selectedOrderIds.size > 0 && mode === 'list') setIsSelectMode(true);
              setPreferredLayout(mode);
            }}
            toolsRef={setOrderToolsSlot}
          />
        )}
        {activeTab === 'orders' && statusFilter === 'conflict' && conflicts.length > 0 && (
          <section aria-label={t('admin_filter_conflict')} className="mb-3 space-y-2">
            {conflicts.map((conflict) => {
              const targetOrder = orders.find((o) => o.id === conflict.orderId);
              const priceSummary = conflict.submittedPrices
                ? Object.entries(conflict.submittedPrices)
                    .map(([meal, val]) => `${meal}: RM ${Number(val).toFixed(2)}`)
                    .join(', ')
                : '';
              return (
                <div
                  key={conflict.id}
                  role="alert"
                  className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 text-xs sm:text-sm text-foreground">
                      <p className="font-bold">
                        {language === 'bm' ? 'Konflik penyegerakan harga luar talian' : 'Offline pricing sync conflict'}
                        {' — '}
                        {conflict.customerName || conflict.orderId}
                        {conflict.invoiceNo ? ` (${conflict.invoiceNo})` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {conflict.reason ||
                          (language === 'bm'
                            ? 'Rekod pelayan mempunyai kemas kini yang lebih baharu; perubahan luar talian ditolak.'
                            : 'Server record had a newer timestamp; stale offline pricing submission was rejected.')}
                        {priceSummary ? ` [${priceSummary}]` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {targetOrder && (
                      <button
                        type="button"
                        onClick={() => openOrderDetail(targetOrder)}
                        className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors cursor-pointer"
                      >
                        {language === 'bm' ? 'Semak tempahan' : 'Review order'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void dismissConflict(conflict.id);
                      }}
                      aria-label={language === 'bm' ? 'Tutup amaran konflik' : 'Dismiss conflict alert'}
                      className="p-1.5 rounded-xl border border-secondary dark:border-foreground/15 text-muted-foreground hover:bg-secondary/60 dark:hover:bg-foreground/10 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        )}
        {activeTab === 'orders' && layout === 'list' && showOrderData && (
          <AdminOrdersTab
            prepareConsolidateModal={() => {
              const ids = selectedOrderIdsRef.current;
              void prepareConsolidateModal(orders.filter((order) => order.id && ids.has(order.id)));
            }}
            toolsSlot={orderToolsSlot}
            viewScope={viewScope}
            onReadOrder={setReadingOrder}
            t={t}
            language={language}
            orders={orders}
            filteredOrders={filteredOrders}
            hasSearch={Boolean(search.trim())}
            cancelRequests={statusFilter === 'cancel_requested' ? cancelRequests : []}
            isSelectMode={isSelectMode}
            setIsSelectMode={setIsSelectMode}
            filterBySameEmail={filterBySameEmail}
            setFilterBySameEmail={setFilterBySameEmail}
            selectedOrderIds={selectedOrderIds}
            setSelectedOrderIds={setSelectedOrderIds}
            getStatusBadge={getStatusBadge}
            handleToggleOrderSelect={(id) => {
              if (!id) return;
              setSelectedOrderIds((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              });
            }}
            openOrderDetail={openOrderDetail}
            openSendDialog={openSendDialog}
            handleDelete={handleDeleteOrder}
            handleBatchDelete={handleBatchDelete}
            handleAnswerCancellation={openCancelDialog}
            handleUpdateStatus={async (id, status) => {
              const order = orders.find((candidate) => candidate.id === id);
              if (status === 'billed' && order
                && !(await showConfirm(billingConfirmation(order, order.totalAmount ?? 0, orderBillingMode(order), language)))) return;
              void handleUpdateOrderStatus(id, { status: status as any }, `${t('admin_status_updated')}: ${getOrderStatus(status, language).label}`);
            }}
            toast={toast}
          />
        )}

        {activeTab === 'orders' && layout === 'table' && showOrderData && (
          <AdminTablesTab
            toolsSlot={orderToolsSlot}
            viewScope={viewScope}
            onReadOrder={setReadingOrder}
            orders={orders}
            filteredOrders={filteredOrders}
            selectedIds={selectedOrderIds}
            currentPage={tablePage}
            setCurrentPage={setTablePage}
            setSelectedIds={setSelectedOrderIds}
            language={language as 'en' | 'bm'}
            openOrderDetail={openOrderDetail}
            handlePreviewPDF={handlePreviewPDF}
            handleDownloadPDF={handleDownloadPDF}
            handleDelete={handleDeleteOrder}
            fetchOrders={() => fetchOrders(true)}
            authHeaders={authHeaders}
            getApiUrl={getApiUrl}
            toast={toast}
            onSendInvoice={openSendDialog}
            onCancelOrder={openCancelDialog}
            prepareConsolidateModal={prepareConsolidateModal}
            consolidatedInvoiceNo={consolidatedInvoiceNo}
            setConsolidatedInvoiceNo={setConsolidatedInvoiceNo}
            showConsolidateModal={showConsolidateModal}
            setShowConsolidateModal={setShowConsolidateModal}
            isGeneratingConsolidated={isGeneratingConsolidated}
            handleGenerateConsolidatedInvoice={handleGenerateConsolidatedInvoice}
            previewConsolidatedInvoice={previewConsolidatedInvoice}
          />
        )}
        {activeTab === 'menu' && (
          <AdminMenuTab
            language={language as 'en' | 'bm'}
            authHeaders={authHeaders}
            getApiUrl={getApiUrl}
            toast={toast}
            onRegisterRefresh={registerMenuRefresh}
          />
        )}

        <OrderReadingCard
          order={readingOrder}
          language={language}
          onClose={() => setReadingOrder(null)}
        />
        {showConsolidateModal && activeTab === 'orders' && layout === 'list' && (
          <InvoiceBatchDialog
            orders={orders.filter((order) => order.id && selectedOrderIds.has(order.id))}
            invoiceNo={consolidatedInvoiceNo}
            language={language as 'en' | 'bm'}
            busy={isGeneratingConsolidated}
            onClose={() => setShowConsolidateModal(false)}
            onPreview={(withNotes, address) =>
              previewConsolidatedInvoice(
                orders.filter((order) => order.id && selectedOrderIds.has(order.id)),
                withNotes,
                address
              )
            }
            onConfirm={async (withNotes, address) => {
              const selected = orders.filter((order) => order.id && selectedOrderIds.has(order.id));
              const saved = await handleGenerateConsolidatedInvoice(selected, withNotes, consolidatedInvoiceNo, address);
              if (saved) {
                setSelectedOrderIds(new Set());
                await fetchOrders(true);
              }
            }}
          />
        )}
        <Suspense fallback={null}>
          {isDetailOpen && effectiveOrder && (
            <OrderDetailModal
              onUpdatePaymentStatus={handleUpdatePaymentStatus}
              onMessageCustomer={(order) => { setIsDetailOpen(false); setMessaging(order); }}
              isOpen={isDetailOpen}
              onClose={() => setIsDetailOpen(false)}
              selectedOrder={effectiveOrder}
              t={t}
              language={language}
              prices={prices}
              setPrices={setPrices}
              deliveryFee={deliveryFee}
              setDeliveryFee={setDeliveryFee}
              serviceRate={serviceRate}
              setServiceRate={setServiceRate}
              billingMode={billingMode}
              setBillingMode={setBillingMode}
              clientDefaultMode={defaultModeFor(effectiveOrder)}
              onSetClientDefault={(mode) => { void setClientDefault(effectiveOrder, mode); }}
              savingClientDefault={savingDefault}
              isApproving={isApproving}
              handleCancelOrderAdmin={openCancelDialog}
              handleApprove={(id: string) => {
                handleApprove(id);
              }}
              handleRejectOrder={(id, reasonCode) => {
                handleUpdateOrderStatus(id, { status: 'rejected', ...(reasonCode ? { rejectionReasonCode: reasonCode } : {}) }, t('admin_order_rejected'));
              }}
              handleDeleteOrder={(id: string) => {
                handleDeleteOrder(id);
              }}
              handleUpdateDeliveryStage={handleUpdateDeliveryStage}
              openSendDialog={openSendDialog}
              handleTrack={(order) => {
                trackingOrigin.current = detailOrigin.current;
                setTrackingOrder(order);
              }}
              onPreviewInvoice={(order) => {
                setIsDetailOpen(false);
                void handlePreviewPDF(order, true);
              }}
              archiveAuthHeaders={authHeaders}
              onPreviewRevision={(order, revisionId) => {
                setIsDetailOpen(false);
                void handlePreviewPDF(order, true, revisionId);
              }}
            />
          )}
          {trackingOrder && (
            <DeliveryMap
              order={trackingOrder}
              isAdmin={true}
              onClose={() => {
                setTrackingOrder(null);
                const origin = trackingOrigin.current;
                trackingOrigin.current = null;
                if (origin) window.requestAnimationFrame(() => origin.focus({ preventScroll: true }));
              }}
              onMarkDelivered={async (id) => {
                const updated = await handleUpdateDeliveryStage(id, 'delivered');
                if (!updated) throw new Error('Delivery was not saved');
                setTrackingOrder((prev) => (prev ? { ...prev, deliveryStage: 'delivered' } : null));
              }}
            />
          )}
          {cancelling?.id && (
            <CancelOrderDialog
              order={cancelling}
              busy={isApproving}
              onClose={() => setCancelling(null)}
              onCancelOrder={async (cancellationCharge) => {
                const data = { status: 'cancelled' as const, ...(cancellationCharge ? { cancellationCharge } : {}) };
                if (await handleUpdateOrderStatus(cancelling.id!, data, t('admin_order_cancelled'))) setCancelling(null);
              }}
              onKeepOrder={async () => {
                if (await handleUpdateOrderStatus(cancelling.id!, { status: 'approved' }, t('admin_cancellation_rejected'))) setCancelling(null);
              }}
            />
          )}
          {messaging?.id && (
            <OrderMessageDialog
              order={{ ...messaging, id: messaging.id }}
              authHeaders={authHeaders}
              // Back to the order it was opened from, with the prices typed there. A moment later, or the
              // Escape that closes this dialog closes the order as well.
              onClose={() => { setMessaging(null); window.setTimeout(() => setIsDetailOpen(true)); }}
            />
          )}
          {isSendDialogOpen && sendOrder && (
            <SendInvoiceModal
              isOpen={isSendDialogOpen}
              onClose={() => setIsSendDialogOpen(false)}
              sendOrder={sendOrder}
              recipientEmail={recipientEmail}
              setRecipientEmail={setRecipientEmail}
              recipientCc={recipientCc}
              setRecipientCc={setRecipientCc}
              recipientPhone={recipientPhone}
              setRecipientPhone={setRecipientPhone}
              submissionMode={submissionMode}
              setSubmissionMode={setSubmissionMode}
              collectorEligible={collectorEligible}
              setCollectorEligible={setCollectorEligible}
              supportingFiles={supportingFiles}
              addSupportingFiles={addSupportingFiles}
              removeSupportingFile={removeSupportingFile}
              emailPreview={emailPreview}
              emailPdfUrl={emailPdfUrl}
              preparingEmail={preparingEmail}
              prepareEmailPreview={prepareEmailPreview}
              openEmailAttachment={openEmailAttachment}
              sendingEmail={sendingEmail}
              handleSendEmail={handleSendEmail}
              handleSendWhatsApp={handleSendWhatsApp}
              t={t}
              language={language}
            />
          )}
          {isPreviewOpen && (
            <AdminPdfShareModal
              isOpen={isPreviewOpen}
              onClose={() => setIsPreviewOpen(false)}
              previewFileName={previewFileName}
              previewPdfUrl={previewPdfUrl}
              t={t}
              language={language}
              toast={toast}
            />
          )}
        </Suspense>
      </div>
      <div className="admin-bottom-nav">{navigation}</div>
    </div>
  );
}
