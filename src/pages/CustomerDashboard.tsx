import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ArrowRight, CalendarDays, ShieldCheck, Utensils, UserRound } from 'lucide-react';
import { auth } from '@/firebaseConfig';
import CustomerPageLayout from '@/components/layout/CustomerPageLayout';
import { CustomerPageHeader } from '@/components/layout/CustomerPageHeader';
import { Card } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import WawasanLoader from '@/components/brand/WawasanLoader';
import { KraftLunchboxArtwork } from '@/components/brand/KraftLunchboxArtwork';
import { useLanguage } from '@/context/LanguageContext';
import { useCustomerOrders } from '@/hooks/ui/useCustomerOrders';
import { getCustomerBookingPath } from '@/lib/appEntryRoutes';
import { getOrderEventDate } from '@/lib/orderTimestamp';
import { getOrderStatus } from '@/lib/orderStatus';
import { isActiveCustomerBooking, rankCustomerBookings } from '@/lib/customerBookingFocus';
import { formatDateDisplay } from '@/lib/utils';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import './customer-dashboard.css';

export default function CustomerDashboard() {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const bm = language === 'bm';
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
  useEffect(() => {
    if (!ready || adminActive || !user) return;
    window.addEventListener('app:global-refresh', retryOrders);
    return () => window.removeEventListener('app:global-refresh', retryOrders);
  }, [ready, adminActive, user, retryOrders]);
  const booking = rankCustomerBookings(orders)[0];
  const activeCount = orders.filter(isActiveCustomerBooking).length;
  const status = booking ? getOrderStatus(booking.status, language).key : null;
  const stateCopy = {
    pending: bm ? 'Restoran sedang menyemak tempahan anda.' : 'The restaurant is reviewing your booking.',
    approved: bm ? 'Tempahan telah diluluskan. Semak butiran majlis anda.' : 'Your booking is approved. Review your event details.',
    billed: bm ? 'Semak invois dalam butiran tempahan.' : 'Check the invoice in your booking details.',
    in_transit: bm ? 'Penghantaran dalam perjalanan. Buka tempahan untuk melihat peta.' : 'Delivery is on its way. Open the booking to view the map.',
    cancel_requested: bm ? 'Permohonan pembatalan menunggu keputusan.' : 'Your cancellation request is awaiting a decision.',
    delivered: bm ? 'Tempahan telah dihantar.' : 'Your order has been delivered.',
    completed: bm ? 'Tempahan telah selesai.' : 'Your booking is complete.',
    cancelled: bm ? 'Tempahan ini telah dibatalkan.' : 'This booking was cancelled.',
    rejected: bm ? 'Tempahan ini tidak diluluskan.' : 'This booking was not approved.',
    unknown: bm ? 'Semak butiran tempahan anda.' : 'Review your booking details.',
  };
  if (!ready) return <div className="min-h-[60vh] flex items-center justify-center"><WawasanLoader size={80} /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (adminActive) return <Navigate to="/admin" replace />;
  const hasActive = booking && isActiveCustomerBooking(booking);
  const empty = !booking && !isLoadingOrders && !ordersError;

  return (
    <CustomerPageLayout className="customer-dashboard-page relative">
      <CustomerPageHeader title={bm ? 'Ruang pelanggan' : 'Customer dashboard'} subtitle={bm ? 'Tempahan katering anda' : 'Your catering workspace'} showBack={false} onBack={() => navigate('/app')} actions={[{ label: bm ? 'Tempahan baharu' : 'New order', onSelect: () => navigate('/order') }, { label: bm ? 'Maklumat akaun' : 'Account details', onSelect: () => navigate('/profile?tab=profile') }]} />
      <div className="customer-content customer-dashboard-content mx-auto w-full">
        <div className="customer-dashboard-welcome">
          <div className="customer-dashboard-welcome-copy">
            <p className="customer-dashboard-eyebrow">{bm ? 'RUANG PELANGGAN' : 'YOUR CATERING HUB'}</p>
            <h2>{bm ? 'Selamat kembali!' : 'Welcome back!'}</h2>
            <p className="customer-dashboard-identity">{user.displayName || user.email}</p>
          </div>
          <Link to="/profile?tab=profile" className="customer-dashboard-account" aria-label={bm ? 'Maklumat akaun' : 'Account details'}><UserRound aria-hidden="true" /></Link>
        </div>
        {!user.emailVerified && <div className="customer-dashboard-verify"><ShieldCheck aria-hidden="true" /><span>{bm ? 'Sahkan e-mel sebelum menghantar tempahan.' : 'Verify your email before submitting an order.'}</span></div>}
        <div className="customer-dashboard-grid">
          <Card asChild variant="outlined" className="customer-dashboard-latest">
            <section aria-labelledby="latest-booking-title">
              <div className="customer-dashboard-latest-heading">
                <h2 id="latest-booking-title">{bm ? 'Tempahan anda' : 'Your booking'}</h2>
                {booking && <OrderStatusBadge status={booking.status} language={language} />}
              </div>
              {booking && status && (
                <>
                  <p className="customer-dashboard-context">{hasActive ? (bm ? 'Keutamaan sekarang' : 'Current priority') : (bm ? 'Rekod terakhir' : 'Last booking')}</p>
                  <div className="customer-dashboard-latest-body">
                    <dl className="customer-dashboard-booking-facts">
                      <div><dt>{bm ? 'Tarikh majlis' : 'Event date'}</dt><dd>{formatDateDisplay(getOrderEventDate(booking), bm ? 'Belum tersedia' : 'Unavailable')}</dd></div>
                      <div><dt>{bm ? 'Nombor rujukan' : 'Booking reference'}</dt><dd>{booking.id}</dd></div>
                    </dl>
                    <p className="customer-dashboard-booking-message">{stateCopy[status]}</p>
                    <Link to={getCustomerBookingPath(booking.id)} className={buttonVariants({ className: 'customer-dashboard-primary whitespace-normal' })}>
                      {bm ? 'Lihat tempahan' : 'View booking'} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </>
              )}
              {isLoadingOrders && <p role="status" className="customer-dashboard-booking-message">{bm ? 'Memuatkan tempahan…' : 'Loading bookings…'}</p>}
              {ordersError && <div className="customer-dashboard-booking-retry"><p role="alert" className="customer-dashboard-booking-message">{booking ? (bm ? 'Status belum dapat dikemas kini.' : 'The latest status could not be refreshed.') : (bm ? 'Tempahan tidak dapat dimuatkan.' : 'Bookings could not be loaded.')}</p><Button type="button" variant="outline" className="min-h-11" onClick={retryOrders}>{bm ? 'Cuba lagi' : 'Try again'}</Button></div>}
              {empty && <div className="customer-dashboard-empty"><div aria-hidden="true" className="customer-dashboard-empty-art"><KraftLunchboxArtwork /></div><p className="customer-dashboard-booking-message">{bm ? 'Belum ada tempahan.' : 'No bookings yet.'}</p><p>{bm ? 'Rancang sajian untuk majlis anda.' : 'Plan the catering for your next event.'}</p><Link to="/order" className={buttonVariants({ className:'customer-dashboard-primary' })}>{bm ? 'Mulakan tempahan' : 'Start booking'} <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link></div>}
            </section>
          </Card>
          <section className="customer-dashboard-next" aria-label={bm ? 'Urus katering' : 'Manage catering'}>
            <Link to="/profile" className="customer-dashboard-action"><span className="customer-dashboard-action-icon"><Utensils aria-hidden="true" /></span><span><strong>{bm ? 'Semua tempahan' : 'All bookings'}</strong><small>{isLoadingOrders || ordersError ? (bm ? 'Status & invois' : 'Status & invoices') : (bm ? `${activeCount} aktif · ${orders.length} keseluruhan` : `${activeCount} active · ${orders.length} total`)}</small></span><ArrowRight aria-hidden="true" className="customer-dashboard-action-arrow" /></Link>
            <Link to="/calendar" className="customer-dashboard-action"><span className="customer-dashboard-action-icon"><CalendarDays aria-hidden="true" /></span><span><strong>{bm ? 'Rancang majlis' : 'Plan an event'}</strong><small>{bm ? 'Semak tarikh katering' : 'Check catering dates'}</small></span><ArrowRight aria-hidden="true" className="customer-dashboard-action-arrow" /></Link>
            {!empty && <Link to="/order" className={buttonVariants({ variant: 'outline', className:'customer-dashboard-secondary' })}>{bm ? 'Tempahan baharu' : 'New booking'} <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>}
          </section>
        </div>
      </div>
    </CustomerPageLayout>
  );
}
