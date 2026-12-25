import { RESTORAN_CONTACT } from '@/constants/contact';
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BadgeCheck, Coffee, UtensilsCrossed } from 'lucide-react';
import { WizardBackButton } from './WizardBackButton';
import { OrderSignInPanel } from './OrderSignInPanel';
import { Button } from '@/components/ui/button';
import { ResponsiveButtonGroup } from '@/components/ui/ResponsiveButtonGroup';
import { getAssetUrl, formatDateDisplay } from '@/lib/utils';
import { repairDishImage } from '@/lib/imageRepair';
import { isMenuCutoutImage } from '@/constants/menuImages';
import { getVerifiedOrderCompanyCode } from '@/lib/petronasAutofill';
import { submittedGuests, type FormMealId } from '@/lib/formMealPax';

function ReviewMenuImage({ item }: { item: any }) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const image = typeof item.image === 'string' && item.image.trim()
    ? repairDishImage(item, { useProxyForExternal: true, noFallback: true })
    : '';
  const url = image ? getAssetUrl(image) : '';
  const isDrink = String(item.category || '').toLowerCase() === 'drinks';
  return (
    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-white/10">
      {url && failedImage !== url ? (
        <img src={url} alt="" width={40} height={40} loading="lazy" decoding="async"
          className={`h-full w-full ${isMenuCutoutImage(image) ? 'object-contain' : 'object-cover'}`} onError={() => setFailedImage(url)} />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-stone-300" aria-hidden="true">
          {isDrink ? <Coffee className="h-4 w-4" /> : <UtensilsCrossed className="h-4 w-4" />}
        </span>
      )}
    </div>
  );
}

export interface Step4ReviewSubmitProps {
  orderState: any;
  /** Finance office of the company; blank when none was named. */
  financeEmail: string;
  isFinanceAccepted: boolean;
  getMealTypesLabel: () => string;
  isSubmitting: boolean;
  handleOrderSubmission: () => void;
  /** Guests get the sign-in choices in place of the Submit button. */
  isGuest?: boolean;
  signedInEmail?: string;
  emailVerified?: boolean;
  /** While the sign-in sheet is still closing it owns the focus. */
  signInSheetOpen?: boolean;
  googleBusy?: boolean;
  onGoogleSignIn?: () => void;
  onEmailSignIn?: () => void;
  setCurrentStep: (step: number) => void;
  triggerLightImpact: () => Promise<void>;
  tText: (en: string, bm: string) => string;
  t: (key: string) => string;
}

export function Step4ReviewSubmit({
  orderState,
  financeEmail,
  isFinanceAccepted,
  getMealTypesLabel,
  isSubmitting,
  handleOrderSubmission,
  isGuest = false,
  signedInEmail,
  emailVerified = true,
  signInSheetOpen = false,
  googleBusy = false,
  onGoogleSignIn = () => {},
  onEmailSignIn = () => {},
  setCurrentStep,
  triggerLightImpact,
  tText,
  t,
}: Step4ReviewSubmitProps) {
  const reduceMotion = useReducedMotion();
  const submitRef = useRef<HTMLButtonElement>(null);
  const [wasGuest, setWasGuest] = useState(isGuest);
  const [justSignedIn, setJustSignedIn] = useState(false);
  if (wasGuest !== isGuest) {
    setWasGuest(isGuest);
    setJustSignedIn(!isGuest);
  }

  // Signing in replaces the panel with the Submit button. Land the customer on it, once
  // the sign-in sheet has closed and given its focus back.
  useEffect(() => {
    if (!justSignedIn || signInSheetOpen) return;
    const timer = window.setTimeout(() => {
      submitRef.current?.focus({ preventScroll: true });
      submitRef.current?.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'center' });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [justSignedIn, signInSheetOpen, reduceMotion]);

  return (
    <motion.div
      key="step4"
      initial={reduceMotion ? false : { opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-5 text-left"
    >
      {/* A plain heading like steps 1 and 2: the progress card above already frames the step,
          so another card here only pushed the first field down (UI review 2026-12-18, item 2). */}
      <div className="customer-step-heading batik-header">
        <h2>
          {tText('Review & Confirm Inquiry', 'Semak & Sahkan')}
        </h2>
        <p>
          {tText('Double check all information below before submitting.', 'Sila semak butiran tempahan anda sebelum menghantar.')}
        </p>
      </div>

      <div className="space-y-4" data-tour="step4-review">
        
        {/* Event & Serve Summary */}
        <div className="bg-muted border border-stone/10 p-4 rounded-2xl space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="microcopy-12-upper font-bold text-deep-forest dark:text-foreground uppercase tracking-wider">
              {tText('Event Summary', 'Maklumat Majlis')}
            </h3>
            <button type="button" disabled={isSubmitting} onClick={() => setCurrentStep(1)}
              aria-label={tText('Edit event summary', 'Ubah maklumat majlis')}
              className="min-h-11 rounded-lg px-2 text-xs font-bold text-amber-800 hover:underline disabled:opacity-50 dark:text-amber-300">
              {tText('Edit', 'Ubah')}
            </button>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{tText('Event Type', 'Jenis Majlis')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground">
              {orderState.eventType === 'pejabat' ? tText('Corporate Feast', 'Jamuan Pejabat') : tText('Private Event', 'Lain-lain')}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{tText('Catering Block', 'Hidangan Untuk')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground">
              {getMealTypesLabel()}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{tText('Serving Style', 'Gaya Hidangan')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground">
              {orderState.preparationType === 'meal_box' ? tText('Pre-Pack Box', 'Set Box / Bungkus') : tText('Buffet Style', 'Hidangan Bufet')}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{tText('Quantity', 'Kuantiti')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground">
              {submittedGuests(orderState.mealTypes, orderState.mealGuests, orderState.guests).paxByMeal
                ? orderState.mealTypes.map((meal: FormMealId) => orderState.mealGuests?.[meal]).join(' / ')
                : orderState.guests} {tText('pax', 'orang')}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{tText('Date & Time', 'Tarikh & Masa')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground">{formatDateDisplay(orderState.date)} @ {orderState.time}</span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{tText('Method', 'Kaedah')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground">
              {orderState.delivery === 'delivery' ? tText('Delivery to Location', 'Hantar ke Lokasi') : tText('Self-pickup', 'Ambil sendiri')}
            </span>
          </div>
        </div>

        {/* Customer Billing Summary */}
        <div className="bg-muted border border-stone/10 p-4 rounded-2xl space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="microcopy-12-upper font-bold text-deep-forest dark:text-foreground uppercase tracking-wider">
              {tText('Customer & Billing Info', 'Maklumat Pembayar')}
            </h3>
            <button type="button" disabled={isSubmitting} onClick={() => setCurrentStep(3)}
              aria-label={tText('Edit customer details', 'Ubah butiran pelanggan')}
              className="min-h-11 rounded-lg px-2 text-xs font-bold text-amber-800 hover:underline disabled:opacity-50 dark:text-amber-300">
              {tText('Edit', 'Ubah')}
            </button>
          </div>
          {orderState.eventType === 'pejabat' && (
            <>
              <div className="flex justify-between items-start text-xs gap-4">
                <span className="text-foreground dark:text-muted-foreground font-medium shrink-0">{tText('Organization', 'Syarikat/Kementerian')}</span>
                <span className="font-bold text-deep-forest dark:text-foreground text-right">
                  {orderState.companyName === 'other' ? orderState.customCompany : orderState.companyName}
                </span>
              </div>
              {(() => {
                const selectedCompanyText =
                  orderState.companyName === 'other'
                    ? orderState.customCompany
                    : orderState.companyName;
                const verifiedCode = getVerifiedOrderCompanyCode({
                  to: selectedCompanyText,
                  companyCode: orderState.companyCode,
                });
                return verifiedCode ? (
                  <div className="flex justify-between items-center text-xs gap-4">
                    <span className="text-foreground dark:text-muted-foreground font-medium shrink-0">
                      {tText('PETRONAS Code', 'Kod PETRONAS')}
                    </span>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                      {verifiedCode}
                    </span>
                  </div>
                ) : null;
              })()}
              {orderState.billingAddress?.trim() && (
                <div className="flex justify-between items-start text-xs gap-4">
                  <span className="text-foreground dark:text-muted-foreground font-medium shrink-0">{t('order_review_billing_address')}</span>
                  <span className="min-w-0 font-bold text-deep-forest dark:text-foreground text-right whitespace-pre-wrap break-words">{orderState.billingAddress.trim()}</span>
                </div>
              )}
              {orderState.department && (
                <div className="flex justify-between items-start text-xs gap-4">
                  <span className="text-foreground dark:text-muted-foreground font-medium shrink-0">{tText('Division / Dept', 'Bahagian / Jabatan')}</span>
                  <span className="font-bold text-deep-forest dark:text-foreground text-right">{orderState.department}</span>
                </div>
              )}
              {orderState.attn && (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-foreground dark:text-muted-foreground font-medium">{t('attn')}</span>
                  <span className="font-bold text-deep-forest dark:text-foreground">{orderState.attn}</span>
                </div>
              )}
            </>
          )}
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{orderState.eventType === 'pejabat' ? t('review_name_pic') : tText('Name', 'Nama')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground">{orderState.name}</span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{tText('PIC Phone', 'Telefon')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground">{orderState.contact}</span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-foreground dark:text-muted-foreground font-medium">{tText('PIC Email', 'E-mel')}</span>
            <span className="font-bold text-deep-forest dark:text-foreground break-all text-right">{orderState.email}</span>
          </div>
          {financeEmail && (
            <div className="flex justify-between items-start text-xs gap-4">
              <span className="text-foreground dark:text-muted-foreground font-medium shrink-0">{t('order_review_finance_email')}</span>
              <span className="min-w-0 font-bold text-deep-forest dark:text-foreground break-all text-right">
                {financeEmail}
                {isFinanceAccepted && (
                  <BadgeCheck role="img" aria-label={t('finance_email_accepted')} className="ml-1 inline h-4 w-4 align-text-bottom !text-[var(--ui-confirmed)]" />
                )}
              </span>
            </div>
          )}
          {orderState.delivery === 'pickup' ? (
            <div className="flex justify-between items-start text-xs gap-4">
              <span className="text-foreground dark:text-muted-foreground font-medium shrink-0">{tText('Collect at', 'Tempat ambil')}</span>
              <span className="font-bold text-deep-forest dark:text-foreground text-right">{RESTORAN_CONTACT.address}</span>
            </div>
          ) : (
            <div className="flex justify-between items-start text-xs gap-4">
              <span className="text-foreground dark:text-muted-foreground font-medium shrink-0">{tText('Venue Location', 'Lokasi')}</span>
              <span className="font-bold text-deep-forest dark:text-foreground text-right">{orderState.location}</span>
            </div>
          )}
          {orderState.delivery !== 'pickup' && orderState.locationDetails?.trim() && (
            <div className="flex justify-between items-start text-xs gap-4">
              <span className="text-foreground dark:text-muted-foreground font-medium shrink-0">{t('order_review_location_details')}</span>
              <span className="min-w-0 font-bold text-deep-forest dark:text-foreground text-right whitespace-pre-wrap break-words">{orderState.locationDetails.trim()}</span>
            </div>
          )}
          {orderState.notes?.trim() && (
            <div className="border-t border-stone/10 pt-3 text-xs dark:border-foreground/10">
              <p className="font-medium text-foreground dark:text-muted-foreground">{tText('Additional Notes', 'Nota Tambahan')}</p>
              <p className="mt-1 whitespace-pre-wrap break-words font-semibold text-deep-forest dark:text-foreground">{orderState.notes}</p>
            </div>
          )}
        </div>

        {/* Selected Menu Dishes Summary */}
        <div className="bg-charcoal text-white p-5 rounded-2xl shadow-lg border border-charcoal/85 relative overflow-hidden space-y-3">
          {/* Background Batik Pattern */}
          <div 
            className="absolute inset-0 opacity-[0.25] pointer-events-none"
            style={{
              backgroundImage: `url(${getAssetUrl('/assets/heritage/batik_pattern.jpg')})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          />
          <div className="absolute inset-0 pattern-dots opacity-20 pointer-events-none" />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <h3 className="microcopy-12-upper font-bold text-amber-200 uppercase tracking-wider">
              {tText('Selected Dishes Menu', 'Senarai Hidangan')}
            </h3>
            <button type="button" disabled={isSubmitting} onClick={() => setCurrentStep(2)}
              aria-label={tText('Edit selected menu', 'Ubah pilihan menu')}
              className="min-h-11 rounded-lg px-2 text-xs font-bold text-amber-200 hover:underline disabled:opacity-50">
              {tText('Edit', 'Ubah')}
            </button>
          </div>
          <div className="relative z-10 text-xs text-white space-y-2 font-semibold">
            {orderState.dishes.length > 0 && (
              <>
                <p className="text-stone-300 microcopy-12 uppercase">{tText('Main Dishes & Drinks:', 'Hidangan & Minuman:')}</p>
                <div className="space-y-1 pl-1">
                  {orderState.dishes.map((d: any) => (
                      <div key={d.id} className="flex items-center gap-2.5 bg-white/10 border border-white/5 p-1.5 pr-2.5 rounded-lg text-xs">
                        <ReviewMenuImage item={d} />
                        <span className="text-white font-medium flex-1 leading-tight">{tText(d.nameEn, d.nameBm)}</span>
                      </div>
                  ))}
                </div>
              </>
            )}
            
            {orderState.customMenu?.trim() && (
              <div className="border-t border-white/15 pt-3">
                <p className="text-stone-300 microcopy-12 uppercase">{tText('Custom Menu Request:', 'Permintaan Menu Khas:')}</p>
                <p className="mt-1 whitespace-pre-wrap break-words font-medium text-white">{orderState.customMenu}</p>
              </div>
            )}
          </div>
        </div>

        {/* Pricing Summary Removed per business rules */}
        <div className="bg-card border border-[var(--color-light-forest)] dark:border-secondary p-5 rounded-2xl shadow-sm space-y-4">
          <div className="flex flex-col items-center justify-center text-center space-y-2 py-2">
            <span className="text-sm font-bold text-deep-forest dark:text-foreground uppercase tracking-wider">
              {tText('Price to be determined', 'Harga akan ditentukan')}
            </span>
            <p className="text-xs text-muted-foreground">
              {tText('The final price will be calculated and provided by our team after you submit your request.', 'Harga akhir akan dikira dan dimaklumkan oleh pasukan kami selepas tempahan dihantar.')}
            </p>
          </div>
        </div>

      </div>

      {isGuest && (
        <OrderSignInPanel googleBusy={googleBusy} onGoogleSignIn={onGoogleSignIn} onEmailSignIn={onEmailSignIn} t={t} />
      )}
      {/* Always in the page, so screen readers hear the change after signing in. */}
      <div role="status" className="customer-order-signed-in" hidden={!justSignedIn || isGuest}>
        {justSignedIn && !isGuest && (
          <>
            {signedInEmail && <p>{t('order_signed_in_as')} <strong>{signedInEmail}</strong></p>}
            <p>{t(emailVerified ? 'order_signed_in_next' : 'order_verify_email_next')}</p>
          </>
        )}
      </div>

      <ResponsiveButtonGroup stackOnMobile={false} className="customer-review-actions pt-2">
        <WizardBackButton label={t('back')} onClick={() => { void triggerLightImpact(); setCurrentStep(3); }} disabled={isSubmitting} />
        {!isGuest && (
          <Button
            ref={submitRef}
            onClick={handleOrderSubmission}
            disabled={isSubmitting}
            data-tour="step4-submit"
            className="customer-next-button flex-[2] bg-[var(--ui-action)] hover:brightness-105 text-[var(--ui-on-action)] min-h-12 rounded-2xl font-bold text-sm shadow-md"
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                {tText('Submitting...', 'Menghantar...')}
              </span>
            ) : (
              tText('Submit Order', 'Tempah')
            )}
          </Button>
        )}
      </ResponsiveButtonGroup>
    </motion.div>
  );
}
