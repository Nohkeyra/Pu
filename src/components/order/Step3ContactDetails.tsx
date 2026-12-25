import type { Dispatch, SetStateAction } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Truck,
  Store,
  ArrowRight,
  Sparkles,
  Building2,
  Check,
  ChevronDown,
} from 'lucide-react';
import { WizardBackButton } from './WizardBackButton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { FormError } from '@/components/ui/FormError';
import { ResponsiveButtonGroup } from '@/components/ui/ResponsiveButtonGroup';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/Skeleton';
import { SAVED_COMPANIES } from '@/constants/companies';
import { getMalaysiaHolidayInfo, HOLIDAY_COVERAGE_END } from '@/constants/malaysiaHolidays';
import { getBookingNoticeHours, getEarliestBookingSlot } from '@/lib/dateUtils';
import { handleRadioGroupKeyDown } from '@/lib/radioGroup';
import { LocationAutocompletePicker } from '@/components/order/LocationAutocompletePicker';
import { billingAddressForCompany } from '@/lib/orderBillingAddress';
import { FINANCE_EMAIL_MAX_LENGTH, financeEmailForCompany } from '@/lib/invoiceRecipients';
import { LOCATION_DETAILS_MAX_LENGTH } from '@/lib/locationDetails';
import { PetronasCompanyFieldNotice } from '@/components/order/PetronasCompanyFieldNotice';
import { OrganizationCombobox, OTHER_ORGANIZATION } from '@/components/order/OrganizationCombobox';
import { buildOrganizationOptions } from '@/components/order/organizationSearch';
import {
  PETRONAS_COMPANIES,
  applyCanonicalCompanyName,
  resolveVerifiedPetronasCode,
} from '@/lib/petronasAutofill';
import type { OrderState } from '@/components/order/OrderForm';
import type { OrderContactField, OrderContactErrors } from '@/lib/orderContactValidation';

interface SavedLocation {
  id: string;
  label: string;
  address: string;
  details?: string;
}

interface Step3ContactDetailsProps {
  orderState: OrderState;
  setOrderState: Dispatch<SetStateAction<OrderState>>;
  isProfileLoading: boolean;
  savedLocations: SavedLocation[];
  isDetectingLocation: boolean;
  handleDetectLocation: (signal: AbortSignal) => Promise<{ lat: number; lng: number } | undefined>;
  handleStepNext: (step: number) => Promise<void> | void;
  setCurrentStep: Dispatch<SetStateAction<number>>;
  triggerLightImpact: () => Promise<void> | void;
  currentUser?: any;
  handleSyncFromActiveProfile?: () => void;
  tText: (en: string, bm: string) => string;
  t: (key: string) => string;
  fieldErrors: OrderContactErrors;
  clearFieldError: (field: OrderContactField) => void;
}

// Built once: the saved panels and PETRONAS entities never change at runtime.
const organizationOptions = buildOrganizationOptions(
  SAVED_COMPANIES,
  PETRONAS_COMPANIES,
  (value) => resolveVerifiedPetronasCode(value).companyCode,
);

const deliveryOptionClass = 'group relative flex min-h-[105px] cursor-pointer select-none flex-col items-center justify-between rounded-2xl border border-[color:var(--ui-border)] bg-[var(--ui-surface)] p-3 text-center transition-all duration-200 hover:bg-[var(--ui-raised)] aria-checked:border-[color:var(--ui-order-selection)] aria-checked:ring-1 aria-checked:ring-[var(--ui-order-selection)]/30 active:scale-[0.99]';
const deliverySelectionMarkClass = 'absolute end-2.5 top-2.5 hidden size-4 text-[color:var(--ui-order-selection)] group-aria-checked:block';
const deliveryIconClass = 'size-4 text-[color:var(--ui-muted)] group-aria-checked:text-[color:var(--ui-order-selection)]';

export function Step3ContactDetails({
  orderState,
  setOrderState,
  isProfileLoading,
  savedLocations,
  isDetectingLocation,
  handleDetectLocation,
  handleStepNext,
  setCurrentStep,
  triggerLightImpact,
  currentUser,
  handleSyncFromActiveProfile,
  tText,
  t,
  fieldErrors,
  clearFieldError,
}: Step3ContactDetailsProps) {
  const reduceMotion = useReducedMotion();
  // The sticky mobile action and the in-form action must validate identically.
  const validateAndNext = () => handleStepNext(3);

  return (
    <motion.div
      key="step3"
      initial={reduceMotion ? false : { opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-5 text-left"
    >
      {/* A plain heading like steps 1 and 2: the progress card above already frames the step,
          so another card here only pushed the first field down (UI review 2026-12-18, item 2). */}
      <div className="customer-step-heading batik-header">
        <h2>
          {tText('Enter Booking Details', 'Butiran Tempahan')}
        </h2>
        <p>
          {tText(
            'Fill in event details, billing and delivery method.',
            'Isi maklumat majlis, pembayar, dan kaedah penghantaran.'
          )}
        </p>
      </div>

      <div className="space-y-4">
        {/* Active Profile Session Auto-complete Notice */}
        {currentUser && (
          <div className="bg-primary/10 border border-primary/20 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ui-action-text)] font-semibold">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--ui-action-text)] shrink-0 animate-pulse" />
              <span>
                {tText(
                  'Corporate & billing details auto-filled from your active profile session.',
                  'Butiran korporat & bil diisi secara automatik daripada profil aktif anda.'
                )}
              </span>
            </div>
            {handleSyncFromActiveProfile && (
              <Button
                type="button"
                onClick={handleSyncFromActiveProfile}
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs font-bold rounded-lg shrink-0 border-primary/30 text-[var(--ui-action-text)] hover:bg-primary/15"
              >
                {tText('Re-sync Profile', 'Kemaskini daripada Profil')}
              </Button>
            )}
          </div>
        )}

        {/* Conditionally Render Company/Department selection for Office event */}
        {/* A titled group, not a card inside the form card (UI review 2026-12-18, item 2). */}
        {orderState.eventType === 'pejabat' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-secondary/70">
              <div className="w-6 h-6 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <Building2 className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                {tText('Corporate Billing Details', 'Maklumat Bil Korporat / Jabatan')}
              </span>
            </div>

            {/* Ministry / Main Organization */}
            <div className="space-y-1.5">
              <Label htmlFor="order-company-select" className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider flex items-center justify-between">
                <span>
                  {tText(
                    'Company / Ministry / Main Agency *',
                    'Syarikat / Kementerian / Agensi Utama *'
                  )}
                </span>
              </Label>
              {isProfileLoading ? (
                <Skeleton className="h-11 w-full rounded-xl" />
              ) : (
                <>
                  <OrganizationCombobox
                    id="order-company-select"
                    value={orderState.companyName}
                    options={organizationOptions}
                    invalid={Boolean(fieldErrors.companyName)}
                    describedBy={fieldErrors.companyName ? 'company-error' : undefined}
                    tText={tText}
                    onSelect={(val) => {
                      clearFieldError('companyName');
                      const verified =
                        val === OTHER_ORGANIZATION ? { companyCode: '' } : resolveVerifiedPetronasCode(val);
                      setOrderState((prev) => ({
                        ...prev,
                        companyName: val,
                        companyCode: verified.companyCode,
                        billingAddress: billingAddressForCompany(val, prev),
                        financeEmail: financeEmailForCompany(val, prev),
                      }));
                    }}
                  />

                  {orderState.companyName === 'other' && (
                    <>
                      <Label htmlFor="custom-company-input" className="sr-only">
                        {tText('Other organisation name', 'Nama organisasi lain')}
                      </Label>
                      <Input
                        id="custom-company-input"
                        value={orderState.customCompany}
                        onChange={(e) => {
                          clearFieldError('customCompany');
                          const nextCustom = e.target.value;
                          const verified = resolveVerifiedPetronasCode(nextCustom);
                          setOrderState((prev) => ({
                            ...prev,
                            customCompany: nextCustom,
                            companyCode: verified.companyCode,
                          }));
                        }}
                        placeholder={tText(
                          'Type Company/Department Name',
                          'Taip nama syarikat atau kementerian'
                        )}
                        aria-invalid={Boolean(fieldErrors.customCompany)}
                        aria-describedby={
                          fieldErrors.customCompany ? 'custom-company-error' : undefined
                        }
                        required
                        className="mt-2 h-11 rounded-xl font-sans bg-card dark:bg-background/60 border-secondary dark:border-secondary/80 focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 shadow-xs"
                      />
                      {fieldErrors.customCompany && (
                        <FormError id="custom-company-error" message={fieldErrors.customCompany} />
                      )}
                    </>
                  )}
                  <PetronasCompanyFieldNotice
                    companyValue={
                      orderState.companyName === 'other'
                        ? orderState.customCompany
                        : orderState.companyName
                    }
                    companyCode={orderState.companyCode}
                    language={tText('en', 'bm')}
                    onSelectCanonical={(canonicalName, code) => {
                      clearFieldError('companyName');
                      clearFieldError('customCompany');
                      setOrderState((prev) => {
                        if (prev.companyName === 'other') {
                          return {
                            ...prev,
                            customCompany: applyCanonicalCompanyName(
                              prev.customCompany,
                              canonicalName
                            ),
                            companyCode: code,
                          };
                        }
                        return {
                          ...prev,
                          companyName: canonicalName,
                          companyCode: code,
                        };
                      });
                    }}
                  />
                  {fieldErrors.companyName && (
                    <FormError id="company-error" message={fieldErrors.companyName} />
                  )}
                </>
              )}
            </div>

            {/* After the company: picking one can fill this address. */}
            <div className="space-y-1.5">
              <Label htmlFor="order-billing-address" className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider">
                {tText('Company billing address', 'Alamat bil syarikat')}
              </Label>
              <Input
                id="order-billing-address"
                maxLength={1000}
                value={orderState.billingAddress}
                onChange={(event) =>
                  setOrderState((previous) => ({ ...previous, billingAddress: event.target.value, billingAddressEdited: true }))
                }
                placeholder={tText(
                  'Address printed on the invoice',
                  'Alamat untuk dipaparkan dalam invois'
                )}
              />
            </div>

            {/* Optional invoice details stay folded unless already filled. */}
            <details
              className="group rounded-xl border border-secondary dark:border-secondary/80"
              open={Boolean(orderState.department || orderState.attn) || undefined}
            >
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-deep-forest dark:text-foreground [&::-webkit-details-marker]:hidden">
                {t('order_more_details')}
                <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <div className="space-y-4 px-3 pb-3">
                {/* Division / Department (Optional) */}
                <div className="space-y-1.5">
                  <Label
                    htmlFor="order-department"
                    className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider"
                  >
                    {tText(
                      'Division / Department / Branch (Optional)',
                      'Bahagian / Jabatan / Cawangan (Pilihan)'
                    )}
                  </Label>
                  <Input
                    id="order-department"
                    value={orderState.department || ''}
                    onChange={(e) => setOrderState((prev) => ({ ...prev, department: e.target.value }))}
                    placeholder={tText(
                      'e.g. Information Technology & Communications (Optional)',
                      'Contoh: Bahagian Teknologi Maklumat & Komunikasi (Pilihan)'
                    )}
                    className="h-11 rounded-xl font-sans bg-card dark:bg-background/60 border-secondary dark:border-secondary/80 focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 shadow-xs"
                  />
                </div>

                {/* Attention To */}
                <div className="space-y-1.5">
                  <Label
                    htmlFor="order-attn"
                    className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider"
                  >
                    {t('attn_field')}
                  </Label>
                  <Input
                    id="order-attn"
                    value={orderState.attn || ''}
                    onChange={(e) => setOrderState((prev) => ({ ...prev, attn: e.target.value }))}
                    placeholder={tText(
                      'e.g. Encik Ahmad / Puan Rosnah (Optional)',
                      'Contoh: Encik Ahmad / Puan Rosnah (Pilihan)'
                    )}
                    className="h-11 rounded-xl font-sans bg-card dark:bg-background/60 border-secondary dark:border-secondary/80 focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 shadow-xs"
                  />
                </div>
              </div>
            </details>
          </div>
        )}

        {/* Name Input */}
        <div className="space-y-1.5">
          <Label
            htmlFor="contact-name"
            className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider"
          >
            {orderState.eventType === 'pejabat' ? `${t('name_pic')} *` : tText('Full Name *', 'Nama Penuh *')}
          </Label>
          <Input
            id="contact-name"
            data-tour="step3-name"
            autoComplete="name"
            value={orderState.name}
            onChange={(e) => {
              clearFieldError('name');
              setOrderState((prev) => ({ ...prev, name: e.target.value }));
            }}
            placeholder={tText('e.g. Ahmad bin Abdullah', 'Contoh: Ahmad bin Abdullah')}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? 'name-error' : undefined}
            className="h-11 rounded-xl font-sans"
          />
          {fieldErrors.name && <FormError id="name-error" message={fieldErrors.name} />}
        </div>

        {/* Phone Input */}
        <div className="space-y-1.5">
          <Label
            htmlFor="contact-phone"
            className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider"
          >
            {tText('Contact Phone *', 'Nombor Telefon *')}
          </Label>
          <Input
            id="contact-phone"
            data-tour="step3-contact"
            type="tel"
            autoComplete="tel"
            maxLength={50}
            value={orderState.contact}
            onChange={(e) => {
              clearFieldError('contact');
              setOrderState((prev) => ({ ...prev, contact: e.target.value }));
            }}
            placeholder={tText('e.g. 012-345 6789', 'Contoh: 012-345 6789')}
            aria-invalid={Boolean(fieldErrors.contact)}
            aria-describedby={fieldErrors.contact ? 'contact-error' : undefined}
            className="h-11 rounded-xl font-sans"
          />
          {fieldErrors.contact && <FormError id="contact-error" message={fieldErrors.contact} />}
        </div>

        {/* Email Input */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label
              htmlFor="contact-email"
              className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider"
            >
              {tText('Email Address *', 'Alamat E-mel *')}
            </Label>
            <Input
              id="contact-email"
              data-tour="step3-email"
              type="email"
              autoComplete="email"
              value={orderState.email}
              onChange={(e) => {
                clearFieldError('email');
                setOrderState((prev) => ({ ...prev, email: e.target.value }));
              }}
              placeholder={tText('e.g. ahmad@gmail.com', 'Contoh: ahmad@gmail.com')}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'email-error' : undefined}
              className="h-11 rounded-xl font-sans"
            />
            {fieldErrors.email && <FormError id="email-error" message={fieldErrors.email} />}
          </div>

          {/* The invoice goes straight to their finance office, so nobody has to ask for it later. */}
          {orderState.eventType === 'pejabat' && (
            <div className="space-y-1.5">
              <Label htmlFor="contact-finance-email" className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider">
                {t('order_finance_email')}
              </Label>
              <Input
                id="contact-finance-email"
                type="email"
                autoComplete="off"
                maxLength={FINANCE_EMAIL_MAX_LENGTH}
                value={orderState.financeEmail}
                onChange={(e) => {
                  clearFieldError('financeEmail');
                  setOrderState((prev) => ({ ...prev, financeEmail: e.target.value, financeEmailCompany: undefined }));
                }}
                placeholder={t('order_finance_email_placeholder')}
                aria-invalid={Boolean(fieldErrors.financeEmail)}
                aria-describedby={fieldErrors.financeEmail ? 'finance-email-error' : 'finance-email-hint'}
                className="h-11 rounded-xl font-sans"
              />
              {fieldErrors.financeEmail
                ? <FormError id="finance-email-error" message={fieldErrors.financeEmail} />
                : <p id="finance-email-hint" className="text-xs text-stone">{t('order_finance_email_hint')}</p>}
            </div>
          )}
        </div>

        {/* Date & Time Inputs */}
        {(() => {
          const holidayInfo = getMalaysiaHolidayInfo(orderState.date);
          const earliestSlot = getEarliestBookingSlot(orderState.guests);
          const requiresNotice = getBookingNoticeHours(orderState.guests) > 0;
          return (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label
                      htmlFor="event-date"
                      className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider"
                    >
                      {tText('Event Date *', 'Tarikh Majlis *')}
                    </Label>
                    <span className="text-xs font-semibold text-[var(--ui-action-text)]">
                      {requiresNotice ? tText('Min. 12 hours notice', 'Min. 12 jam awal') : tText('Same-day booking', 'Tempahan hari sama')}
                    </span>
                  </div>
                  <input
                    id="event-date"
                    data-tour="step3-date"
                    type="date"
                    value={orderState.date}
                    min={earliestSlot.date}
                    max={HOLIDAY_COVERAGE_END}
                    onChange={(e) => {
                      clearFieldError('date');
                      setOrderState((prev) => ({ ...prev, date: e.target.value }));
                    }}
                    aria-invalid={Boolean(fieldErrors.date)}
                    aria-describedby={fieldErrors.date ? 'date-error' : undefined}
                    className="w-full h-11 px-4 border border-stone/20 bg-card text-deep-forest dark:text-foreground dark:bg-secondary rounded-xl font-sans text-sm outline-none focus-visible:border-crisp-carrot focus-visible:shadow-[0_0_0_4px_var(--color-input-focus-shadow)]"
                  />
                  {fieldErrors.date && <FormError id="date-error" message={fieldErrors.date} />}
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="event-time"
                    className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider"
                  >
                    {tText('Serving Time *', 'Masa Majlis *')}
                  </Label>
                  <input
                    id="event-time"
                    data-tour="step3-time"
                    type="time"
                    value={orderState.time}
                    min={orderState.date === earliestSlot.date ? earliestSlot.time : undefined}
                    onChange={(e) => {
                      clearFieldError('time');
                      setOrderState((prev) => ({ ...prev, time: e.target.value }));
                    }}
                    aria-invalid={Boolean(fieldErrors.time)}
                    aria-describedby={fieldErrors.time ? 'time-error' : undefined}
                    className="w-full h-11 px-4 border border-stone/20 bg-card text-deep-forest dark:text-foreground dark:bg-secondary rounded-xl font-sans text-sm outline-none focus-visible:border-crisp-carrot focus-visible:shadow-[0_0_0_4px_var(--color-input-focus-shadow)]"
                  />
                  {fieldErrors.time && <FormError id="time-error" message={fieldErrors.time} />}
                </div>
              </div>

              {/* Smart Holiday / Peak Day Banner */}
              {holidayInfo && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-3 rounded-xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 flex items-start gap-2.5 text-left"
                >
                  <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 text-xs">
                    <Badge variant="warning" className="font-bold">
                      {tText('Public Holiday Detected:', 'Cuti Umum Diimbas:')} {holidayInfo.nameBm}{' '}
                      ({holidayInfo.nameEn})
                    </Badge>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      {holidayInfo.noticeBm ||
                        tText(
                          'High demand day. Your slot is prioritized once confirmed with kitchen admin.',
                          'Musim tempahan puncak. Slot anda diberi keutamaan selepas pengesahan dapur.'
                        )}
                    </p>
                  </div>
                </motion.div>
              )}
            </div>
          );
        })()}

        {/* Delivery vs Pickup Method Cards */}
        <div className="space-y-1.5 pt-1">
          <Label className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider block">
            {tText('Delivery Method *', 'Kaedah Penghantaran *')}
          </Label>

          <div
            className="grid grid-cols-2 gap-2.5"
            role="radiogroup"
            aria-label={tText('Delivery method', 'Kaedah Penghantaran')}
            aria-invalid={Boolean(fieldErrors.delivery)}
            aria-describedby={fieldErrors.delivery ? 'delivery-method-error' : undefined}
            onKeyDown={handleRadioGroupKeyDown}
            data-tour="step3-delivery"
          >
            <button
              type="button"
              role="radio"
              aria-checked={orderState.delivery === 'delivery'}
              tabIndex={orderState.delivery === 'pickup' ? -1 : 0}
              onClick={() => {
                clearFieldError('delivery');
                setOrderState((prev) => ({ ...prev, delivery: 'delivery' }));
              }}
              className={deliveryOptionClass}
            >
              <Check aria-hidden="true" className={deliverySelectionMarkClass} />
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-[color:var(--ui-border)] bg-[var(--ui-raised)] transition-colors">
                <Truck aria-hidden="true" className={deliveryIconClass} />
              </div>
              <div className="w-full">
                <span className="text-xs sm:text-sm font-bold block leading-tight text-deep-forest dark:text-foreground">
                  {tText('Delivery', 'Hantar ke Lokasi')}
                </span>
                <span className="text-xs text-[var(--ui-muted)] leading-tight font-normal block mt-0.5">
                  {tText('Direct to venue', 'Dihantar ke majlis')}
                </span>
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={orderState.delivery === 'pickup'}
              tabIndex={orderState.delivery === 'pickup' ? 0 : -1}
              onClick={() => {
                clearFieldError('delivery');
                clearFieldError('location');
                setOrderState((prev) => ({ ...prev, delivery: 'pickup' }));
              }}
              className={deliveryOptionClass}
            >
              <Check aria-hidden="true" className={deliverySelectionMarkClass} />
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-[color:var(--ui-border)] bg-[var(--ui-raised)] transition-colors">
                <Store aria-hidden="true" className={deliveryIconClass} />
              </div>
              <div className="w-full">
                <span className="text-xs sm:text-sm font-bold block leading-tight text-deep-forest dark:text-foreground">
                  {tText('Self-pickup', 'Ambil sendiri')}
                </span>
                <span className="text-xs text-[var(--ui-muted)] leading-tight font-normal block mt-0.5">
                  {tText('Collect at Presint 2', 'Di Presint 2, Putrajaya')}
                </span>
              </div>
            </button>
          </div>
          {fieldErrors.delivery && <FormError id="delivery-method-error" message={fieldErrors.delivery} />}
        </div>

        {/* Pickup happens at the restaurant: no venue address to ask for. */}
        {orderState.delivery !== 'pickup' && (
          <>
            {/* Geolocation Autocomplete Venue Location & Pin Map */}
            <div className="space-y-1.5">
              <LocationAutocompletePicker
                value={orderState.location}
                coordinates={orderState.locationCoordinates}
                onChange={(address, coordinates, savedDetails) => {
                  clearFieldError('location');
                  setOrderState((prev) => ({
                    ...prev,
                    location: address,
                    locationCoordinates: coordinates,
                    // A saved location brings its own block/floor/room note.
                    ...(savedDetails !== undefined ? { locationDetails: savedDetails } : {}),
                  }));
                }}
                onDetectLocation={handleDetectLocation}
                isDetectingLocation={isDetectingLocation}
                savedLocations={savedLocations}
                fieldError={fieldErrors.location}
                tText={tText}
              />
              {fieldErrors.location && <FormError id="location-error" message={fieldErrors.location} />}
            </div>

            {/* Block / floor / room for the rider. Kept apart from the address so the pin stays. */}
            <div className="space-y-1.5">
              <Label
                htmlFor="location-details"
                className="text-xs font-bold text-stone uppercase tracking-wider"
              >
                {t('order_location_details_label')}
              </Label>
              <Input
                id="location-details"
                value={orderState.locationDetails}
                maxLength={LOCATION_DETAILS_MAX_LENGTH}
                autoComplete="off"
                aria-describedby="location-details-hint"
                onChange={(e) => {
                  const locationDetails = e.target.value;
                  setOrderState((prev) => ({ ...prev, locationDetails }));
                }}
                placeholder={t('order_location_details_placeholder')}
                className="rounded-xl font-sans"
              />
              <p id="location-details-hint" className="text-xs text-stone">
                {t('order_location_details_hint')}
              </p>
            </div>
          </>
        )}

        {/* Notes input */}
        <div className="space-y-1.5 pt-1">
          <Label
            htmlFor="contact-notes"
            className="text-xs font-bold text-stone uppercase tracking-wider"
          >
            {tText('Additional Notes (Optional)', 'Nota Tambahan (pilihan)')}
          </Label>
          <Textarea
            id="contact-notes"
            value={orderState.notes}
            onChange={(e) => setOrderState((prev) => ({ ...prev, notes: e.target.value }))}
            placeholder={tText(
              'e.g. Vegetarian attendees, buffer tables needed, etc.',
              'Contoh: Ada tetamu yang vegetarian, perlu meja buffet, dll.'
            )}
            className="rounded-xl min-h-[70px] font-sans"
          />
        </div>
      </div>

      {Object.keys(fieldErrors).length > 0 && (
        <FormError
          message={tText(
            'Please fix the highlighted fields before continuing.',
            'Sila lengkapkan medan yang diperlukan sebelum teruskan.'
          )}
        />
      )}

      {/* Buttons Navigation */}
      <ResponsiveButtonGroup stackOnMobile={false} className="customer-sticky-action pt-2">
        <WizardBackButton label={t('back')} onClick={() => { void triggerLightImpact(); setCurrentStep(2); }} />
        <Button
          onClick={validateAndNext}
          data-tour="step3-next"
          className="customer-next-button flex-1 bg-[var(--ui-action)] hover:brightness-105 text-[var(--ui-on-action)] min-h-12 rounded-2xl font-bold text-sm shadow-crisp"
        >
          {tText('Next: Review', 'Seterusnya: Semak')}
          <ArrowRight className="w-4 h-4 ml-1.5" />
        </Button>
      </ResponsiveButtonGroup>
    </motion.div>
  );
}
