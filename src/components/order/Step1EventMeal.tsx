import { MIN_BUFFET_PAX, MIN_RESTRICTED_DAY_PAX, isRestrictedBookingDay, minimumServingQuantity } from '@/lib/bookingPolicy';
import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { 
  Check, 
  Briefcase, 
  Smile, 
  Coffee, 
  Sun, 
  Utensils, 
  UtensilsCrossed, 
  Package, 
  ArrowRight 
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/FormError';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { triggerLightImpact } from '@/lib/haptics';
import { handleRadioGroupKeyDown } from '@/lib/radioGroup';
import { summarizeStepOne } from '@/lib/orderStepOneSummary';
import { FORM_MAX_GUESTS, usesMealGuests, type FormMealGuests, type FormMealId } from '@/lib/formMealPax';

interface OrderState {
  eventType: 'pejabat' | 'lain' | '';
  mealTypes: ('sarapan' | 'tengahari' | 'hitea')[];
  preparationType: 'buffet' | 'meal_box';
  guests: number;
  mealGuests?: FormMealGuests;
  date?: string;
}

interface Step1EventMealProps {
  orderState: OrderState;
  setOrderState: React.Dispatch<React.SetStateAction<any>>;
  handleToggleMeal: (id: 'sarapan' | 'tengahari' | 'hitea') => Promise<void> | void;
  handleToggleMealGuests: (on: boolean) => void;
  handleMealGuestsChange: (meal: FormMealId, value: number) => void;
  adjustGuests: (delta: number) => Promise<void> | void;
  handleStepNext: (step: number) => Promise<void> | void;
  tText: (en: string, bm: string) => string;
}

export function Step1EventMeal({
  orderState,
  setOrderState,
  handleToggleMeal,
  handleToggleMealGuests,
  handleMealGuestsChange,
  adjustGuests,
  handleStepNext,
  tText,
}: Step1EventMealProps) {
  const reduceMotion = useReducedMotion();
  const [fieldErrors, setFieldErrors] = useState<{ eventType?: string; mealTypes?: string; guests?: string }>({});
  const stepRef = useRef<HTMLDivElement>(null);
  const summary = summarizeStepOne(orderState, tText);
  const hasFieldError = Object.values(fieldErrors).some(Boolean);
  const perMeal = usesMealGuests(orderState.mealTypes, orderState.mealGuests);
  const mealLabel = (meal: FormMealId) =>
    meal === 'sarapan' ? tText('Breakfast', 'Sarapan') : meal === 'tengahari' ? tText('Lunch', 'Tengah Hari') : tText('Hi-Tea', 'Hi-Tea');

  const validateAndNext = async () => {
    const next: typeof fieldErrors = {};
    if (!orderState.eventType) {
      next.eventType = tText('Please select an event type.', 'Sila pilih jenis majlis.');
    }
    if (orderState.mealTypes.length === 0) {
      next.mealTypes = tText('Please select at least one meal.', 'Sila pilih sekurang-kurangnya satu hidangan.');
    }
    if (!orderState.guests || orderState.guests < minimumServingQuantity(orderState.preparationType)) {
      next.guests = orderState.preparationType === 'buffet'
        ? tText(`Minimum buffet order is ${MIN_BUFFET_PAX} pax.`, `Minimum tempahan bufet ialah ${MIN_BUFFET_PAX} pax.`)
        : tText('Please enter at least 1 pax.', 'Sila masukkan sekurang-kurangnya 1 pax.');
    }
    setFieldErrors(next);
    if (Object.keys(next).length > 0) {
      requestAnimationFrame(() => {
        const selector = next.eventType ? '[data-tour="step1-event-type"] [tabindex="0"]'
          : next.mealTypes ? '[data-tour="step1-meal-sarapan"]' : '#guests-input';
        const target = stepRef.current?.querySelector<HTMLElement>(selector);
        target?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
        target?.focus({ preventScroll: true });
      });
      return;
    }
    await handleStepNext(1);
  };

  return (
    <motion.div
      ref={stepRef}
      key="step1"
      initial={reduceMotion ? false : { opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="customer-step-one text-left"
    >
      {/* The Living Paper scene and the step progress above already introduce this step,
          so only the question remains here: a compact heading with the shared label batik, not another card. */}
      <div className="customer-step-heading batik-header">
        <h2>{tText('What are you planning?', 'Untuk acara yang mana?')}</h2>
      </div>

      {/* Event Type option cards */}
      <div className="space-y-1.5">
        <Label className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider block">
          {tText('Event Type *', 'Jenis Majlis *')}
        </Label>
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={tText('Event type', 'Jenis Majlis')} aria-required="true" aria-invalid={Boolean(fieldErrors.eventType)} aria-describedby={fieldErrors.eventType ? 'event-type-error' : undefined} onKeyDown={handleRadioGroupKeyDown} data-tour="step1-event-type">
          <Button
            type="button"
            variant="ghost"
            role="radio"
            aria-checked={orderState.eventType === 'pejabat'}
            tabIndex={orderState.eventType === 'lain' ? -1 : 0}
            onClick={() => { setOrderState((prev: any) => ({ ...prev, eventType: 'pejabat' })); setFieldErrors((e) => ({ ...e, eventType: undefined })); }}
            className={cn(
              "customer-choice p-3 h-auto rounded-2xl border text-center transition-colors duration-[180ms] flex flex-col items-center justify-between min-h-[110px] cursor-pointer relative select-none motion-safe:active:scale-[0.99]",
              orderState.eventType === 'pejabat' 
                ? "bg-crisp-carrot/10 border-crisp-carrot text-crisp-carrot shadow-sm ring-1 ring-crisp-carrot/30" 
                : "bg-muted/70 hover:bg-muted border-stone/15 text-stone dark:bg-secondary/50"
            )}
          >
            {orderState.eventType === 'pejabat' && (
              <div className="customer-choice-check absolute top-2 right-2 bg-[var(--ui-action)] text-[var(--ui-on-action)] rounded-full p-0.5 shadow-sm">
                <Check className="w-3 h-3" />
              </div>
            )}
            <div className={cn(
              "customer-choice-icon w-9 h-9 rounded-md flex items-center justify-center transition-all shadow-sm shrink-0",
              orderState.eventType === 'pejabat' ? "bg-[var(--ui-action)] text-[var(--ui-on-action)] scale-105" : "bg-card border border-stone/10 text-stone dark:bg-secondary"
            )}>
              <Briefcase className="w-4.5 h-4.5" />
            </div>
            <div className="w-full">
              <span className="customer-choice-title text-xs sm:text-sm font-bold block text-deep-forest dark:text-foreground leading-tight">{tText('Office Feast', 'Jamuan Pejabat')}</span>
              <span className="customer-choice-description text-xs text-deep-forest/70 dark:text-foreground/75 leading-tight font-normal block mt-0.5 line-clamp-2">{tText('Meetings & corporate', 'Urusan rasmi & mesyuarat')}</span>
            </div>
          </Button>

          <Button
            type="button"
            variant="ghost"
            role="radio"
            aria-checked={orderState.eventType === 'lain'}
            tabIndex={orderState.eventType === 'lain' ? 0 : -1}
            onClick={() => { setOrderState((prev: any) => ({ ...prev, eventType: 'lain' })); setFieldErrors((e) => ({ ...e, eventType: undefined })); }}
            className={cn(
              "customer-choice p-3 h-auto rounded-2xl border text-center transition-colors duration-[180ms] flex flex-col items-center justify-between min-h-[110px] cursor-pointer relative select-none motion-safe:active:scale-[0.99]",
              orderState.eventType === 'lain' 
                ? "bg-crisp-carrot/10 border-crisp-carrot text-crisp-carrot shadow-sm ring-1 ring-crisp-carrot/30" 
                : "bg-muted/70 hover:bg-muted border-stone/15 text-stone dark:bg-secondary/50"
            )}
          >
            {orderState.eventType === 'lain' && (
              <div className="customer-choice-check absolute top-2 right-2 bg-[var(--ui-action)] text-[var(--ui-on-action)] rounded-full p-0.5 shadow-sm">
                <Check className="w-3 h-3" />
              </div>
            )}
            <div className={cn(
              "customer-choice-icon w-9 h-9 rounded-md flex items-center justify-center transition-all shadow-sm shrink-0",
              orderState.eventType === 'lain' ? "bg-[var(--ui-action)] text-[var(--ui-on-action)] scale-105" : "bg-card border border-stone/10 text-stone dark:bg-secondary"
            )}>
              <Smile className="w-4.5 h-4.5" />
            </div>
            <div className="w-full">
              <span className="customer-choice-title text-xs sm:text-sm font-bold block text-deep-forest dark:text-foreground leading-tight">{tText('Private Events', 'Majlis Katering')}</span>
              <span className="customer-choice-description text-xs text-deep-forest/70 dark:text-foreground/75 leading-tight font-normal block mt-0.5 line-clamp-2">{tText('Birthday & gatherings', 'Sambutan & kenduri')}</span>
            </div>
          </Button>
        </div>
        {fieldErrors.eventType && <FormError id="event-type-error" message={fieldErrors.eventType} />}
      </div>

      {/* Meal Type selection */}
      <div className="space-y-1.5 pt-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <Label className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider block shrink-0">
            {tText('Meals *', 'Sajian *')}
          </Label>
          <span className="text-xs text-stone font-normal">
            {tText('Choose one or more', 'Boleh pilih lebih daripada satu')}
          </span>
        </div>
        
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={tText('Meal type', 'Hidangan')} aria-invalid={Boolean(fieldErrors.mealTypes)} aria-describedby={fieldErrors.mealTypes ? 'meal-types-error' : undefined}>
          {[
            { id: 'sarapan', label: () => tText('Breakfast', 'Sarapan'), time: '7 - 10 AM', icon: Coffee },
            { id: 'tengahari', label: () => tText('Lunch', 'Tengah Hari'), time: '12 - 3 PM', icon: Sun },
            { id: 'hitea', label: () => tText('Hi-Tea', 'Hi-Tea'), time: '3 - 6 PM', icon: Utensils }
          ].map(m => {
            const Icon = m.icon;
            const mealId = m.id as 'sarapan' | 'tengahari' | 'hitea';
            const isSelected = orderState.mealTypes.includes(mealId);
            return (
              <button
                key={m.id}
                type="button"
                data-tour={`step1-meal-${m.id}`}
                aria-pressed={isSelected}
                onClick={() => { handleToggleMeal(mealId); setFieldErrors((e) => ({ ...e, mealTypes: undefined })); }}
                className={cn(
                  "customer-choice customer-meal-choice p-2.5 rounded-2xl border text-center transition-colors duration-[180ms] flex flex-col items-center justify-between min-h-[96px] cursor-pointer relative select-none motion-safe:active:scale-[0.99]",
                  isSelected 
                    ? "bg-crisp-carrot/12 border-crisp-carrot text-crisp-carrot shadow-sm ring-1 ring-crisp-carrot/20" 
                    : "bg-muted/70 hover:bg-muted border-stone/15 text-stone dark:bg-secondary/50"
                )}
              >
                {isSelected && (
                  <div className="customer-choice-check absolute top-1.5 right-1.5 bg-[var(--ui-action)] text-[var(--ui-on-action)] rounded-full p-0.5 shadow-sm">
                    <Check className="w-2.5 h-2.5" />
                  </div>
                )}
                <div className={cn(
                  "customer-choice-icon w-8 h-8 rounded-xl flex items-center justify-center transition-colors shrink-0",
                  isSelected ? "bg-[var(--ui-action)] text-[var(--ui-on-action)]" : "bg-card border border-stone/10 text-stone dark:bg-secondary"
                )}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="w-full mt-1">
                  <span className="customer-choice-title text-xs font-bold block leading-tight text-deep-forest dark:text-foreground truncate">{m.label()}</span>
                  <span className="customer-choice-description text-xs text-stone/85 dark:text-muted-foreground/85 leading-none font-medium block mt-1">{m.time}</span>
                </div>
              </button>
            );
          })}
        </div>
        {fieldErrors.mealTypes && <FormError id="meal-types-error" message={fieldErrors.mealTypes} />}
      </div>

      {/* Quantity Counter */}
      <div className="customer-quantity space-y-3">
        <div className="flex justify-between items-center flex-wrap gap-2">
          <div>
            <Label htmlFor="guests-input" className="text-sm font-bold text-deep-forest dark:text-foreground">
              {tText('Quantity', 'Kuantiti')}
            </Label>
            <span className="microcopy-12 text-stone font-normal block leading-none mt-1">
              {/* Rules come from bookingPolicy so the hint matches what the server enforces. */}
              {isRestrictedBookingDay(orderState.date)
                ? tText(`Weekend or public holiday: minimum ${MIN_RESTRICTED_DAY_PAX} pax.`, `Hujung minggu atau cuti umum: minimum ${MIN_RESTRICTED_DAY_PAX} pax.`)
                : orderState.preparationType === 'buffet'
                  ? tText(`Buffet: minimum ${MIN_BUFFET_PAX} pax. Weekends and public holidays: ${MIN_RESTRICTED_DAY_PAX} pax.`, `Bufet: minimum ${MIN_BUFFET_PAX} pax. Hujung minggu dan cuti umum: ${MIN_RESTRICTED_DAY_PAX} pax.`)
                  : tText(`Weekdays: from 1 pax. Weekends and public holidays: ${MIN_RESTRICTED_DAY_PAX} pax.`, `Hari bekerja: dari 1 pax. Hujung minggu dan cuti umum: ${MIN_RESTRICTED_DAY_PAX} pax.`)}
            </span>
          </div>

          <div className="customer-quantity-controls flex items-center" role="group" aria-label={tText('Quantity', 'Kuantiti')}>
            <button
              type="button"
              aria-label={tText('Decrease quantity', 'Kurangkan kuantiti')}
              disabled={perMeal}
              onClick={() => { triggerLightImpact(); adjustGuests(-1); }}
              className="w-11 h-11 rounded-xl bg-card dark:bg-secondary border border-stone/15 dark:border-foreground/10 flex items-center justify-center font-bold text-xl hover:border-crisp-carrot hover:text-crisp-carrot cursor-pointer transition-colors shadow-sm select-none active:scale-[0.96] text-deep-forest dark:text-foreground disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              –
            </button>
            <input
              id="guests-input"
              type="number"
              min={minimumServingQuantity(orderState.preparationType)}
              max="5000"
              inputMode="numeric"
              readOnly={perMeal}
              value={orderState.guests || ''}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                setOrderState((prev: any) => ({
                  ...prev,
                  guests: isNaN(val) ? 0 : val
                }));
                setFieldErrors((err) => ({ ...err, guests: undefined }));
              }}
              aria-invalid={Boolean(fieldErrors.guests)}
              aria-describedby={fieldErrors.guests ? 'guests-error' : undefined}
              onBlur={() => {
                setOrderState((prev: any) => ({
                  ...prev,
                  guests: prev.guests < 1 ? 1 : prev.guests
                }));
              }}
              aria-label={tText('Number of guests', 'Bilangan tetamu')}
              className="text-lg font-bold text-deep-forest dark:text-foreground w-20 text-center bg-card dark:bg-secondary border border-stone/15 dark:border-foreground/10 rounded-xl h-11 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:border-crisp-carrot focus:ring-1 focus:ring-crisp-carrot"
            />
            <button
              type="button"
              data-tour="step1-guests-plus"
              aria-label={tText('Increase quantity', 'Tambah kuantiti')}
              disabled={perMeal}
              onClick={() => { triggerLightImpact(); adjustGuests(1); }}
              className="w-11 h-11 rounded-xl bg-card dark:bg-secondary border border-stone/15 dark:border-foreground/10 flex items-center justify-center font-bold text-xl hover:border-crisp-carrot hover:text-crisp-carrot cursor-pointer transition-colors shadow-sm select-none active:scale-[0.96] text-deep-forest dark:text-foreground disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              +
            </button>
          </div>
        </div>
        {fieldErrors.guests && <FormError id="guests-error" message={fieldErrors.guests} />}

        {orderState.mealTypes.length > 1 && (
          <div className="customer-meal-guests space-y-2">
            <label className="flex items-center gap-3 min-h-[48px] cursor-pointer text-sm font-bold text-deep-forest dark:text-foreground">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[var(--ui-action)]"
                checked={perMeal}
                onChange={(e) => handleToggleMealGuests(e.target.checked)}
              />
              {tText('Different pax for each meal', 'Pax berbeza setiap hidangan')}
            </label>
            {perMeal && (
              <>
                <p className="microcopy-12 text-stone dark:text-muted-foreground">
                  {tText('The order quantity is the largest of these.', 'Kuantiti pesanan ialah pax terbesar antara hidangan ini.')}
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {orderState.mealTypes.map((meal) => (
                    <div key={meal} className="space-y-1">
                      <Label htmlFor={`meal-guests-${meal}`} className="text-xs font-bold text-deep-forest dark:text-foreground">
                        {mealLabel(meal)}
                      </Label>
                      <input
                        id={`meal-guests-${meal}`}
                        type="number"
                        min={1}
                        max={FORM_MAX_GUESTS}
                        inputMode="numeric"
                        value={orderState.mealGuests?.[meal] ?? ''}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!isNaN(val)) handleMealGuestsChange(meal, val);
                          setFieldErrors((err) => ({ ...err, guests: undefined }));
                        }}
                        className="w-full text-base font-bold text-deep-forest dark:text-foreground text-center bg-card dark:bg-secondary border border-stone/15 dark:border-foreground/10 rounded-xl h-12 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:border-crisp-carrot focus:ring-1 focus:ring-crisp-carrot"
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Serving Style / Preparation Type */}
      <div className="customer-serving space-y-1.5">
        <Label className="text-xs font-bold text-deep-forest dark:text-foreground uppercase tracking-wider block">
          {tText('Serving Style *', 'Gaya Hidangan *')}
        </Label>
        <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={tText('Serving style', 'Gaya Hidangan')} onKeyDown={handleRadioGroupKeyDown}>
          <button
            type="button"
            data-tour="step1-prep-buffet"
            role="radio"
            aria-checked={orderState.preparationType === 'buffet'}
            tabIndex={orderState.preparationType === 'buffet' ? 0 : -1}
            onClick={() => setOrderState((prev: any) => ({ ...prev, preparationType: 'buffet' }))}
            className={cn(
              "customer-choice customer-serving-choice p-3 rounded-2xl border transition-colors duration-[180ms] flex items-center gap-2.5 text-left cursor-pointer relative select-none motion-safe:active:scale-[0.99]",
              orderState.preparationType === 'buffet'
                ? "bg-crisp-carrot/12 border-crisp-carrot text-crisp-carrot shadow-sm ring-1 ring-crisp-carrot/20"
                : "bg-muted/70 hover:bg-muted border-stone/15 text-stone dark:bg-secondary/50"
            )}
          >
            {orderState.preparationType === 'buffet' && (
              <div className="customer-choice-check absolute top-2 right-2 bg-[var(--ui-action)] text-[var(--ui-on-action)] rounded-full p-0.5 shadow-sm">
                <Check className="w-2.5 h-2.5" />
              </div>
            )}
            <div className={cn(
              "customer-choice-icon w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all",
              orderState.preparationType === 'buffet' ? "bg-[var(--ui-action)] text-[var(--ui-on-action)]" : "bg-card border border-stone/10 text-stone dark:bg-secondary"
            )}>
              <UtensilsCrossed className="w-4 h-4" />
            </div>
            <div className="min-w-0 pr-2">
              <span className="customer-choice-title text-xs sm:text-sm font-bold block leading-tight text-deep-forest dark:text-foreground whitespace-normal break-words">{tText('Buffet Style', 'Hidangan Bufet')}</span>
              <span className="customer-choice-description text-xs text-stone/85 dark:text-muted-foreground/85 font-normal block whitespace-normal break-words mt-0.5">{tText('Tray / buffet setup', 'Dulang & meja bufet')}</span>
            </div>
          </button>

          <button
            type="button"
            data-tour="step1-prep-mealbox"
            role="radio"
            aria-checked={orderState.preparationType === 'meal_box'}
            tabIndex={orderState.preparationType === 'meal_box' ? 0 : -1}
            onClick={() => setOrderState((prev: any) => ({ ...prev, preparationType: 'meal_box' }))}
            className={cn(
              "customer-choice customer-serving-choice p-3 rounded-2xl border transition-colors duration-[180ms] flex items-center gap-2.5 text-left cursor-pointer relative select-none motion-safe:active:scale-[0.99]",
              orderState.preparationType === 'meal_box'
                ? "bg-crisp-carrot/12 border-crisp-carrot text-crisp-carrot shadow-sm ring-1 ring-crisp-carrot/20"
                : "bg-muted/70 hover:bg-muted border-stone/15 text-stone dark:bg-secondary/50"
            )}
          >
            {orderState.preparationType === 'meal_box' && (
              <div className="customer-choice-check absolute top-2 right-2 bg-[var(--ui-action)] text-[var(--ui-on-action)] rounded-full p-0.5 shadow-sm">
                <Check className="w-2.5 h-2.5" />
              </div>
            )}
            <div className={cn(
              "customer-choice-icon w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all",
              orderState.preparationType === 'meal_box' ? "bg-[var(--ui-action)] text-[var(--ui-on-action)]" : "bg-card border border-stone/10 text-stone dark:bg-secondary"
            )}>
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0 pr-2">
              <span className="customer-choice-title text-xs sm:text-sm font-bold block leading-tight text-deep-forest dark:text-foreground whitespace-normal break-words">{tText('Pre-Pack Box', 'Set Box')}</span>
              <span className="customer-choice-description text-xs text-stone/85 dark:text-muted-foreground/85 font-normal block whitespace-normal break-words mt-0.5">{tText('Packed boxes', 'Bungkus individu')}</span>
            </div>
          </button>
        </div>
      </div>

      {/* Focused Flow: the pinned action bar carries a live recap of the choices above, so the customer
          never has to scroll back to check them. With nothing chosen yet it reads as guidance instead. */}
      <div className="customer-sticky-action customer-step-one-bar">
        <p className="customer-step-summary" role="status" aria-live="polite" data-complete={summary.complete}>
          {summary.parts.length > 0 && (
            <span className="customer-step-summary-parts">{summary.parts.join(' · ')}</span>
          )}
          {/* One message at a time: once a field says what is missing, the bar does not say it again. */}
          {summary.hint && !hasFieldError && <span className="customer-step-summary-hint">{summary.hint}</span>}
        </p>
        <Button
          onClick={validateAndNext}
          data-tour="step1-next"
          className="customer-next-button customer-step-next w-full bg-[var(--ui-action)] hover:brightness-105 text-[var(--ui-on-action)] h-12 rounded-2xl font-bold text-sm tracking-wide shadow-crisp cursor-pointer transition-all motion-safe:active:scale-[0.96]"
        >
          {tText('Next: Choose Menu', 'Seterusnya: Pilih Menu')}
          <ArrowRight className="w-4 h-4 ml-1.5" />
        </Button>
      </div>
    </motion.div>
  );
}
