import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, CircleStop, MapPin, MessageCircle, Navigation, Phone, ShieldCheck, Truck, WifiOff } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useLanguage } from '@/context/LanguageContext';
import { useRiderTracking } from '@/hooks/delivery/useRiderTracking';
import { RESTORAN_CONTACT } from '@/constants/contact';
import { canTrackRiderForOrder, distanceMetres, getDeliveryStage, formatRiderDistance, isFreshRiderLocation, validCoordinates } from '@/lib/riderTracking';
import { launchMaps, launchWhatsApp } from '@/lib/nativeService';
import { extendRiderSharing, isNativeRider, RiderTrackingError, startOtwGroup, startRiderSharing, stopRiderSharing } from '@/services/riderTrackingService';
import type { Order } from '@/types';
import { RiderRouteMap, type MapPoint, type RoadAhead } from './RiderRouteMap';
import { RiderMapReveal, type TrackingMapOrigin } from './RiderMapReveal';
import './rider-tracking.css';

interface DeliveryMapProps {
  order: Order;
  onClose: () => void;
  /** Records the handover on the rider's stage only; the billing status is not changed. */
  onMarkDelivered?: (orderId: string) => void | Promise<void>;
  isAdmin?: boolean;
  origin?: TrackingMapOrigin | null;
}

export function DeliveryMap({ order, onClose, onMarkDelivered, isAdmin = false, origin }: DeliveryMapProps) {
  const { language } = useLanguage();
  const bm = language === 'bm';
  const text = (ms: string, en: string) => bm ? ms : en;
  const { snapshot, connection, device, now, refresh } = useRiderTracking(order.id, isAdmin);
  const [destination, setDestination] = useState<MapPoint | null>(null);
  const [road, setRoad] = useState<RoadAhead | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [closing, setClosing] = useState(false);
  const immersive = Boolean(origin && !isAdmin);
  const sheetRef = useRef<HTMLElement>(null);
  const [mapBottomInset, setMapBottomInset] = useState(0);
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!immersive || !sheet) return;
    const update = () => setMapBottomInset(sheet.offsetHeight + 24);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [immersive]);
  const requestClose = () => {
    if (busy || closing) return;
    if (immersive) setClosing(true);
    else onClose();
  };
  const location = snapshot?.riderLocation;
  const session = snapshot?.session;
  const status = snapshot?.status || order.status;
  const stage = getDeliveryStage({ status, deliveryStage: snapshot ? snapshot.deliveryStage : order.deliveryStage });
  const finished = stage === 'delivered' || status === 'completed';
  const trackable = canTrackRiderForOrder({ status, deliveryStage: stage });
  const live = !finished && connection === 'connected' && !(isAdmin && device.orderId === order.id && device.phase === 'offline') && isFreshRiderLocation(location, session, now);
  const point = connection !== 'forbidden' && location?.source === 'gps' && validCoordinates(location.lat, location.lng) ? { lat: location.lat, lng: location.lng, heading: location.heading } : null;
  const sharingThisOrder = device.active && device.orderId === order.id;
  const anotherOrder = device.active && device.orderId !== order.id;
  const uploadOffline = sharingThisOrder && device.phase === 'offline';
  const expiresAtMs = session?.active && session.expiresAt ? Date.parse(session.expiresAt) : NaN;
  const remainingMs = Number.isFinite(expiresAtMs) ? expiresAtMs - now : null;
  const nearingTimeout = remainingMs !== null && remainingMs > 0 && remainingMs <= 20 * 60_000;
  const canStart = trackable && connection === 'connected';
  const ageSeconds = location ? Math.max(0, Math.floor((now - Date.parse(location.updatedAt)) / 1000)) : 0;
  const lastSeen = ageSeconds < 60 ? text(`${ageSeconds}s lalu`, `${ageSeconds}s ago`) : text(`${Math.floor(ageSeconds / 60)} min lalu`, `${Math.floor(ageSeconds / 60)} min ago`);
  const badge = connection === 'loading' ? text('Menyemak lokasi…', 'Checking location…') : connection === 'forbidden' ? text('Akses tidak tersedia', 'Access unavailable') : finished ? text('Selesai', 'Completed') : connection === 'offline' || uploadOffline ? text('Tiada sambungan', 'Offline') : live ? text('Langsung', 'Live') : point ? text('Lokasi terakhir', 'Last location') : sharingThisOrder ? text('Mencari GPS', 'Finding GPS') : text('Belum bersiaran', 'Not sharing yet');
  const title = finished ? text('Pesanan telah dihantar', 'Your order has arrived') : live ? text('Rider anda dalam perjalanan', 'Your rider is on the way') : sharingThisOrder ? text('Menyambungkan lokasi anda', 'Connecting your location') : point ? text('Menunggu kemas kini rider', 'Waiting for a rider update') : text('Ikuti perjalanan pesanan anda', 'Follow your order’s journey');
  const detail = connection === 'forbidden' ? text('Log masuk dengan akaun pemilik pesanan atau akaun admin.', 'Sign in as the order owner or an administrator.') : live ? text('Lokasi dikemas kini daripada GPS telefon rider.', 'Location updated from your rider’s phone GPS.') : point ? text('Penanda menunjukkan lokasi terakhir. Ia bukan lokasi langsung.', 'The marker shows the last known location. It is not live.') : text('Lokasi akan muncul selepas rider mula berkongsi dan GPS diterima.', 'Location appears after the rider starts sharing and a GPS fix is received.');

  const eta = live && road ? road : null;
  const headline = eta ? text(`Sampai dalam ${eta.minutes} minit`, `Arriving in ${eta.minutes} min`) : title;
  const subline = eta
    ? text('Rider anda dalam perjalanan', 'Your rider is on the way') + (eta.metres === null ? '' : ` · ${formatRiderDistance(eta.metres)}`)
    : !live && point ? `${detail} ${text('Kemas kini', 'Updated')} ${lastSeen}.` : detail;

  const action = async (task: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await task(); refresh(); }
    catch (failure) {
      const code = failure instanceof RiderTrackingError ? failure.code : (failure as { code?: string })?.code;
      const messages: Record<string, string> = {
        OTW_TODAY_ONLY: text('OTW hanya untuk pesanan hari ini.', 'OTW is only available for today’s orders.'),
        OTW_DELIVERY_ONLY: text('Mod penghantaran pesanan perlu disahkan sebelum OTW.', 'Confirm the order’s delivery mode before using OTW.'),
        OTW_INVALID_EVENT_TIME: text('Waktu majlis tidak sah untuk OTW.', 'This order has no valid event time for OTW.'),
        ORDER_CHANGED: text('Pesanan berubah. Muat semula dan cuba lagi.', 'The order changed. Refresh and retry.'),
        AUTH_REQUIRED: text('Sesi tamat. Log masuk admin semula.', 'Session expired. Sign in to admin again.'),
        APK_UPDATE_REQUIRED: text('Pasang APK baharu yang menyertakan servis lokasi rider.', 'Install the updated APK with the rider location service.'),
        PERMISSION_DENIED: text('Benarkan lokasi tepat dalam tetapan aplikasi.', 'Allow precise location in app settings.'),
        NOTIFICATION_REQUIRED: text('Benarkan notifikasi supaya kawalan henti sentiasa boleh dicapai.', 'Allow notifications to keep the stop control accessible.'),
        GPS_DISABLED: text('Hidupkan lokasi pada telefon dan cuba lagi.', 'Turn on device location and retry.'),
        ORDER_NOT_ELIGIBLE: text('Status pesanan ini tidak membenarkan perkongsian lokasi.', 'This order’s status does not allow location sharing.'),
      };
      setError(messages[code || ''] || text('Tindakan belum berjaya. Semak sambungan dan cuba lagi.', 'Action unsuccessful. Check your connection and retry.'));
    } finally { setBusy(false); }
  };
  const openNavigation = () => action(async () => {
    if (destination) await launchMaps({ ...destination, label: order.location });
    else window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.location)}`, '_blank', 'noopener,noreferrer');
  });

  const content = <>
      <header className="rider-header">
        <button disabled={busy || closing} className="rider-icon-button" aria-label={text('Tutup peta', 'Close map')} onClick={requestClose}><ArrowLeft size={21} /></button>
        <div><p className="rider-eyebrow">WAWASAN · {text('PENGHANTARAN', 'DELIVERY')}</p><DialogTitle>{text('Jejak pesanan', 'Track your order')}</DialogTitle></div>
        <span className="rider-secure" aria-label={text('Akses pesanan dilindungi', 'Protected order access')}><ShieldCheck size={22} /></span>
        <DialogDescription className="sr-only">{text('Peta GPS rider dan status perkongsian lokasi pesanan.', 'Rider GPS map and order location-sharing status.')}</DialogDescription>
      </header>
      <div className="rider-layout">
        <RiderRouteMap address={order.location} rider={point} live={live} finished={finished} bm={bm} onDestination={setDestination} onRoad={setRoad} initialCoordinates={order.locationCoordinates} bottomInset={mapBottomInset} />
        <section ref={sheetRef} className="rider-sheet" aria-label={text('Butiran penjejakan', 'Tracking details')}>
          <div className="rider-sheet-body">
          <div className="rider-sheet-handle" aria-hidden="true" />
          <div className="rider-status-row"><span className={`rider-status ${live ? 'is-live' : ''}`} role="status"><span className="rider-dot" />{badge}</span>{isAdmin && <span className="rider-order-ref">#{(order.invoiceNo || order.id || '').slice(-14)}</span>}</div>
          <h2>{headline}</h2><p className="rider-description">{subline}</p>
          <ol className="rider-progress" aria-label={text('Perjalanan pesanan', 'Order journey')}>
            <li className="is-done"><span><Check size={15} /></span>{text('Disahkan', 'Confirmed')}</li>
            <li className={stage === 'on_the_way' || finished ? 'is-done' : ''}><span><Truck size={15} /></span>{text('Perjalanan', 'On the way')}</li>
            <li className={finished ? 'is-done' : ''}><span><MapPin size={15} /></span>{text('Dihantar', 'Delivered')}</li>
          </ol>
          <div className="rider-destination"><span className="rider-destination-icon"><MapPin size={20} /></span><div><small>{text('DESTINASI', 'DESTINATION')}</small><strong>{order.name}</strong><p>{order.location}</p>{isAdmin && order.locationDetails?.trim() && <p>{order.locationDetails.trim()}</p>}{destination && !order.locationCoordinates && <small>{text('Pin anggaran berdasarkan alamat', 'Approximate pin based on address')}</small>}</div></div>
          {!isAdmin && <a className="rider-contact" href={`https://wa.me/${RESTORAN_CONTACT.whatsappRaw}`} target="_blank" rel="noopener noreferrer" onClick={event => { event.preventDefault(); void action(() => launchWhatsApp({ phone: RESTORAN_CONTACT.whatsappRaw, message: text('Salam, saya nak bertanya tentang penghantaran pesanan saya.', 'Hello, I have a question about my delivery.') })); }}><MessageCircle size={18} />{text('WhatsApp restoran', 'WhatsApp the restaurant')}</a>}
          {isAdmin && <div className="rider-controls">
            {anotherOrder && <p className="rider-warning">{text('Perkongsian pesanan lain akan dihentikan jika anda mula untuk pesanan ini.', 'Starting this order will stop sharing for your other order.')}</p>}
            {device.phase === 'auth_required' && <p className="rider-warning">{text('Perkongsian dihentikan. Log masuk semula.', 'Sharing stopped. Sign in again.')}</p>}
            {device.phase === 'permission_denied' && <p className="rider-warning">{text('GPS tidak dibenarkan. Benarkan lokasi tepat dalam tetapan aplikasi atau pelayar, kemudian cuba lagi.', 'GPS permission denied. Allow precise location in app or browser settings, then retry.')}</p>}
            {uploadOffline && <p className="rider-warning">{text('Kemas kini GPS belum dapat dihantar. Semak sambungan dan waktu telefon. Percubaan diteruskan dengan bacaan baharu.', 'GPS updates could not be sent. Check your connection and device clock. Retrying with fresh fixes.')}</p>}
            {!finished && !snapshot?.otwBatchId && <button disabled={busy || !canStart} className="rider-button rider-button-primary" onClick={() => void action(() => startOtwGroup(order.id!))}><Truck size={19} />OTW</button>}
            {!finished && <p className="rider-privacy">{snapshot?.otwBatchId
              ? text('OTW aktif. Status sesi ditutup secara automatik sejam selepas dimulakan.', 'OTW is active. The session closes automatically one hour after it starts.')
              : text('OTW meliputi penghantaran dalam sesi sama, dari waktu pesanan ini hingga 60 minit berikutnya, untuk hari ini sahaja.', 'OTW covers deliveries in this session from this order’s event time through the next 60 minutes, for today only.')}</p>}
            {sharingThisOrder ? <button disabled={busy} className="rider-button rider-button-stop" onClick={() => void action(stopRiderSharing)}><CircleStop size={19} />{text('Henti perkongsian lokasi', 'Stop location sharing')}</button> : <button disabled={busy || !canStart} className="rider-button rider-button-stop" onClick={() => void action(() => startRiderSharing(order.id!))}><Navigation size={19} />{busy ? text('Menyambung…', 'Connecting…') : text('Mula kongsi lokasi', 'Start sharing location')}</button>}
            {!finished && session?.active && (sharingThisOrder || (remainingMs !== null && remainingMs > 0)) && (
              <div className={nearingTimeout ? 'rider-warning' : 'mt-2'} role={nearingTimeout ? 'alert' : undefined}>
                {nearingTimeout && (
                  <p className="mb-2 font-semibold">
                    {text(
                      'Sesi lokasi penghantaran hampir mencapai had keselamatan 4 jam.',
                      'Your active session is nearing the 4-hour automatic safety timeout.'
                    )}
                  </p>
                )}
                <button
                  type="button"
                  disabled={busy}
                  className="rider-button rider-button-primary"
                  onClick={() => void action(() => extendRiderSharing(order.id!, session.id))}
                >
                  <ShieldCheck size={18} />
                  {text('Lanjutkan sesi (+4 jam)', 'Extend shift (+4h)')}
                </button>
              </div>
            )}
            {!finished && <p className="rider-privacy"><ShieldCheck size={15} />{isNativeRider() ? text('Selepas anda mula, lokasi dikongsi di latar belakang dengan notifikasi. Hentikan di sini atau melalui notifikasi.', 'Once started, sharing continues in the background with a notification. Stop here or from the notification.') : text('Versi web berkongsi ketika peta ini dibuka. Menutup peta menghentikan GPS.', 'Web sharing works while this map is open. Closing the map stops GPS.')}</p>}
            <div className="rider-actions"><button disabled={busy} onClick={() => void openNavigation()}><Navigation size={18} />{text('Navigasi', 'Navigate')}<ArrowUpRight size={14} /></button>{order.contact && <a href={`tel:${order.contact.replace(/[^+\d]/g, '')}`}><Phone size={18} />{text('Telefon', 'Call')}</a>}</div>
            {onMarkDelivered && !finished && trackable && <button disabled={busy} className="rider-complete" onClick={() => setConfirmFinish(true)}><Check size={17} />{text('Tandakan telah dihantar', 'Mark as delivered')}</button>}
            {live && point && destination && distanceMetres(point, destination) <= 200 && order.contact && <button className="rider-arrival" onClick={() => void action(() => launchWhatsApp({ phone: order.contact, message: text('Salam, rider Restoran Wawasan sudah berhampiran lokasi anda. Boleh saya sahkan tempat serahan?', 'Hello, your Restoran Wawasan rider is nearby. Could you confirm the handover point?') }))}><MessageCircle size={18} />{text('Sahkan tempat serahan melalui WhatsApp', 'Confirm handover point via WhatsApp')}</button>}
          </div>}
          {connection === 'offline' && <button className="rider-retry" onClick={refresh}><WifiOff size={17} />{text('Cuba sambung semula', 'Reconnect')}</button>}
          {error && <p role="alert" className="rider-warning">{error}</p>}
          {confirmFinish && <div className="rider-confirm" role="group" aria-label={text('Pengesahan serahan', 'Confirm handover')}><strong>{text('Pesanan telah diserahkan?', 'Has the order been handed over?')}</strong><p>{text('Perkongsian lokasi akan dihentikan.', 'Location sharing will stop.')}</p><div><button disabled={busy} onClick={() => setConfirmFinish(false)}>{text('Batal', 'Cancel')}</button><button disabled={busy} onClick={() => void action(async () => { await onMarkDelivered?.(order.id!); await stopRiderSharing(); setConfirmFinish(false); })}>{text('Ya, telah dihantar', 'Yes, delivered')}</button></div></div>}
          </div>
        </section>
      </div>
    </>;

  return <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
    <DialogContent showCloseButton={false} className={`rider-dialog${immersive ? ' rider-dialog--immersive' : ''}`} onCloseAutoFocus={event => {
      if (origin?.trigger.isConnected) { event.preventDefault(); origin.trigger.focus({ preventScroll: true }); }
    }}>
      {immersive && origin ? <RiderMapReveal origin={origin} closing={closing} onClosed={onClose}>{content}</RiderMapReveal> : content}
    </DialogContent>
  </Dialog>;
}
