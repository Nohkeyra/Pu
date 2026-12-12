import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ArrowRight, CalendarDays, LogIn, ShieldCheck, Utensils, UserRound } from 'lucide-react';
import { auth } from '@/firebaseConfig';
import CustomerPageLayout from '@/components/layout/CustomerPageLayout';
import { CustomerPageHeader } from '@/components/layout/CustomerPageHeader';
import { Card } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import WawasanLoader from '@/components/brand/WawasanLoader';
import { KraftLunchboxArtwork } from '@/components/brand/KraftLunchboxArtwork';
import { useLanguage } from '@/context/LanguageContext';
import { useShareOrderLink } from '@/hooks/ui/useShareOrderLink';
import { useCustomerOrders } from '@/hooks/ui/useCustomerOrders';
import { useRegisterPullToRefresh } from '@/hooks/ui/usePullToRefresh';
import { getCustomerBookingPath } from '@/lib/appEntryRoutes';
import { getOrderEventDate } from '@/lib/orderTimestamp';
import { getOrderStatus } from '@/lib/orderStatus';
import { isActiveCustomerBooking, rankCustomerBookings } from '@/lib/customerBookingFocus';
import { formatDateDisplay } from '@/lib/utils';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import './customer-dashboard.css';

export default function CustomerDashboard() {
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const { shareOrder } = useShareOrderLink();
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [ready, setReady] = useState(false);
  useEffect(() => onAuthStateChanged(auth, signedIn => {
    setUser(signedIn);
    setReady(true);
  }, () => setReady(true)), []);

  let adminActive = user?.uid === 'admin';
  try { adminActive ||= Boolean(user && localStorage.getItem('wawasan_admin_token')); } catch { /* no storage */ }
  const { orders, isLoadingOrders, ordersError, retryOrders } = useCustomerOrders(
    ready && !adminActive ? user?.uid : undefined
  );
  useRegisterPullToRefresh(retryOrders, ready && !adminActive && Boolean(user));

  if (!ready) return <div className="min-h-[60vh] flex items-center justify-center"><WawasanLoader size={80} /></div>;
  if (adminActive) return <Navigate to="/admin" replace />;
  if (!user) {
    return (
      <CustomerPageLayout className="customer-dashboard-page relative">
        <CustomerPageHeader
          title={t('customer_home_title')}
          subtitle={t('customer_home_subtitle')}
          showBack={false}
          onBack={() => navigate('/app')}
          actions={[
            { label: t('share_order_btn'), onSelect: () => { void shareOrder(); } },
            { label: t('customer_start_booking'), onSelect: () => navigate('/order') },
            { label: t('customer_guest_sign_in'), onSelect: () => navigate('/login') },
          ]}
        />
        <GuestDashboardContent t={t} />
      </CustomerPageLayout>
    );
  }

  const booking = rankCustomerBookings(orders)[0];
  const activeCount = orders.filter(isActiveCustomerBooking).length;
  const status = booking ? getOrderStatus(booking.status, language).key : null;
  const isEmpty = !booking && !isLoadingOrders && !ordersError;
  const shortcuts = [
    {
      route: '/profile', icon: Utensils, title: t('customer_all_bookings'),
      description: isLoadingOrders || ordersError
        ? t('customer_booking_status_invoices')
        : `${activeCount} ${t('customer_bookings_active')} · ${orders.length} ${t('customer_bookings_total')}`,
    },
    {
      route: '/calendar', icon: CalendarDays, title: t('customer_plan_event'),
      description: t('customer_check_dates'),
    },
  ];

  return (
    <CustomerPageLayout className="customer-dashboard-page relative">
      <CustomerPageHeader
        title={t('customer_home_title')}
        subtitle={t('customer_home_subtitle')}
        showBack={false}
        onBack={() => navigate('/app')}
        actions={[
          { label: t('share_order_btn'), onSelect: () => { void shareOrder(); } },
          { label: t('customer_start_booking'), onSelect: () => navigate('/order') },
          { label: t('customer_account_details'), onSelect: () => navigate('/profile?tab=profile') },
        ]}
      />
      <div className="customer-content customer-dashboard-content mx-auto w-full">
        <div className="customer-dashboard-welcome">
          <span className="jawi-calligraphy" aria-hidden="true" />
          <div className="customer-dashboard-welcome-copy">
            <h2 className="font-display">{t('customer_welcome')}</h2>
            <p className="customer-dashboard-identity">{user.displayName || user.email}</p>
          </div>
          <Link to="/profile?tab=profile" className="customer-dashboard-account" aria-label={t('customer_account_details')}>
            <UserRound aria-hidden="true" />
          </Link>
        </div>
        {!user.emailVerified && (
          <div className="customer-dashboard-verify">
            <ShieldCheck aria-hidden="true" />
            <span>{t('customer_verify_email')}</span>
          </div>
        )}
        <div className="customer-dashboard-grid">
          <Card asChild variant="outlined" padding="none" className="customer-dashboard-latest">
            <section aria-labelledby="latest-booking-title">
              <div className="customer-dashboard-latest-heading">
                <h2 id="latest-booking-title" className="font-display">{t('customer_booking')}</h2>
                {booking && (
                  <OrderStatusBadge status={booking.status} language={language} className="customer-dashboard-status" />
                )}
              </div>
              {booking && status && (
                <div className="customer-dashboard-latest-body">
                  <p className="customer-dashboard-context">
                    {t(isActiveCustomerBooking(booking) ? 'customer_booking_priority' : 'customer_last_booking')}
                  </p>
                  <dl className="customer-dashboard-booking-facts">
                    <div>
                      <dt>{t('customer_event_date')}</dt>
                      <dd className="customer-dashboard-event-date font-display">
                        {formatDateDisplay(getOrderEventDate(booking), t('customer_date_unavailable'))}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('customer_booking_ref')}</dt>
                      <dd>{booking.id}</dd>
                    </div>
                  </dl>
                  <p className="customer-dashboard-booking-message">{t(`customer_booking_${status}`)}</p>
                  <Link to={getCustomerBookingPath(booking.id)} className={buttonVariants({ className: 'customer-dashboard-primary' })}>
                    {t('customer_view_booking')} <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              )}
              {isLoadingOrders && <p role="status" className="customer-dashboard-booking-message">{t('customer_bookings_loading')}</p>}
              {ordersError && (
                <div className="customer-dashboard-booking-retry">
                  <p role="alert" className="customer-dashboard-booking-message">
                    {t(booking ? 'customer_bookings_refresh_failed' : 'customer_bookings_load_failed')}
                  </p>
                  <Button type="button" variant="outline" className="customer-dashboard-retry-button" onClick={retryOrders}>
                    {t('customer_bookings_retry')}
                  </Button>
                </div>
              )}
              {isEmpty && (
                <div className="customer-dashboard-empty">
                  <div aria-hidden="true" className="customer-dashboard-empty-art"><KraftLunchboxArtwork /></div>
                  <p className="customer-dashboard-booking-message">{t('customer_no_bookings')}</p>
                  <Link to="/order" className={buttonVariants({ className: 'customer-dashboard-primary' })}>
                    {t('customer_start_booking')} <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </section>
          </Card>
          <section className="customer-dashboard-next" aria-label={t('customer_manage_catering')}>
            {shortcuts.map(({ route, icon: Icon, title, description }) => (
              <Link key={route} to={route} className="customer-dashboard-action">
                <span className="customer-dashboard-action-icon"><Icon aria-hidden="true" /></span>
                <span className="customer-dashboard-action-copy">
                  <strong>{title}</strong>
                  <small>{description}</small>
                </span>
                <ArrowRight aria-hidden="true" className="customer-dashboard-action-arrow" />
              </Link>
            ))}
          </section>
        </div>
      </div>
    </CustomerPageLayout>
  );
}

/** Two equal actions fill the row on phones; a single card left half of it empty. */
const guestShortcuts = [
  { route: '/login', icon: LogIn, title: 'customer_guest_sign_in', description: 'customer_guest_sign_in_benefit' },
  { route: '/calendar', icon: CalendarDays, title: 'customer_plan_event', description: 'customer_check_dates' },
] as const;

const GUEST_STEPS = ['customer_guest_step_choose', 'customer_guest_step_review', 'customer_guest_step_documents'] as const;

/**
 * Home for a visitor without an account. Home stays a real destination for
 * everyone (no redirect to /login); personal sections become a sign-in invitation.
 */
export function GuestDashboardContent({ t }: { t: (key: string) => string }) {
  return (
    <div className="customer-content customer-dashboard-content mx-auto w-full">
      <div className="customer-dashboard-welcome">
        <span className="jawi-calligraphy" aria-hidden="true" />
        <div className="customer-dashboard-welcome-copy">
          <h2 className="font-display">{t('customer_guest_welcome')}</h2>
          <p className="customer-dashboard-identity">{t('customer_guest_identity')}</p>
        </div>
        <Link to="/login" className="customer-dashboard-account" aria-label={t('customer_guest_sign_in')}>
          <UserRound aria-hidden="true" />
        </Link>
      </div>
      <div className="customer-dashboard-grid">
        <Card asChild variant="outlined" padding="none" className="customer-dashboard-latest">
          <section aria-labelledby="guest-order-title">
            <div className="customer-dashboard-latest-heading">
              <h2 id="guest-order-title" className="font-display">{t('customer_guest_order_title')}</h2>
            </div>
            <div className="customer-dashboard-empty">
              <div aria-hidden="true" className="customer-dashboard-empty-art"><KraftLunchboxArtwork /></div>
              <p className="customer-dashboard-booking-message">{t('customer_guest_order_message')}</p>
              <Link to="/order" className={buttonVariants({ className: 'customer-dashboard-primary' })}>
                {t('customer_start_booking')} <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </Card>
        <div className="customer-dashboard-side">
          <section className="customer-dashboard-next" aria-label={t('customer_manage_catering')}>
            {guestShortcuts.map(({ route, icon: Icon, title, description }) => (
              <Link key={route} to={route} className="customer-dashboard-action">
                <span className="customer-dashboard-action-icon"><Icon aria-hidden="true" /></span>
                <span className="customer-dashboard-action-copy">
                  <strong>{t(title)}</strong>
                  <small>{t(description)}</small>
                </span>
                <ArrowRight aria-hidden="true" className="customer-dashboard-action-arrow" />
              </Link>
            ))}
          </section>
          <section className="customer-dashboard-steps" aria-labelledby="guest-steps-title">
            <h2 id="guest-steps-title" className="font-display">{t('customer_guest_steps_title')}</h2>
            <ol>
              {GUEST_STEPS.map((key, index) => (
                <li key={key}>
                  <span className="customer-dashboard-step-number" aria-hidden="true">{index + 1}</span>
                  <span>{t(key)}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
