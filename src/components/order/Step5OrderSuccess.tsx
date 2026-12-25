import React from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Check, FileText, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { scheduleLocalNotification, launchWhatsApp } from '@/lib/nativeService';
import { RESTORAN_CONTACT } from '@/constants/contact';
import { getAssetUrl } from '@/lib/utils';
import './order-sent.css';
import { formatEventDay, formatEventTime, toISODateString } from '@/lib/dateUtils';
import { getCustomerBookingPath } from '@/lib/appEntryRoutes';

interface OrderState {
  name: string;
  contact: string;
  date: string;
  time?: string;
  email: string;
  mealTypes: ('sarapan' | 'tengahari' | 'hitea')[];
  guests: number;
}

interface Step5OrderSuccessProps {
  orderState: OrderState;
  referenceNumber: string;
  bookingId?: string;
  getMealTypesLabel: () => string;
  emailStatus: 'idle' | 'sending' | 'success' | 'failed';
  /** Where the quotation actually went; empty falls back to the order's email. */
  emailSentTo?: string;
  setShowPdfPreviewModal: React.Dispatch<React.SetStateAction<boolean>>;
  handleResetForm: () => void;
  handleShareBookingReference: () => void;
  language?: 'en' | 'bm';
  tText: (en: string, bm: string) => string;
}

export function Step5OrderSuccess({
  orderState,
  referenceNumber,
  bookingId,
  getMealTypesLabel,
  emailStatus,
  emailSentTo,
  setShowPdfPreviewModal,
  handleResetForm,
  handleShareBookingReference,
  language = 'bm',
  tText,
}: Step5OrderSuccessProps) {
  const reduceMotion = useReducedMotion();
  const day = toISODateString(orderState.date);
  const eventWhen = [day ? formatEventDay(day, language).full : orderState.date, formatEventTime(orderState.time)].filter(Boolean).join(', ');
  const notifiedReference = React.useRef<string | null>(null);

  React.useEffect(() => {
    // A locale change or StrictMode effect replay is not a new order confirmation.
    if (!referenceNumber || notifiedReference.current === referenceNumber) return;
    notifiedReference.current = referenceNumber;
    // Preserve the existing order-received notification; the celebration itself
    // is now a lightweight, on-screen paper-stamp motion, not particle confetti.
    // Trigger native notification
    scheduleLocalNotification({
      id: Math.floor(Math.random() * 100000),
      title: tText('Catering request received', 'Tempahan katering diterima'),
      body: tText(
        `Thank you ${orderState.name}! Reference No: ${referenceNumber}. We will verify your menu shortly.`,
        `Terima kasih ${orderState.name}! No Rujukan: ${referenceNumber}. Kami akan mengesahkan menu anda segera.`
      ),
      delaySeconds: 1
    });
  }, [orderState.name, referenceNumber, tText]);

  return (
    <motion.div
      key="step5"
      initial={reduceMotion ? false : { opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-5 text-center"
    >
      <section aria-labelledby="booking-sent-heading" className="text-center">
        <div className="relative mx-auto max-w-md">
          <div className="relative mx-auto w-full max-w-[340px]">
            <img
              src={getAssetUrl('/assets/illustrations/catering-lunchbox-success.webp')}
              alt=""
              aria-hidden="true"
              width={1200}
              height={600}
              className="block h-auto w-full object-contain"
            />
            <motion.span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-[6%] right-[6%] z-10 flex min-h-[3.6rem] min-w-[7.5rem] flex-col items-center justify-center rounded-md border-[3px] border-double border-[var(--ui-action)] bg-[var(--ui-surface)] px-2 py-1 text-[var(--ui-action-text)] shadow-md"
              initial={reduceMotion ? false : { opacity: 0, scale: 1.38, rotate: -22 }}
              animate={{ opacity: 1, scale: 1, rotate: -9 }}
              transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 440, damping: 22, delay: 0.2 }}
            >
              <span className="font-display text-[10px] font-black leading-tight tracking-widest">WAWASAN</span>
              <span className="mt-0.5 flex items-center gap-1 text-[11px] font-black leading-tight tracking-wide">
                <Check size={13} strokeWidth={3} /> {tText('RECEIVED', 'DITERIMA')}
              </span>
            </motion.span>
          </div>
          <h2 id="booking-sent-heading" className="font-display text-3xl font-bold leading-tight text-foreground sm:text-4xl">
            {tText('Booking request sent!', 'Tempahan dihantar!')}
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
            {tText('Waiting for our check. We will contact you.', 'Menunggu semakan. Kami akan hubungi anda.')}
          </p>
        </div>
      </section>

      <section id="booking-summary" aria-labelledby="booking-summary-heading" className="text-left">
        <h3 id="booking-summary-heading" className="sr-only">{tText('Booking details', 'Butiran tempahan')}</h3>
        <dl className="booking-sent-facts">
          <div>
            <dt>{tText('Reference', 'No. rujukan')}</dt>
            <motion.dd
              className="select-all"
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduceMotion ? { duration: 0 } : { duration: 0.26, ease: 'easeOut', delay: 0.45 }}
            >{referenceNumber}</motion.dd>
          </div>
          <div>
            <dt>{tText('Event', 'Majlis')}</dt>
            <dd>{eventWhen}</dd>
          </div>
          <div>
            <dt>{tText('Meal', 'Hidangan')}</dt>
            <dd>{getMealTypesLabel()}, {orderState.guests} {tText('people', 'orang')}</dd>
          </div>
        </dl>
        {/* No price here: the restaurant sets it. An estimate drawn from nothing read as a quote. */}
        <div aria-live="polite" className="mt-3 text-sm text-muted-foreground">
          {emailStatus === 'sending' && (
            <p className="motion-safe:animate-pulse">{tText('Sending the quotation by email…', 'Sedang menghantar sebut harga melalui e-mel…')}</p>
          )}
          {emailStatus === 'success' && (
            <p className="flex items-start gap-1.5">
              <Check className="mt-0.5 size-4 shrink-0 text-[var(--ui-success)]" aria-hidden="true" />
              <span className="min-w-0 break-words">{tText(`Quotation sent to ${emailSentTo || orderState.email}`, `Sebut harga dihantar ke ${emailSentTo || orderState.email}`)}</span>
            </p>
          )}
          {emailStatus === 'failed' && (
            <p role="alert" className="font-semibold text-[var(--ui-danger-text)]">
              {tText('The quotation could not be sent by email. Open it below.', 'Sebut harga gagal dihantar melalui e-mel. Buka di bawah.')}
            </p>
          )}
        </div>
      </section>

      <div className="grid gap-3">
        <Button asChild size="cta" className="w-full">
          <Link to={getCustomerBookingPath(bookingId)}>
            {bookingId ? tText('View this booking', 'Lihat tempahan ini') : tText('View bookings', 'Lihat tempahan')}
          </Link>
        </Button>
        <Button variant="outline" className="w-full" onClick={() => setShowPdfPreviewModal(true)}>
          <FileText className="size-4" aria-hidden="true" />
          {tText('Quotation (PDF)', 'Sebut harga (PDF)')}
        </Button>
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            const message = tText(
              `*CATERING BOOKING REQUEST - RESTORAN WAWASAN PAK USOP*\n\n` +
              `*Reference No:* ${referenceNumber}\n` +
              `*Name:* ${orderState.name}\n` +
              `*Contact:* ${orderState.contact}\n` +
              `*Event Date:* ${orderState.date}\n` +
              `*Meal Block:* ${getMealTypesLabel()}\n` +
              `*Pax Count:* ${orderState.guests} pax\n\n` +
              `Hi Pak Usop / Restoran Wawasan, I have just submitted this catering request via the app. Looking forward to your quotation/confirmation!`,
              `*TEMPAHAN KATERING - RESTORAN WAWASAN PAK USOP*\n\n` +
              `*No. Rujukan:* ${referenceNumber}\n` +
              `*Nama:* ${orderState.name}\n` +
              `*Telefon:* ${orderState.contact}\n` +
              `*Tarikh Majlis:* ${orderState.date}\n` +
              `*Hidangan:* ${getMealTypesLabel()}\n` +
              `*Bilangan Pax:* ${orderState.guests} orang\n\n` +
              `Salam Pak Usop / Restoran Wawasan, saya telah menghantar tempahan katering ini melalui aplikasi. Mohon semakan dan sebut harga/pengesahan lanjut. Terima kasih!`
            );
            launchWhatsApp({
              phone: RESTORAN_CONTACT.whatsappRaw,
              message
            });
          }}
        >
          <MessageCircle className="size-4" aria-hidden="true" />
          {tText('Tell the restaurant on WhatsApp', 'Beritahu restoran di WhatsApp')}
        </Button>
        <div className="flex flex-wrap justify-center gap-x-2">
          <Button variant="link" onClick={handleShareBookingReference}>{tText('Share', 'Kongsi')}</Button>
          <Button variant="link" onClick={handleResetForm}>{tText('New booking', 'Tempahan baharu')}</Button>
        </div>
      </div>
    </motion.div>
  );
}
