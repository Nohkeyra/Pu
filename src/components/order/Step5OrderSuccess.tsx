import React from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { 
  Eye, 
  ArrowRight,
  Share2,
  MessageCircle,
  Clock3,
  Check,
  CalendarDays,
  UsersRound,
  ClipboardList,
  ArrowDown
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { scheduleLocalNotification, launchWhatsApp } from '@/lib/nativeService';
import { RESTORAN_CONTACT } from '@/constants/contact';
import { getAssetUrl } from '@/lib/utils';
import { getCustomerBookingPath } from '@/lib/appEntryRoutes';

interface OrderState {
  name: string;
  contact: string;
  date: string;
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
  tText,
}: Step5OrderSuccessProps) {
  const reduceMotion = useReducedMotion();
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
      <section aria-labelledby="booking-sent-heading" className="relative overflow-hidden rounded-[1.75rem] border border-orange-200/70 bg-[var(--ui-surface)] px-5 pb-6 pt-3 text-center shadow-sm dark:border-amber-400/15 dark:bg-[var(--ui-canvas)] sm:px-8">
        <div aria-hidden="true" className="pointer-events-none absolute -left-14 top-16 h-40 w-40 rounded-full bg-orange-200/35 blur-3xl dark:bg-orange-500/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 top-4 h-36 w-36 rounded-full bg-amber-200/40 blur-3xl dark:bg-amber-400/10" />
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
          <h2 id="booking-sent-heading" className="font-display text-3xl font-bold leading-tight tracking-tight text-[var(--ui-green)] dark:text-foreground sm:text-4xl">
            {tText('Booking request', 'Tempahan')} <span className="text-[var(--ui-orange)] dark:text-[var(--ui-orange)]">{tText('sent!', 'dihantar!')}</span>
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-foreground">
            {tText('Thank you! We will review your booking and get in touch to confirm.', 'Terima kasih! Kami akan semak tempahan anda dan menghubungi anda untuk pengesahan.')}
          </p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-orange-100 px-4 py-2 text-xs font-bold tracking-wide text-orange-800 dark:bg-amber-500/15 dark:text-amber-300">
            <Clock3 className="h-4 w-4" aria-hidden="true" />
            {tText('PENDING REVIEW', 'MENUNGGU SEMAKAN')}
          </div>
        </div>
      </section>

      <section id="booking-summary" aria-labelledby="booking-summary-heading" className="scroll-mt-24 rounded-2xl border border-orange-200/70 bg-[var(--ui-surface)] p-4 text-left shadow-sm dark:border-foreground/10 dark:bg-[var(--ui-canvas)] sm:p-5">
        <h3 id="booking-summary-heading" className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground dark:text-foreground">{tText('Booking details', 'Butiran tempahan')}</h3>
        <div className="flex items-center gap-3 border-b border-orange-100 py-3 dark:border-foreground/10">
          <ClipboardList className="h-5 w-5 shrink-0 text-orange-700 dark:text-amber-400" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm text-foreground">{tText('Reference number', 'Nombor rujukan')}</div>
          <motion.strong
            className="select-all break-all text-right text-sm text-[var(--ui-green)] dark:text-foreground"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.26, ease: 'easeOut', delay: 0.45 }}
          >{referenceNumber}</motion.strong>
        </div>
        <div className="flex items-center gap-3 border-b border-orange-100 py-3 dark:border-foreground/10">
          <CalendarDays className="h-5 w-5 shrink-0 text-orange-700 dark:text-amber-400" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm text-foreground">{tText('Event date', 'Tarikh majlis')}</div>
          <strong className="text-right text-sm text-[var(--ui-green)] dark:text-foreground">{orderState.date}</strong>
        </div>
        <div className="flex items-center gap-3 pt-3">
          <UsersRound className="h-5 w-5 shrink-0 text-orange-700 dark:text-amber-400" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm text-foreground">{tText('Guests', 'Bilangan tetamu')}</div>
          <strong className="text-right text-sm text-[var(--ui-green)] dark:text-foreground">{orderState.guests} {tText('people', 'orang')}</strong>
        </div>
      </section>

      <a href="#booking-more-details" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--ui-action)] px-4 py-3 text-sm font-bold text-[var(--ui-on-action)] shadow-sm transition-colors hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600">
        {tText('View more details', 'Lihat butiran lanjut')} <ArrowDown className="h-4 w-4" aria-hidden="true" />
      </a>

      {/* Booking details box */}
      <div id="booking-more-details" className="scroll-mt-24 bg-muted border border-stone/10 p-5 rounded-2xl text-left space-y-2.5">
        <div className="flex justify-between items-center text-xs">
          <span className="text-stone">{tText('Reference Number:', 'Nombor Rujukan')}</span>
          <span className="font-bold text-deep-forest text-sm tracking-wider select-all">{referenceNumber}</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-stone">{tText('PIC Name:', 'Nama')}</span>
          <span className="font-bold text-deep-forest">{orderState.name}</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-stone">{tText('PIC Contact:', 'Telefon')}</span>
          <span className="font-bold text-deep-forest">{orderState.contact}</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-stone">{tText('Event Date:', 'Tarikh Majlis')}</span>
          <span className="font-bold text-deep-forest">{orderState.date}</span>
        </div>
        <div className="flex justify-between items-center text-xs">
          <span className="text-stone">{tText('Meal serving:', 'Hidangan Untuk')}</span>
          <span className="font-bold text-deep-forest">
            {getMealTypesLabel()}
          </span>
        </div>
        
        <div className="border-t border-stone/10 pt-2.5 mt-2 space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-deep-forest uppercase tracking-wider">
              {tText('Est. Price per Pax:', 'Anggaran Harga per Pax:')}
            </span>
            <span className="text-xs font-bold text-deep-forest select-all">
              RM {(12 * (orderState.mealTypes.length || 1)).toFixed(2)} - RM {(22 * (orderState.mealTypes.length || 1)).toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-deep-forest uppercase tracking-wider">
              {tText('Estimated Total:', 'Anggaran Jumlah Kasar:')}
            </span>
            <span className="text-sm font-bold text-orange-600 dark:text-orange-400 select-all">
              RM {((orderState.guests || 1) * 12 * (orderState.mealTypes.length || 1)).toLocaleString('en-US', { minimumFractionDigits: 2 })} - RM {((orderState.guests || 1) * 22 * (orderState.mealTypes.length || 1)).toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex justify-between items-center pt-1.5 border-t border-dashed border-stone/10">
            <span className="text-xs text-muted-foreground font-medium">
              {tText('Official Invoice:', 'Invois Rasmi:')}
            </span>
            <span className="text-xs font-bold text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded uppercase tracking-wide">
              {tText('Quotation Pending (Awaiting Admin Billing)', 'Menunggu Sebut Harga (Menunggu Admin)')}
            </span>
          </div>
        </div>
      </div>

      {/* Email delivery status */}
      <div className="p-4 bg-card rounded-2xl border border-stone/10 text-left space-y-2.5 shadow-sm" aria-live="polite">
        <span className="microcopy-12-upper text-stone font-bold uppercase tracking-wider block">
          {tText('INVOICE DELIVERY STATUS', 'STATUS PENGHANTARAN INVOIS')}
        </span>

        <div className="space-y-1.5 text-xs text-stone">
          {emailStatus === 'sending' && (
            <p className="flex items-center gap-1.5 motion-safe:animate-pulse text-crisp-carrot">
              <span className="text-crisp-carrot font-bold">●</span>
              <span>{tText('Preparing and sending the invoice by email…', 'Sedang menyediakan dan menghantar invois melalui e-mel…')}</span>
            </p>
          )}

          {emailStatus === 'success' && (
            <p className="flex items-center gap-1.5 text-deep-forest font-semibold">
              <Check className="w-4 h-4 shrink-0 text-deep-forest" aria-hidden="true" />
              <span>{tText(`E-mailed copy successfully to ${emailSentTo || orderState.email}`, `Salinan invois emel berjaya dihantar ke ${emailSentTo || orderState.email}`)}</span>
            </p>
          )}

          {emailStatus === 'failed' && (
            <p className="flex items-center gap-1.5 text-rose-600 font-semibold">
              <span className="text-rose-600 font-bold">×</span>
              <span>{tText('The invoice could not be sent by email.', 'Invois gagal dihantar melalui e-mel.')}</span>
            </p>
          )}
        </div>
      </div>

      <p className="microcopy-12-upper text-stone italic">
        {tText('Please save or share this reference number for future inquiries.', 'Sila simpan nombor rujukan ini untuk rujukan masa hadapan.')}
      </p>

      {/* Success Screen Action Buttons */}
      <div className="flex flex-col gap-3 pt-2">
        {/* Direct WhatsApp Order Forwarding */}
        <Button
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
          className="w-full bg-[var(--ui-ink)] hover:brightness-110 text-[var(--ui-canvas)] h-13 rounded-2xl font-bold text-sm shadow-lg flex items-center justify-center gap-2 transition-transform active:scale-[0.96]"
        >
          <MessageCircle className="w-5 h-5 text-current" />
          <span>{tText(`Forward Order to WhatsApp (${RESTORAN_CONTACT.whatsappFormatted})`, `Hantar Tempahan ke WhatsApp (${RESTORAN_CONTACT.whatsappFormatted})`)}</span>
        </Button>

        <Button
          onClick={() => setShowPdfPreviewModal(true)}
          className="w-full bg-foreground hover:bg-foreground dark:bg-amber-600 dark:hover:bg-amber-500 text-card dark:text-background h-12 rounded-2xl font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Eye className="w-5 h-5 text-card dark:text-background" />
          <span>{tText('Preview & Download PDF Invoice', 'Pratonton & Muat Turun Invois PDF')}</span>
        </Button>

        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            onClick={handleResetForm}
            variant="outline"
            className="flex-1 border-stone/20 h-12 rounded-2xl font-bold text-sm text-stone cursor-pointer"
          >
            {tText('New Order Inquiry', 'Tempahan Baharu')}
          </Button>
          
          <Button
            onClick={handleShareBookingReference}
            variant="outline"
            className="flex-1 border-stone/20 h-12 rounded-2xl font-bold text-sm text-deep-forest cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-4 h-4 text-crisp-carrot" />
            <span>{tText('Share Booking Reference', 'Kongsi Rujukan Tempahan')}</span>
          </Button>
        </div>

        <Link
          to={getCustomerBookingPath(bookingId)}
          className="w-full h-12 rounded-2xl border border-stone/15 dark:border-foreground/10 flex items-center justify-center gap-2 text-deep-forest dark:text-foreground font-bold text-sm hover:bg-muted/50 transition-colors"
        >
          <span>{bookingId ? tText('View this booking', 'Lihat tempahan ini') : tText('View bookings', 'Lihat tempahan')}</span>
          <ArrowRight className="w-4 h-4 text-stone" aria-hidden="true" />
        </Link>
      </div>
    </motion.div>
  );
}
