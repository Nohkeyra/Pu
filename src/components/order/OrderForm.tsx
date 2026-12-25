import { minimumServingQuantity } from '@/lib/bookingPolicy';
import { useState, useEffect, useLayoutEffect, useRef, useCallback, useId } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { Button } from '@/components/ui/button';
import { Check, Phone, User as UserIcon, Ghost, CircleHelp, ChevronDown, RotateCcw, Share2, X } from 'lucide-react';
import { safeCopyToClipboard, getAssetUrl, safeJsonStringify } from '@/lib/utils';
import { CustomerInvoicePreviewModal } from '@/components/order/CustomerInvoicePreviewModal';
import { motion, useReducedMotion } from 'motion/react';
import { getApiUrl, fetchWithCache, invalidateFetchCache } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';
import { onAuthStateChanged, sendEmailVerification, type User } from 'firebase/auth';
import { auth, db } from '@/firebaseConfig';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { profileBillingAddressUpdate } from '@/lib/profileBillingAddress';
import { normalizeFinanceEmail, sameCompany } from '@/lib/invoiceRecipients';
import { financeEmailState } from '@/lib/financeEmailApproval';
import { saveFinanceEmail } from '@/services/financeEmailService';
import AuthModal from '../auth/AuthModal';
import { OrderFormTip } from '@/components/order/OrderFormTip';
import { Step1EventMeal } from './Step1EventMeal';
import { Step2DishSelection } from './Step2DishSelection';
import { Step3ContactDetails } from './Step3ContactDetails';
import { RESTORAN_CONTACT } from '@/constants/contact';
import { Step4ReviewSubmit } from './Step4ReviewSubmit';
import { Step5OrderSuccess } from './Step5OrderSuccess';
import { OrderPreviewProgress } from './OrderPreviewProgress';
import { DemoOverlay } from '@/ghost/DemoOverlay';
import { DEFAULT_MENU_ITEMS, type MenuItem } from '@/constants/menu';
import { SAVED_COMPANIES } from '@/constants/companies';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { buildShareableUrl } from '@/lib/share';
import { useShareOrderLink } from '@/hooks/ui/useShareOrderLink';
import { triggerNotification, NotificationType, triggerLightImpact } from '@/lib/haptics';
import { addPendingOrder, removePendingOrder } from '@/lib/pendingOrdersQueue';
import { RetryableOrderSubmissionError, submitOrderRequest } from '@/lib/orderSubmissionRequest';
import { logOrderStep, logOrderSubmitted } from '@/services/analyticsService';
import { recordException } from '@/services/crashlyticsService';
import { startPcs, withPcs } from '@/lib/dishPcs';
import { emptyMenuTitle, isEmptyMenuTitle } from '@/services/orderCalculation';
import { useMobileKeyboard } from '@/hooks/native/useMobileKeyboard';
import { useMascotStepTransition } from '@/hooks/ui/useMascotStepTransition';
import type { SavedLocation, Order, UserProfile } from '@/types';
import {
  validateOrderContactDetails,
  getValidOrderStep,
  ORDER_CONTACT_FOCUS_IDS,
  type OrderContactField,
  type OrderContactErrors,
} from '@/lib/orderContactValidation';
import { evaluateVerifiedOrderAccess } from '@/lib/verifiedOrdering';
import { clearOrderContactDraft, readOrderContactDraft, saveOrderContactDraft } from '@/lib/orderContactDraft';
import { useCustomerGoogleSignIn } from '@/hooks/auth/useCustomerGoogleSignIn';
import { toMalaysiaDateTime } from '@/lib/dateUtils';
import { restoreReorderState, restoreReorderMenu, reconcileReorderMenu } from '@/lib/reorderRestoration';
import { resolvePetronasCompany, resolveVerifiedPetronasCode } from '@/lib/petronasAutofill';
import {
  largestMealGuests,
  parseDraftMealGuests,
  submittedGuests,
  syncMealGuests,
  type FormMealGuests,
  type FormMealId,
} from '@/lib/formMealPax';

/**
 * Apply pax per meal to the form state: keep one pax for each selected meal and
 * set the order quantity to the largest. Fewer than two meals ends the mode.
 */
function withMealGuests(state: OrderState, mealGuests: FormMealGuests | undefined): OrderState {
  if (!mealGuests || state.mealTypes.length < 2) {
    const { mealGuests: _dropped, ...rest } = state;
    void _dropped;
    return rest;
  }
  const synced = syncMealGuests(state.mealTypes, mealGuests, state.guests || 1);
  return { ...state, mealGuests: synced, guests: largestMealGuests(state.mealTypes, synced, state.guests || 1) };
}

// TYPES
/** The main address of the profile stands first; the others keep their order. */
const mainLocationFirst = (locations: SavedLocation[]) =>
  [...locations].sort((a, b) => Number(b.isDefault === true) - Number(a.isDefault === true));

/** The menu category that belongs to each meal of the form. */
const MEAL_DISH_CATEGORY = { sarapan: 'breakfast', tengahari: 'lunch', hitea: 'hi tea' } as const;

export interface OrderState {
  eventType: 'pejabat' | 'lain' | '';
  mealTypes: ('sarapan' | 'tengahari' | 'hitea')[];
  preparationType: 'buffet' | 'meal_box';
  /** The order quantity; with mealGuests it is the largest meal pax. */
  guests: number;
  /** Pax per meal when the customer chose different pax for each meal. */
  mealGuests?: FormMealGuests;
  /** pcsPerPax: pieces per person, only for a dish counted by the piece. */
  dishes: (MenuItem & { category?: string; pcsPerPax?: number })[];
  name: string;
  contact: string;
  email: string;
  /** Typed here once; afterwards it lives in the profile. Company orders only. */
  financeEmail: string;
  date: string;
  time: string;
  location: string;
  /** Block / floor / room for the rider only; never on invoices. */
  locationDetails: string;
  locationCoordinates?: { lat: number; lng: number };
  billingAddress: string;
  /** The customer typed the address, so picking a company must not replace it. */
  billingAddressEdited?: boolean;
  delivery: 'delivery' | 'pickup';
  notes: string;
  companyName: string;
  customCompany: string;
  companyCode?: string;
  department: string;
  initials: string;
  attn: string;
  customMenu: string;
}

interface OrderFormProps {
  initialData?: Record<string, unknown> | null;
  bookingDate?: string;
}

function generateUUID(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback to standard RFC4122 compliant manual generation
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Restore only recognized order fields from an older or current draft.
 * localStorage is untrusted and can contain partially-written or outdated JSON.
 */
function parseStoredOrderDraft(value: string): Partial<OrderState> | null {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const draft: Partial<OrderState> = {};

  if (record.eventType === '' || record.eventType === 'pejabat' || record.eventType === 'lain') {
    draft.eventType = record.eventType;
  }
  if (Array.isArray(record.mealTypes)) {
    draft.mealTypes = record.mealTypes.filter(
      (item): item is OrderState['mealTypes'][number] =>
        item === 'sarapan' || item === 'tengahari' || item === 'hitea'
    );
  }
  if (record.preparationType === 'buffet' || record.preparationType === 'meal_box') {
    draft.preparationType = record.preparationType;
  }
  if (typeof record.guests === 'number' && Number.isFinite(record.guests)) {
    draft.guests = Math.min(5000, Math.max(1, Math.floor(record.guests)));
  }
  const draftMealGuests = parseDraftMealGuests(record.mealGuests);
  if (draftMealGuests) draft.mealGuests = draftMealGuests;
  const validItems = (items: unknown): OrderState['dishes'] =>
    Array.isArray(items)
      ? items.filter(
          (item): item is OrderState['dishes'][number] =>
            !!item && typeof item === 'object' && typeof item.id === 'string' && item.id.length > 0
        )
      : [];
  if (Array.isArray(record.dishes)) draft.dishes = validItems(record.dishes);
  // Drafts saved before vegetables joined the food list keep their picks.
  if (Array.isArray(record.veggies)) draft.dishes = [...(draft.dishes ?? []), ...validItems(record.veggies)];
  const stringFields = [
    'name',
    'contact',
    'email',
    'financeEmail',
    'date',
    'time',
    'location',
    'locationDetails',
    'billingAddress',
    'notes',
    'companyName',
    'customCompany',
    'companyCode',
    'department',
    'initials',
    'attn',
    'customMenu',
  ] as const;
  for (const field of stringFields) {
    if (typeof record[field] === 'string') draft[field] = record[field];
  }
  const effectiveDraftCompany =
    draft.companyName === 'other' ? draft.customCompany || '' : draft.companyName || '';
  if (draft.companyName || draft.customCompany) {
    draft.companyCode = resolveVerifiedPetronasCode(effectiveDraftCompany).companyCode;
  }
  if (record.delivery === 'pickup' || record.delivery === 'delivery') {
    draft.delivery = record.delivery;
  }
  return draft;
}

/**
 * Omit cleartext sensitive personal fields (contact, email, financeEmail, billingAddress, name, attn)
 * before persisting draft state to localStorage, preventing CodeQL Alert #56 plain-text storage warnings.
 */
function getStorageSafeDraftState(state: OrderState): Partial<OrderState> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- sensitive fields omitted intentionally for storage security
  const { name, contact, email, financeEmail, billingAddress, attn, ...safeDraft } = state;
  return safeDraft;
}

export default function OrderForm({ initialData, bookingDate }: OrderFormProps) {
  const isNativePresentation =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('wawasan-native');
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const { shareOrder, isSharing } = useShareOrderLink();
  const { isKeyboardVisible } = useMobileKeyboard();
  const reduceMotion = useReducedMotion();

  // The keyboard can resize the visual viewport after the initial focus check.
  useEffect(() => {
    const viewport = window.visualViewport;
    let visibilityTimer: ReturnType<typeof setTimeout>;
    const keepFieldVisible = () => {
      const target = document.activeElement;
      if (!target?.matches('input, textarea, select, [contenteditable="true"]')) return;
      const form = target.closest('.customer-order-form');
      if (!form) return;

      const viewportTop = viewport?.offsetTop ?? 0;
      const lowerLimit = viewportTop + (viewport?.height ?? window.innerHeight) - 24;
      const headerBottom = document.querySelector('.customer-page-header')?.getBoundingClientRect().bottom ?? 0;
      const progressHeight = form.querySelector('.customer-order-progress')?.getBoundingClientRect().height ?? 0;
      const upperLimit = Math.max(viewportTop, headerBottom) + progressHeight + 20;
      const rect = target.getBoundingClientRect();
      // For a field taller than the available space, keep its start reachable.
      const scroll = rect.top < upperLimit || rect.height > lowerLimit - upperLimit
        ? rect.top - upperLimit
        : Math.max(0, rect.bottom - lowerLimit);
      if (Math.abs(scroll) > 1) {
        window.scrollBy({ top: scroll, behavior: reduceMotion ? 'instant' : 'smooth' });
      }
    };
    const scheduleCheck = (delay: number) => {
      clearTimeout(visibilityTimer);
      visibilityTimer = setTimeout(keepFieldVisible, delay);
    };
    const onFocus = () => scheduleCheck(320);
    const onResize = () => scheduleCheck(80);

    document.addEventListener('focusin', onFocus);
    viewport?.addEventListener('resize', onResize);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('focusin', onFocus);
      viewport?.removeEventListener('resize', onResize);
      window.removeEventListener('resize', onResize);
      clearTimeout(visibilityTimer);
    };
  }, [reduceMotion]);

  // Multi-step State with localStorage draft support
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [orderState, setOrderState] = useState<OrderState>((): OrderState => {
    const defaultState: OrderState = {
      eventType: '',
      mealTypes: [],
      preparationType: 'meal_box',
      guests: 50,
      dishes: [],
      name: '',
      contact: '',
      email: '',
      financeEmail: '',
      date: '',
      time: '12:00',
      location: '',
      locationDetails: '',
      billingAddress: '',
      billingAddressEdited: false,
      delivery: 'delivery',
      notes: '',
      companyName: '',
      customCompany: '',
      companyCode: '',
      department: '',
      initials: '',
      attn: '',
      customMenu: '',
    };

    if (initialData) {
      return { ...defaultState, ...restoreReorderState(initialData, DEFAULT_MENU_ITEMS) };
    }
    // A calendar booking is a new order, not an existing draft or reorder.
    if (bookingDate) return { ...defaultState, date: bookingDate };

    // Contact details typed earlier in this tab, e.g. before a reload during sign-in.
    const contactDraft = readOrderContactDraft();
    // Current draft takes priority; legacy storage is used only as a fallback.
    // Read during initialization so a mount-time effect cannot overwrite newer data.
    for (const key of ['wawasan_order_draft_state', 'wawasan_order_draft']) {
      try {
        const saved = localStorage.getItem(key);
        if (!saved) continue;
        const restored = parseStoredOrderDraft(saved);
        if (restored) return { ...defaultState, ...restored, ...contactDraft };
      } catch (err) {
        console.warn(`Failed to restore order draft from ${key}:`, err);
      }
    }
    return { ...defaultState, ...contactDraft };
  });

  const [currentStep, setCurrentStep] = useState<number>(() => {
    if (initialData || bookingDate) return 1;
    try {
      const saved = localStorage.getItem('wawasan_order_draft_step');
      if (saved) return getValidOrderStep(Number.parseInt(saved, 10), orderState);
    } catch (err) {
      console.warn('Failed to load draft step:', err);
    }
    return 1;
  });

  // Ghost Demo Shadow State
  const [contactFieldErrors, setContactFieldErrors] = useState<OrderContactErrors>({});
  const pendingContactFocus = useRef<OrderContactField | null>(null);
  // Last profile read, used to decide whether this order's billing address is saved back.
  const profileSnapshot = useRef<{ to?: unknown; billingAddress?: unknown } | null>(null);
  // The finance email saved in the profile, with the answer of that office.
  const [financeProfile, setFinanceProfile] = useState<UserProfile | null>(null);
  useEffect(() => {
    if (currentStep !== 3 || !pendingContactFocus.current) return;
    const targetId = ORDER_CONTACT_FOCUS_IDS[pendingContactFocus.current];
    pendingContactFocus.current = null;
    const frame = requestAnimationFrame(() => {
      const target = targetId ? document.getElementById(targetId) : null;
      target?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [currentStep, contactFieldErrors]);
  const clearContactFieldError = useCallback((field: OrderContactField) => {
    setContactFieldErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }, []);

  const [demoActive, setDemoActive] = useState(false);
  const [demoState, setDemoState] = useState<Partial<OrderState>>({});
  const [demoStep, setDemoStep] = useState(1);
  const stepContentRef = useRef<HTMLDivElement>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const {
    videoRef: mascotVideoRef,
    navigate: navigateStep,
    busy: stepTransitionBusy,
    pulling: stepPulling,
    visible: mascotVisible,
    finishWithoutAnimation,
    pullDuration,
  } = useMascotStepTransition(currentStep, setCurrentStep, demoActive);

  useEffect(() => {
    if (stepTransitionBusy)
      setPullDistance(stepContentRef.current?.getBoundingClientRect().width ?? 0);
  }, [stepTransitionBusy]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  // C-03 (2026-08-06): stable per-attempt key so a retried/duplicate submit
  // (network timeout + retry, offline-queue replay) can't create a second
  // order — the server dedupes on this. Regenerated in handleResetForm()
  // below whenever the user actually starts a fresh order.
  const idempotencyKeyRef = useRef<string>(generateUUID());
  const [referenceNumber, setReferenceNumber] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<Order | null>(null);
  const [showPdfPreviewModal, setShowPdfPreviewModal] = useState<boolean>(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpPanelId = useId();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const verificationBusyRef = useRef(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const signInWithGoogleHere = useCustomerGoogleSignIn();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  // Firebase restores a session a moment after load; until then nobody is called a guest.
  const [authChecked, setAuthChecked] = useState(false);
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [emailStatus, setEmailStatus] = useState<'idle' | 'sending' | 'success' | 'failed'>('idle');
  // The quotation goes to the signed-in account's email, which can differ from the one typed.
  const [emailSentTo, setEmailSentTo] = useState('');
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);
  const [dynamicMenu, setDynamicMenu] = useState<(MenuItem & { name?: string })[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuFallback, setMenuFallback] = useState(false);
  const [menuLoadAttempt, setMenuLoadAttempt] = useState(0);
  const reorderCatalogResolved = useRef(false);

  // Derived Values
  const effectiveState = demoActive ? { ...orderState, ...demoState } : orderState;
  // The finance email belongs to the customer's own company. Saved: shown with its answer.
  // Not saved yet: typed here once. Another company than the profile's: not asked at all.
  const financeCompany = effectiveState.companyName === 'other' ? effectiveState.customCompany : effectiveState.companyName;
  const isFinanceCompany = !financeProfile?.to || !financeCompany || sameCompany(financeProfile.to, financeCompany);
  const financeState = financeEmailState(financeProfile);
  const financeField = effectiveState.eventType !== 'pejabat' || !isFinanceCompany
    ? null
    : { saved: financeState === 'none' ? '' : normalizeFinanceEmail(financeProfile?.financeEmail), state: financeState };
  const financeInput = financeField && !financeField.saved ? normalizeFinanceEmail(orderState.financeEmail) : '';
  const effectiveStep = demoActive ? demoStep : currentStep;

  // useCallback Hooks
  const applyDemoUpdate = useCallback((key: string, value: any) => {
    setDemoState((prev) => ({ ...prev, [key]: value }));
  }, []);

  const applyDemoStep = useCallback((step: number) => {
    setDemoStep(step);
  }, []);

  const handleEndDemo = useCallback(() => {
    setDemoActive(false);
    setDemoState({});
    setDemoStep(1);
  }, []);

  const handleStartDemo = useCallback(() => {
    setDemoState({});
    setDemoStep(1);
    setDemoActive(true);
  }, []);

  // Demo is opt-in; do not interrupt a customer's first order or draft.

  // Reset scroll before the incoming step is painted. Respect reduced motion
  // and avoid a delayed smooth scroll on first mount or during restored entry.
  useLayoutEffect(() => {
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [effectiveStep]);

  // Helper to clear saved draft
  const clearOrderDraft = () => {
    try {
      localStorage.removeItem('wawasan_order_draft_step');
      localStorage.removeItem('wawasan_order_draft_state');
      localStorage.removeItem('wawasan_order_draft');
    } catch (err) {
      console.warn('Failed to clear draft:', err);
    }
    clearOrderContactDraft();
  };

  // NativeBackButtonHandler owns the only Capacitor Back listener.
  // This cancelable DOM event gives the wizard priority over browser history.
  useEffect(() => {
    const handleOrderStepBack = (event: Event) => {
      if (demoActive) {
        event.preventDefault();
        handleEndDemo();
        return;
      }
      if (currentStep > 1 && currentStep < 5) {
        event.preventDefault();
        if (!stepTransitionBusy) {
          triggerLightImpact();
          navigateStep((step) => step - 1);
        }
      }
    };
    document.addEventListener('wawasan:order-step-back', handleOrderStepBack);
    return () => document.removeEventListener('wawasan:order-step-back', handleOrderStepBack);
  }, [currentStep, demoActive, handleEndDemo, navigateStep, stepTransitionBusy]);

  useEffect(() => {
    let isMounted = true;
    const fetchMenu = async () => {
      setMenuLoading(true);
      try {
        const data = await fetchWithCache<{ menuItems?: MenuItem[]; isDefault?: boolean }>(getApiUrl('/api/menu'), undefined, 120000);
        if (!isMounted) return;
        if (!Array.isArray(data?.menuItems)) throw new Error('Menu response is unavailable');
        setDynamicMenu(data.menuItems);
        setMenuFallback(data.isDefault === true);
        // Reconcile the initial menu once, without resetting the rest of the form
        // or overwriting a selection/custom menu edited while the request was pending.
        if (initialData && !reorderCatalogResolved.current) {
          reorderCatalogResolved.current = true;
          const seed = restoreReorderMenu(initialData, DEFAULT_MENU_ITEMS);
          const restored = restoreReorderMenu(initialData, data.menuItems, DEFAULT_MENU_ITEMS);
          setOrderState(previous => reconcileReorderMenu(previous, seed, restored));
        }
      } catch (err) {
        if (!isMounted) return;
        console.warn('Could not load current menu; using the built-in menu:', err instanceof Error ? err.message : err);
        setDynamicMenu(DEFAULT_MENU_ITEMS);
        setMenuFallback(true);
      } finally {
        if (isMounted) {
          setMenuLoading(false);
        }
      }
    };
    fetchMenu();
    return () => {
      isMounted = false;
    };
  }, [menuLoadAttempt, initialData]);

  // Choices kept from before (a draft, an older order) follow the menu: a dish counted by the
  // piece gets its number, and one that no longer is loses it.
  useEffect(() => {
    setOrderState((prev) => {
      const dishes = prev.dishes.map((dish) => {
        const item = dynamicMenu.find((entry) => entry.id === dish.id);
        const next = item ? startPcs(dish, item) : dish;
        return next.pcsPerPax === dish.pcsPerPax ? dish : next;
      });
      return dishes.some((dish, index) => dish !== prev.dishes[index]) ? { ...prev, dishes } : prev;
    });
  }, [dynamicMenu]);

  const retryMenu = () => {
    invalidateFetchCache(getApiUrl('/api/menu'));
    setMenuLoadAttempt(attempt => attempt + 1);
  };

  // Save draft on every state or step change (omitting sensitive personal fields for storage safety)
  useEffect(() => {
    if (demoActive) return;
    if (currentStep < 5 && !initialData) {
      try {
        localStorage.setItem('wawasan_order_draft_step', String(currentStep));
        localStorage.setItem(
          'wawasan_order_draft_state',
          JSON.stringify(getStorageSafeDraftState(orderState))
        );
        saveOrderContactDraft(orderState);
        setDraftSavedAt(Date.now());
      } catch (err) {
        console.warn('Failed to save draft state:', err);
      }
    }
  }, [currentStep, orderState, initialData, demoActive]);

  const tText = useCallback((en: string, bm: string) => (language === 'bm' ? bm : en), [language]);

  // Human-readable label for the selected meal types. orderState.mealTypes is
  // a multi-select array (customer can pick breakfast + lunch + hi-tea
  // together), so this joins all selected labels rather than checking a
  // single value.
  const getMealTypesLabel = () => {
    const mealTypes = effectiveState.mealTypes || [];
    if (mealTypes.length === 0) return tText('Not selected', 'Belum dipilih');
    const labels: Record<'sarapan' | 'tengahari' | 'hitea', string> = {
      sarapan: tText('Breakfast', 'Sarapan'),
      tengahari: tText('Lunch', 'Makan Tengah Hari'),
      hitea: tText('Hi-Tea', 'Hi-Tea'),
    };
    return mealTypes.map((m) => labels[m]).join(', ');
  };

  // Sync Logged-In User Profile details
  const syncProfileDataToState = (profile: any) => {
    profileSnapshot.current = { to: profile.to, billingAddress: profile.billingAddress };
    setFinanceProfile(profile);
    const userTo = profile.to || '';
    const isKnownCompany =
      Boolean(userTo) && (SAVED_COMPANIES.includes(userTo) || Boolean(resolvePetronasCompany(userTo)));

    setOrderState((prev) => {
      const nextCompanyName = prev.companyName || (isKnownCompany ? userTo : userTo ? 'other' : '');
      const nextCustomCompany = prev.customCompany || (!isKnownCompany && userTo ? userTo : '');
      const resolvedCompanyText =
        nextCompanyName === 'other' ? nextCustomCompany : nextCompanyName;
      return {
        ...prev,
        companyName: nextCompanyName,
        customCompany: nextCustomCompany,
        companyCode: resolveVerifiedPetronasCode(resolvedCompanyText).companyCode,
        department: prev.department || profile.department || profile.division || '',
        initials: prev.initials || profile.initials || profile.initialIdentifier || '',
        attn: prev.attn || profile.attn || '',
        name: prev.name || profile.name || '',
        contact: prev.contact || profile.contact || '',
        email: prev.email || profile.email || '',
        billingAddress:
          prev.billingAddress || (typeof profile.billingAddress === 'string' ? profile.billingAddress : ''),
      };
    });
  };

  const handleSyncFromActiveProfile = async () => {
    if (!currentUser) return;
    try {
      setIsProfileLoading(true);
      const userRef = doc(db, 'users', currentUser.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const profile = userSnap.data();
        syncProfileDataToState(profile);
        toast({
          title: tText('Profile Details Synced', 'Profil Disegerakkan'),
          description: tText(
            'Corporate billing details auto-filled from active session.',
            'Butiran bil korporat diisi daripada sesi profil aktif.'
          ),
          variant: 'success',
        });
      }
    } catch (err) {
      console.error('Error syncing profile details:', err);
    } finally {
      setIsProfileLoading(false);
    }
  };

  useEffect(() => {
    setIsProfileLoading(true);
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthChecked(true);
      if (user && !initialData) {
        try {
          const userRef = doc(db, 'users', user.uid);
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) {
            const profile = userSnap.data();
            syncProfileDataToState(profile);
            if (Array.isArray(profile.savedLocations)) {
              setSavedLocations(mainLocationFirst(profile.savedLocations));
            } else {
              setSavedLocations([]);
            }
          } else {
            setOrderState((prev) => ({
              ...prev,
              // What the customer typed wins; the account only fills what is still empty.
              name: prev.name || user.displayName || '',
              email: prev.email || user.email || '',
              contact: prev.contact || user.phoneNumber || '',
            }));
            setSavedLocations([]);
          }
        } catch (err) {
          console.error('Error fetching user profile for wizard form:', err);
          setSavedLocations([]);
        } finally {
          setIsProfileLoading(false);
        }
      } else {
        setIsProfileLoading(false);
      }
    });
    return () => unsubscribe();
  }, [initialData]);

  const handleDetectLocation = async (signal: AbortSignal) => {
    try {
      setIsDetectingLocation(true);
      if (Capacitor.isNativePlatform()) {
        const permResult = await Geolocation.checkPermissions();
        if (signal.aborted) return;
        if (permResult.location !== 'granted') {
          const requestResult = await Geolocation.requestPermissions();
          if (signal.aborted) return;
          if (requestResult.location !== 'granted') {
            throw new Error('Location permission denied / Kebenaran lokasi dinafikan.');
          }
        }
      }

      const coordinates = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 10000,
      });

      if (signal.aborted) return;
      const { latitude, longitude } = coordinates.coords;
      return { lat: latitude, lng: longitude };
    } catch (err) {
      if (signal.aborted) return;
      console.error('Error detecting location:', err);
      const errMsg = err instanceof Error ? err.message : String(err);
      toast({
        title: tText('Location Error', 'Ralat Lokasi'),
        description: errMsg.includes('denied')
          ? tText(
              'Please enable location permissions in your settings.',
              'Sila benarkan akses lokasi dalam tetapan anda.'
            )
          : tText(
              'Could not retrieve location. Please type manually.',
              'Tidak dapat memperoleh lokasi. Sila taip secara manual.'
            ),
        variant: 'error',
      });
    } finally {
      setIsDetectingLocation(false);
    }
  };

  // HANDLERS FOR FIELD UPDATES
  const handleToggleDish = async (dish: any) => {
    if (demoActive) return;
    void triggerLightImpact();
    setOrderState((prev) => {
      const exists = prev.dishes.some((d) => d.id === dish.id);
      if (exists) {
        return { ...prev, dishes: prev.dishes.filter((d) => d.id !== dish.id) };
      } else {
        return { ...prev, dishes: [...prev.dishes, startPcs(dish, dish)] };
      }
    });
  };

  const handleDishPcs = (id: string, pcsPerPax: number) => {
    if (demoActive) return;
    void triggerLightImpact();
    setOrderState((prev) => ({
      ...prev, dishes: prev.dishes.map((dish) => (dish.id === id ? { ...dish, pcsPerPax } : dish)),
    }));
  };

  const adjustGuests = async (delta: number) => {
    if (demoActive) return;
    void triggerLightImpact();
    setOrderState((prev) => {
      let g = prev.guests + delta;
      if (g < 1) g = 1; // Min 1 pax as requested
      if (g > 5000) g = 5000; // Allow high max cap
      return { ...prev, guests: g };
    });
  };

  const handleToggleMeal = async (id: 'sarapan' | 'tengahari' | 'hitea') => {
    if (demoActive) return;
    void triggerLightImpact();
    setOrderState((prev) => {
      const exists = prev.mealTypes.includes(id);
      const mealTypes = exists ? prev.mealTypes.filter((m) => m !== id) : [...prev.mealTypes, id];
      // Dishes of a meal that is no longer ordered leave with it.
      const dishes = exists ? prev.dishes.filter((dish) => dish.category !== MEAL_DISH_CATEGORY[id]) : prev.dishes;
      return withMealGuests({ ...prev, mealTypes, dishes }, prev.mealGuests);
    });
  };

  /** Turn pax per meal on (each meal starts at the current pax) or off. */
  const handleToggleMealGuests = (on: boolean) => {
    if (demoActive) return;
    void triggerLightImpact();
    setOrderState((prev) => withMealGuests(prev, on ? {} : undefined));
  };

  const handleMealGuestsChange = (meal: FormMealId, value: number) => {
    if (demoActive) return;
    setOrderState((prev) => withMealGuests(prev, { ...(prev.mealGuests || {}), [meal]: value }));
  };

  const handleDiscardDraft = async () => {
    if (demoActive) return;
    void triggerLightImpact();
    clearOrderDraft();
    setContactFieldErrors({});
    setDraftSavedAt(null);
    setCurrentStep(1);
    setOrderState({
      eventType: '',
      mealTypes: [],
      preparationType: 'meal_box',
      guests: 50,
      dishes: [],
      name: currentUser?.displayName || '',
      contact: currentUser?.phoneNumber || '',
      email: currentUser?.email || '',
      financeEmail: '',
      date: '',
      time: '12:00',
      location: '',
      locationDetails: '',
      billingAddress: '',
      billingAddressEdited: false,
      delivery: 'delivery',
      notes: '',
      companyName: '',
      customCompany: '',
      companyCode: '',
      department: '',
      initials: '',
      attn: '',
      customMenu: '',
    });
  };

  const validateContactStep = () => {
    const errors = validateOrderContactDetails(
      { ...effectiveState, financeEmail: financeField && !financeField.saved ? effectiveState.financeEmail : '' }, tText);
    const firstInvalidField = (Object.keys(errors) as OrderContactField[])[0];
    pendingContactFocus.current = firstInvalidField ?? null;
    setContactFieldErrors(errors);
    if (!firstInvalidField) return true;
    void triggerNotification(NotificationType.Warning);
    toast({ title: tText('Check booking details', 'Semak butiran tempahan'), description: errors[firstInvalidField], variant: 'warning' });
    return false;
  };

  const handleStepNext = async (step: number) => {
    void triggerLightImpact();
    const triggerWarning = () => triggerNotification(NotificationType.Warning);

    if (step === 1) {
      if (!effectiveState.eventType) {
        triggerWarning();
        toast({
          title: tText('Event Type Required', 'Pilih Jenis Majlis'),
          description: tText(
            'Please select whether this is a corporate or other event.',
            'Sila pilih sama ada ini jamuan pejabat atau majlis lain.'
          ),
          variant: 'warning',
        });
        return;
      }
      if (effectiveState.mealTypes.length === 0) {
        triggerWarning();
        toast({
          title: tText('Meal Type Required', 'Pilih Jenis Hidangan'),
          description: tText(
            'Please select the serving time/meal block.',
            'Sila pilih hidangan yang diperlukan.'
          ),
          variant: 'warning',
        });
        return;
      }
      if (!effectiveState.guests || effectiveState.guests < minimumServingQuantity(effectiveState.preparationType)) {
        triggerWarning();
        toast({
          title: tText('Minimum Quantity Required', 'Kuantiti Minimum Diperlukan'),
          description: effectiveState.preparationType === 'buffet' ? tText('Minimum buffet order is 20 pax.', 'Minimum tempahan bufet ialah 20 pax.') : tText('Minimum catering order is 1 pax.', 'Minimum tempahan katering ialah 1 pax.'),
          variant: 'warning',
        });
        return;
      }
      if (!demoActive) navigateStep(2);
      logOrderStep(2, 'dish_selection');
    }

    if (step === 2) {
      if (
        !demoActive &&
        !effectiveState.dishes.length &&
        (!effectiveState.customMenu?.trim() || isEmptyMenuTitle(effectiveState.customMenu))
      ) {
        setOrderState((prev) => ({ ...prev, customMenu: emptyMenuTitle(prev.preparationType) }));
      }
      if (!demoActive) navigateStep(3);
      logOrderStep(3, 'contact_details');
    }

    if (step === 3) {
      if (!validateContactStep()) return;
      if (!demoActive) navigateStep(4);
      logOrderStep(4, 'review_submit');
    }
  };

  // Last step, guest: Google straight from the button, without opening the sign-in sheet.
  const handleGoogleSignInToSend = async () => {
    if (googleBusy) return;
    setGoogleBusy(true);
    try {
      if (await signInWithGoogleHere({ successMessage: t('order_signed_in_next') })) setCurrentUser(auth.currentUser);
    } finally {
      setGoogleBusy(false);
    }
  };

  const openEmailSignIn = () => {
    setAuthMode('signin');
    setAuthModalOpen(true);
  };

  const resendVerificationEmail = async () => {
    const user = auth.currentUser;
    if (!user) {
      setAuthMode('signin');
      setAuthModalOpen(true);
      return;
    }
    if (verificationBusyRef.current) return;
    verificationBusyRef.current = true;
    try {
      await sendEmailVerification(user);
      toast({
        title: tText('Check your inbox', 'Semak peti masuk'),
        description: tText(
          'A verification link has been sent. Open it, then come back and submit.',
          'Pautan pengesahan dihantar. Buka pautan tersebut, kemudian kembali untuk menghantar.'
        ),
        variant: 'info',
      });
    } catch (error) {
      toast({
        title: tText('Could not send verification', 'Gagal menghantar pengesahan'),
        description: error instanceof Error ? error.message : String(error),
        variant: 'error',
      });
    } finally {
      verificationBusyRef.current = false;
    }
  };

  const sendPreliminaryInvoice = async (order: Order, authorization: string, submissionKey: string) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    let sent = false;
    let sentTo = '';
    try {
      const response = await fetch(getApiUrl(`/api/orders/${order.id}/send-preliminary-invoice`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authorization,
        },
        body: safeJsonStringify({ email: order.email, name: order.name, lang: language }),
        signal: controller.signal,
      });
      sent = response.ok;
      if (sent) {
        const body = await response.json().catch(() => null);
        sentTo = typeof body?.sentTo === 'string' ? body.sentTo : '';
      }
      if (!sent) console.warn('Preliminary invoice email failed:', response.status);
    } catch (error) {
      console.warn('Preliminary invoice email request failed:', error);
    } finally {
      clearTimeout(timeoutId);
    }

    // A new order may have started while this request was in progress.
    if (idempotencyKeyRef.current === submissionKey) {
      setEmailSentTo(sentTo);
      setEmailStatus(sent ? 'success' : 'failed');
    }
  };

  // FINAL ORDER SUBMISSION PIPELINE
  const handleOrderSubmission = async () => {
    if (demoActive || isSubmitting) return;
    if (getValidOrderStep(4, orderState) === 1) {
      navigateStep(1);
      toast({ title: tText('Check event details', 'Semak maklumat majlis'), description: tText('Choose an event, a meal and a valid quantity before sending.', 'Pilih jenis majlis, sajian dan kuantiti yang sah sebelum menghantar.'), variant: 'warning' });
      return;
    }
    if (!validateContactStep()) {
      navigateStep(3);
      return;
    }
    const signedInUser = auth.currentUser;
    if (!signedInUser) {
      setAuthMode('signin');
      setAuthModalOpen(true);
      toast({
        title: tText('Sign in to send', 'Log masuk untuk menghantar'),
        description: tText(
          'Your order details stay here. Sign in or register before sending your catering request.',
          'Butiran tempahan anda kekal di sini. Log masuk atau daftar sebelum menghantar permohonan katering.'
        ),
        variant: 'info',
      });
      return;
    }
    setIsSubmitting(true);
    try {
      // Firebase refresh is needed when the email verification link was just opened.
      await signedInUser.reload();
      const access = evaluateVerifiedOrderAccess({
        uid: signedInUser.uid,
        emailVerified: signedInUser.emailVerified,
      });
      if (!access.allowed) {
        // Signed in, address not verified: the sheet sends a code straight away.
        openEmailSignIn();
        return;
      }
    } catch (error) {
      toast({
        title: tText('Verification unavailable', 'Pengesahan tidak tersedia'),
        description: error instanceof Error ? error.message : String(error),
        variant: 'error',
      });
      return;
    } finally {
      setIsSubmitting(false);
    }
    setIsSubmitting(true);
    // F-OFFLINE (audit 2026-08-11): orderData itself is built inside the try
    // block below and is out of scope in catch. This holds a reference to
    // the same object once it's built, purely so a network-failure catch
    // can queue it — it does not change orderData's own declaration/scope.
    let orderDataForQueue: Record<string, unknown> | null = null;
    const submissionKey = idempotencyKeyRef.current;

    try {
      const mappedMeals = orderState.mealTypes.map((m) => {
        if (m === 'sarapan') return 'breakfast';
        if (m === 'tengahari') return 'lunch';
        if (m === 'hitea') return 'hi_tea';
        return 'tea_break';
      });

      const billingCompany =
        orderState.eventType === 'pejabat'
          ? orderState.companyName === 'other'
            ? orderState.customCompany
            : orderState.companyName
          : '';

      // Construct dishes list text for the single menu string field
      const bfDishes = orderState.dishes
        .filter((d) => d.category === 'breakfast')
        .map((d) => withPcs(d.nameBm, d.pcsPerPax))
        .join(', ');
      const lhDishes = orderState.dishes
        .filter((d) => d.category === 'lunch')
        .map((d) => withPcs(d.nameBm, d.pcsPerPax))
        .join(', ');
      const htDishes = orderState.dishes
        .filter((d) => d.category === 'hi tea')
        .map((d) => withPcs(d.nameBm, d.pcsPerPax))
        .join(', ');
      const drDishes = orderState.dishes
        .filter((d) => d.category === 'drinks')
        .map((d) => withPcs(d.nameBm, d.pcsPerPax))
        .join(', ');

      let combinedMenuStr = '';
      const sections: string[] = [];
      if (bfDishes) sections.push(`Sarapan: ${bfDishes}`);
      if (lhDishes) sections.push(`Tengahari: ${lhDishes}`);
      if (htDishes) sections.push(`Hi Tea: ${htDishes}`);
      if (drDishes) sections.push(`Minuman: ${drDishes}`);

      const legacyDishes = orderState.dishes
        .filter((d) => !d.category)
        .map((d) => withPcs(d.nameBm, d.pcsPerPax))
        .join(', ');
      if (legacyDishes) sections.push(`Lauk Utama: ${legacyDishes}`);

      const customMenu = isEmptyMenuTitle(orderState.customMenu) ? '' : orderState.customMenu;
      if (sections.length > 0) {
        combinedMenuStr = sections.join(' | ');
        if (customMenu) {
          combinedMenuStr += ` | Menu Lain: ${customMenu}`;
        }
      } else if (customMenu) {
        combinedMenuStr = `Menu Lain: ${customMenu}`;
      } else {
        combinedMenuStr = emptyMenuTitle(orderState.preparationType);
      }

      const formattedDateStr = orderState.date; // YYYY-MM-DD
      const dateTime = toMalaysiaDateTime(formattedDateStr, orderState.time || '12:00');
      if (!dateTime) throw new Error(tText('Please check the event date and time.', 'Sila semak tarikh dan masa majlis.'));
      const pricesRecord: Record<string, number> = {};

      const { companyCode: verifiedCompanyCode } = resolveVerifiedPetronasCode(billingCompany);

      // A private event has no company behind it; what the profile holds about one stays out of it.
      const isOffice = orderState.eventType === 'pejabat';
      const department = isOffice ? orderState.department || '' : '';
      const initials = isOffice ? orderState.initials || '' : '';

      const orderData = {
        to: billingCompany || 'Majlis Persendirian',
        companyCode: verifiedCompanyCode,
        attn: (isOffice && orderState.attn) || orderState.name,
        department,
        division: department,
        initials,
        initialIdentifier: initials,
        name: orderState.name,
        contact: orderState.contact,
        email: orderState.email,
        date: formattedDateStr,
        eventDate: formattedDateStr,
        time: orderState.time,
        // An address typed before choosing self-pickup is not where the food goes.
        ...(orderState.delivery === 'pickup'
          ? { location: '', locationDetails: '' }
          : {
              location: orderState.location,
              locationDetails: orderState.locationDetails.trim(),
              locationCoordinates: orderState.locationCoordinates,
            }),
        billingAddress: isOffice ? orderState.billingAddress.trim() : '',
        // With pax per meal, quantity is the largest and paxByMeal names each meal.
        ...submittedGuests(orderState.mealTypes, orderState.mealGuests, orderState.guests),
        meals: mappedMeals,
        menu: combinedMenuStr,
        preparationType: orderState.preparationType || 'buffet',
        notes: orderState.notes,
        dateTime,
        lang: language,
        status: 'pending', // Pending status inside database
        prices: pricesRecord,
        totalAmount: 0,
        dishes: orderState.dishes,
        customMenu,
        userId: signedInUser.uid,
        delivery: orderState.delivery,
        idempotencyKey: submissionKey,
      };
      orderDataForQueue = orderData;

      const authorization = `Bearer ${await signedInUser.getIdToken(true)}`;
      if (auth.currentUser?.uid !== signedInUser.uid) return;
      const resData = await submitOrderRequest(orderData, {
        'Content-Type': 'application/json',
        Authorization: authorization,
      });
      if (auth.currentUser?.uid !== signedInUser.uid) return;
      const generatedOrderId = resData.id;
      // F-INV (audit 2026-08-06): invoiceNo is only ever assigned server-side
      // when an admin approves/bills an order (see server.ts, generateSequentialInvoiceNo).
      // A freshly-created 'pending' order never has one, so resData.invoiceNo was
      // always undefined here and the on-screen reference number was blank.
      // The order ID is what actually exists at this point, so use that as the
      // customer-facing booking reference until a real invoice number is issued.
      const finalInvoiceNo: string | undefined = resData.invoiceNo;
      const bookingReference = finalInvoiceNo || generatedOrderId;

      setReferenceNumber(bookingReference);

      const createdOrder: Order = {
        // F-DISHES-TYPE (2026-08-18): orderData.dishes holds rich client-side
        // dish objects ({id, nameEn, nameBm, price, category}) — needed for the
        // POST body to the server (server normalizes it to string[] before
        // persisting, see server/routes/orderRoutes.ts). Order.dishes (types.ts)
        // is typed as string[], so casting orderData straight to Order failed
        // tsc on the dishes field. Excluding dishes from the cast (via the
        // destructure below) and setting a normalized string[] version
        // (mirroring the server's own normalization) fixes the type error
        // without touching orderData itself.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dishes is intentionally omitted, not used
        ...((({ dishes, ...rest }) => rest)(orderData) as Order),
        dishes: orderState.dishes.map(
          (d) => withPcs((language === 'bm' ? d.nameBm : d.nameEn) || d.nameBm || d.nameEn || '', d.pcsPerPax)
        ),
        id: generatedOrderId,
        invoiceNo: finalInvoiceNo,
        prices: resData.prices || orderData.prices || {},
        totalAmount:
          resData.totalAmount !== undefined ? resData.totalAmount : orderData.totalAmount,
      };
      await removePendingOrder(submissionKey).catch(() => console.warn('Could not remove the saved booking.'));
      if (auth.currentUser?.uid !== signedInUser.uid) return;
      setSubmittedOrder(createdOrder);

      // Keep the full billing address in the profile so the next order fills it in.
      // Best effort: the booking already succeeded, so a failure here only logs.
      const savedAddress = profileBillingAddressUpdate(orderData.to, orderData.billingAddress, profileSnapshot.current);
      if (savedAddress) {
        void updateDoc(doc(db, 'users', signedInUser.uid), {
          billingAddress: savedAddress,
          updatedAt: new Date().toISOString(),
        })
          .then(() => {
            profileSnapshot.current = { ...profileSnapshot.current, billingAddress: savedAddress };
          })
          .catch((err) => console.warn('Could not save billing address to profile:', err));
      }
      // Typed once here: the server keeps it in the profile and asks that office for its yes.
      if (financeInput) {
        void saveFinanceEmail(signedInUser, { email: financeInput, company: orderData.to, lang: language })
          .then((problem) => { if (problem) console.warn('Could not save the finance email:', problem); });
      }

      setEmailStatus('sending');
      clearOrderDraft();
      setCurrentStep(5);
      void sendPreliminaryInvoice(createdOrder, authorization, submissionKey);

      // The success screen says it; a toast on top would repeat it and cover the reference number.
      triggerNotification(NotificationType.Success);
      logOrderSubmitted(
        bookingReference,
        orderData.totalAmount,
        orderState.dishes.length,
        orderState.eventType
      );
    } catch (err) {
      console.error('Catering submission error:', err);
      triggerNotification(NotificationType.Error);

      // An interrupted confirmation can follow a committed booking. Retry with
      // the original idempotency key, including after a transient gateway error.
      if ((err instanceof RetryableOrderSubmissionError ||
        (err as { code?: string } | null)?.code === 'auth/network-request-failed') && orderDataForQueue) {
        if (!await addPendingOrder(orderDataForQueue, submissionKey)) {
          toast({
            title: tText('Could not save order', 'Tempahan gagal disimpan'),
            description: tText(
              'Keep this form open and try sending again once your connection returns.',
              'Biarkan borang ini terbuka dan cuba hantar semula apabila sambungan pulih.'
            ),
            variant: 'error',
            duration: 8000,
          });
          return;
        }
        toast({
          title: tText('Order Saved for Later', 'Tempahan Disimpan'),
          description: tText(
            "Confirmation was unavailable. Your order is saved on this device so you can retry safely.",
            'Pengesahan tidak tersedia. Tempahan disimpan pada peranti ini supaya anda boleh mencuba semula dengan selamat.'
          ),
          variant: 'warning',
          duration: 8000,
        });
      } else {
        recordException(err instanceof Error ? err : new Error(String(err)), {
          type: 'order_submission_error',
          eventType: orderState.eventType,
        });
        toast({
          title: tText('Order could not be sent', 'Tempahan tidak dapat dihantar'),
          description: tText(
            'Your order details are still here. Review them and try again.',
            'Butiran tempahan anda masih di sini. Semak dan cuba lagi.'
          ),
          variant: 'error',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForm = () => {
    setContactFieldErrors({});
    clearOrderDraft();
    idempotencyKeyRef.current = generateUUID();
    setOrderState({
      eventType: '',
      mealTypes: [],
      preparationType: 'meal_box',
      guests: 50,
      dishes: [],
      name: '',
      contact: '',
      email: '',
      financeEmail: '',
      date: '',
      time: '12:00',
      location: '',
      locationDetails: '',
      billingAddress: '',
      billingAddressEdited: false,
      delivery: 'delivery',
      notes: '',
      companyName: '',
      customCompany: '',
      companyCode: '',
      department: '',
      initials: '',
      attn: '',
      customMenu: '',
    });
    setReferenceNumber('');
    setSubmittedOrder(null);
    setShowPdfPreviewModal(false);
    setEmailStatus('idle');
    setEmailSentTo('');
    setCurrentStep(1);
  };

  const getShareableUrl = () => {
    if (Capacitor.isNativePlatform()) {
      return buildShareableUrl(window.location.hash);
    }
    return window.location.origin + '/' + window.location.hash;
  };

  const handleShareBookingReference = async () => {
    const textMsg = tText(
      `Restoran Wawasan Catering Booking Reference: ${referenceNumber}. Status: Quotation Pending. Form Link:`,
      `Rujukan Tempahan Katering Restoran Wawasan: ${referenceNumber}. Status: Menunggu Sebut Harga. Pautan:`
    );

    const shareData = {
      title: 'Restoran Wawasan Catering Booking Reference',
      text: `${textMsg} ${getShareableUrl()}`,
      url: getShareableUrl(),
    };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
      } catch {
        await safeCopyToClipboard(getShareableUrl());
        toast({ title: t('link_copied'), variant: 'success' });
      }
    } else {
      await safeCopyToClipboard(getShareableUrl());
      toast({ title: t('link_copied'), variant: 'success' });
    }
  };

  const isDishStep = effectiveStep === 2;
  const stepName = [tText('Event', 'Majlis'), tText('Menu', 'Menu'), tText('Details', 'Butiran'), tText('Review', 'Semak')][effectiveStep - 1] || '';
  const selectedItems = [
    ...effectiveState.dishes.map((item) => ({ item })),
  ];
  const selectionCount = selectedItems.length;
  const selectedMenuSummary = (
    <div className="customer-order-note-items">
      <span className="order-field-label">
        {tText('Selected Menu Items', 'Menu Pilihan')}
      </span>
      {selectionCount > 0 ? (
        <ul className="customer-order-note-list">
          {selectedItems.map(({ item }) => (
            <li key={`dish-${item.id}`}>
              <Check size={14} aria-hidden="true" />
              <span>{withPcs(tText(item.nameEn, item.nameBm), item.pcsPerPax)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span className="microcopy-12 text-stone italic block">
          {isDishStep
            ? tText('No dishes selected yet.', 'Belum ada hidangan dipilih.')
            : tText('Select dishes in Step 2 or use the Pre-Pack Box set.', 'Pilih lauk di Langkah 2 atau gunakan Set Box.')}
        </span>
      )}
    </div>
  );

  const orderSummary = (
    <div className="customer-order-aside lg:col-span-5 xl:col-span-4 lg:sticky space-y-4">
      <details
        className="customer-live-summary customer-order-summary rounded-2xl border p-5 sm:p-6 relative"
        key={isDishStep ? 'menu-note' : 'order-summary'}
        open={!isDishStep && (!isNativePresentation || effectiveStep >= 4)}
      >
        <summary className="customer-order-summary-heading">
          <span className="customer-order-summary-label">
            <span className="customer-order-summary-title">
              {tText('Order summary', 'Ringkasan tempahan')}
            </span>
            {/* Same heading, art and item list on every step (UI review 2026-12-18:
                the summary looked different on step 2 only). */}
            <span className="customer-order-summary-count" aria-live="polite">
              {effectiveState.guests} {tText('pax', 'orang')} ·{' '}
              <motion.span
                key={selectionCount}
                className="inline-block"
                initial={reduceMotion ? false : { opacity: 0.65, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.12, ease: 'easeOut' }}
              >{selectionCount}</motion.span>{' '}
              {tText(selectionCount === 1 ? 'selection' : 'selections', 'pilihan')}
            </span>
          </span>
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
          {effectiveState.preparationType === 'meal_box' && (
            <img
              className="customer-order-note-art"
              src={getAssetUrl('/assets/illustrations/catering-lunchbox-success.webp')}
              alt=""
              width={120}
              height={60}
              loading="lazy"
              decoding="async"
            />
          )}
        </summary>
        <div className="customer-order-summary-content">
          {/* Event Type & Pax Badge */}
          <div className="space-y-3 text-xs">
            {selectedMenuSummary}
            <div className="flex justify-between items-center">
              <span className="text-stone font-medium">
                {tText('Event Type:', 'Jenis Majlis:')}
              </span>
              <span className="font-bold text-deep-forest dark:text-foreground">
                {effectiveState.eventType === 'pejabat'
                  ? tText('Office Feast', 'Jamuan Pejabat')
                  : effectiveState.eventType === 'lain'
                    ? tText('Private Event', 'Lain-Lain')
                    : tText('Not Selected', 'Belum Dipilih')}
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-stone font-medium">
                {tText('Guest Count:', 'Kuantiti Pax:')}
              </span>
              <span className="font-bold text-deep-forest dark:text-foreground">
                {effectiveState.guests} {tText('pax', 'orang')}
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-stone font-medium">
                {tText('Serving Time:', 'Hidangan Untuk:')}
              </span>
              <span className="font-bold text-deep-forest dark:text-foreground text-right">
                {getMealTypesLabel() || tText('Not Selected', 'Belum Dipilih')}
              </span>
            </div>

            {effectiveState.date && (
              <div className="flex justify-between items-center">
                <span className="text-stone font-medium">
                  {tText('Date & Time:', 'Tarikh & Masa:')}
                </span>
                <span className="font-bold text-deep-forest dark:text-foreground">
                  {effectiveState.date} @ {effectiveState.time}
                </span>
              </div>
            )}

            {/* Estimation Total Calculation */}
            <div className="customer-quote-box p-4 rounded-xl border relative overflow-hidden mt-4 space-y-2">
              <div
                className="customer-quote-batik absolute inset-0 pointer-events-none"
                style={{
                  backgroundImage: `url(${getAssetUrl('/assets/heritage/batik_pattern.jpg')})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
              <div className="customer-quote-basis relative z-10 flex justify-between items-center">
                <span className="text-stone-300 text-xs font-medium">
                  {tText('Pricing Basis:', 'Asas Harga:')}
                </span>
                <span className="font-semibold text-[var(--ui-action-text)] text-xs">
                  {tText('Inquiry / Custom Quote', 'Pertanyaan / Sebut Harga')}
                </span>
              </div>

              <div className="relative z-10 flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                <div className="min-w-0 flex flex-col gap-0.5 lg:flex-1 lg:flex-row lg:items-baseline lg:justify-between lg:gap-3">
                  <span className="text-sm font-semibold">
                    {tText('Catering Price:', 'Harga Katering:')}
                  </span>
                  <span className="customer-quote-status text-sm font-semibold lg:text-sm">
                    {tText('Quotation Pending', 'Menunggu Sebut Harga')}
                  </span>
                </div>
              </div>
            </div>

            {/* Fast Contact & Support Button */}
            <div className="pt-2">
              <a
                href={`https://wa.me/${RESTORAN_CONTACT.whatsappRaw}?text=${encodeURIComponent('Hai Pak Usop / Restoran Wawasan, saya hendak bertanya mengenai tempahan katering')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="customer-whatsapp-inquiry w-full py-2.5 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{tText('Direct WhatsApp Inquiry', 'Tanya Direct WhatsApp')}</span>
              </a>
            </div>
          </div>
        </div>
      </details>
    </div>
  );

  return (
    <>
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authMode}
        intro={t('auth_order_kept')}
        verifyEmail={currentUser && !currentUser.emailVerified ? currentUser.email ?? undefined : undefined}
        onVerifyByLink={() => { void resendVerificationEmail(); }}
        onSuccess={() => setCurrentUser(auth.currentUser)}
      />
      {/* Main Container with responsive layout: full width header, split 2-column view on desktop */}
      <div
        className="customer-order-form flex flex-col w-full max-w-6xl mx-auto font-sans transition-all duration-200"
        data-keyboard-visible={isKeyboardVisible}
        data-step={effectiveStep}
      >
        <OrderPreviewProgress
          step={effectiveStep}
          stepName={stepName}
          language={language}
          dishes={effectiveState.dishes}
          customMenu={effectiveState.customMenu}
          isDemo={demoActive}
          guests={effectiveState.guests}
          preparationType={effectiveState.preparationType}
          isKeyboardVisible={isKeyboardVisible}
        >
          <div className="customer-progress-copy" role="status">
            <span>
              {tText('STEP', 'LANGKAH')} <strong>{effectiveStep} / 4</strong>
            </span>
            <span>
              {stepName}
            </span>
          </div>
          <div className="customer-progress-track" aria-hidden="true">
            {[1, 2, 3, 4].map((step) => (
              <span key={step} data-complete={step <= effectiveStep} />
            ))}
          </div>
          {!demoActive && !initialData && (
            <div className="customer-progress-extras">
              {/* Autosave runs on every change, so only say it once there is something to save. */}
              {draftSavedAt && !initialData && (orderState.eventType || orderState.mealTypes.length > 0 || orderState.dishes.length > 0 || orderState.customMenu.trim()) ? (
                <span>{tText('Event & menu saved', 'Majlis & menu disimpan')}</span>
              ) : (
                <span />
              )}
              <div className="customer-order-tools flex flex-wrap items-center justify-end gap-1 ml-auto">
                <button
                  type="button"
                  onClick={() => { void shareOrder(); }}
                  disabled={isSharing}
                  className="inline-flex items-center gap-1.5 font-semibold"
                  aria-label={t('share_order_btn')}
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span className="customer-share-label">{t('share_order_btn')}</span>
                </button>
                <button
                  type="button"
                  className="customer-order-help-toggle"
                  aria-expanded={helpOpen}
                  aria-controls={helpPanelId}
                  onClick={() => setHelpOpen(open => !open)}
                >
                  <CircleHelp className="h-4 w-4" aria-hidden="true" />
                  <span>{tText('Help', 'Bantuan')}</span>
                  <ChevronDown className="customer-order-help-chevron h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {/* Help opens on its own full-width row, so Share and Help stay together on the tools row. */}
              <div id={helpPanelId} className="customer-order-help-content" hidden={!helpOpen}>
                <OrderFormTip language={language} />
                <p>{tText('Contact details are kept until you close this page, then removed.', 'Maklumat hubungan disimpan sehingga anda menutup halaman ini, kemudian dibuang.')}</p>
                <div className="customer-order-help-actions">
                  {!currentUser && (
                    <Button variant="ghost" type="button" onClick={() => { setAuthMode('signin'); setAuthModalOpen(true); }}>
                      <UserIcon className="h-4 w-4" aria-hidden="true" />
                      {tText('Sign in or sign up', 'Log masuk atau daftar')}
                    </Button>
                  )}
                  {draftSavedAt && (
                    <Button variant="ghost" type="button" onClick={handleDiscardDraft}>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      {tText('Start over', 'Mula semula')}
                    </Button>
                  )}
                  <Button variant="ghost" type="button" onClick={handleStartDemo}>
                    <Ghost className="h-4 w-4" aria-hidden="true" />
                    {tText('Watch demo', 'Tonton demo')}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </OrderPreviewProgress>
        {/* Guests aren't stopped up front: steps 1-2 stay clean (sign-in lives under Help), and the
            prompt appears on the contact step, where signing in fills the fields. Sending still asks. */}
        {/* One slim row, not a card (audit M27): continuing as a guest is the main path here, and
            sending still asks to sign in, so signing in now is an offer, not a gate. Checkout
            research (Baymard) shows a large sign-in block above the form slows people down;
            Sign up stays inside the sign-in dialog. */}
        {!currentUser && effectiveStep === 3 && (
          <div className="customer-guest-card" role="note">
            <UserIcon className="customer-guest-card-icon" aria-hidden="true" />
            <p className="customer-guest-card-copy">
              {tText('Have an account? Sign in to fill your name, phone and email.', 'Ada akaun? Log masuk untuk isi nama, telefon dan e-mel.')}
            </p>
            <Button
              type="button"
              variant="ghost"
              className="customer-guest-card-action"
              onClick={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
            >
              {tText('Sign in', 'Log masuk')}
            </Button>
          </div>
        )}
        {currentUser && !currentUser.emailVerified && (
          <div
            className="mx-3 my-3 flex flex-col gap-2 rounded-xl border border-[var(--ui-border)] bg-[var(--color-surface-muted)] p-3 sm:flex-row sm:items-center sm:justify-between"
            role="status"
          >
            <p className="text-sm text-[var(--color-text)]">
              {t('order_verify_email_notice')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openEmailSignIn}
            >
              {t('order_verify_email_action')}
            </Button>
          </div>
        )}
        {/* Responsive Grid: Steps Form on Left + Live Order Summary Sidebar on Right */}
        <div className="customer-order-layout grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Stepper Wizard & Inputs Panel */}
          <div className={`customer-form-panel overflow-hidden ${effectiveStep === 5 ? 'lg:col-span-12' : 'lg:col-span-7 xl:col-span-8'}`}>
            {/* Form Steps Container */}
            <div
              className="customer-step-content overflow-hidden"
              aria-busy={stepTransitionBusy}
              onKeyDownCapture={(event) => {
                if (stepTransitionBusy) {
                  event.preventDefault();
                  event.stopPropagation();
                }
              }}
            >
              <motion.div
                ref={stepContentRef}
                key={effectiveStep}
                initial={false}
                animate={{ x: stepPulling ? '100%' : 0 }}
                transition={{ duration: stepPulling ? pullDuration : 0, ease: [0.5, 0.05, 0.25, 1] }}
                style={{ pointerEvents: stepTransitionBusy ? 'none' : undefined }}
              >
                {/* The mascot owns the outgoing move. Mount the next sheet at rest;
                    its own short arrival must not replay the outgoing sheet or pull. */}
                {/* STEP 1: PILIH JENIS MAJLIS & HIDANGAN */}
                {effectiveStep === 1 && (
                  <Step1EventMeal
                    key="step1"
                    orderState={effectiveState}
                    setOrderState={setOrderState}
                    handleToggleMeal={handleToggleMeal}
                    handleToggleMealGuests={handleToggleMealGuests}
                    handleMealGuestsChange={handleMealGuestsChange}
                    adjustGuests={adjustGuests}
                    handleStepNext={handleStepNext}
                    tText={tText}
                  />
                )}

                {/* STEP 2: PILIH LAUK PAUK & CALCULATE PRICE */}
                {effectiveStep === 2 && (
                  <Step2DishSelection
                    key="step2"
                    orderState={effectiveState}
                    setOrderState={setOrderState}
                    menuLoading={menuLoading}
                    menuFallback={menuFallback}
                    onRetryMenu={retryMenu}
                    dynamicMenu={dynamicMenu}
                    handleToggleDish={handleToggleDish}
                    handleDishPcs={handleDishPcs}
                    handleStepNext={handleStepNext}
                    setCurrentStep={navigateStep}
                    triggerLightImpact={triggerLightImpact}
                    tText={tText}
                    t={t}
                  />
                )}

                {/* STEP 3: BUTIRAN TEMPAHAN */}
                {effectiveStep === 3 && (
                  <Step3ContactDetails
                    key="step3"
                    orderState={effectiveState}
                    financeField={financeField}
                    setOrderState={setOrderState}
                    isProfileLoading={isProfileLoading}
                    savedLocations={savedLocations}
                    isDetectingLocation={isDetectingLocation}
                    handleDetectLocation={handleDetectLocation}
                    handleStepNext={handleStepNext}
                    setCurrentStep={navigateStep}
                    triggerLightImpact={triggerLightImpact}
                    currentUser={currentUser}
                    handleSyncFromActiveProfile={handleSyncFromActiveProfile}
                    tText={tText}
                    t={t}
                    fieldErrors={contactFieldErrors}
                    clearFieldError={clearContactFieldError}
                  />
                )}

                {/* STEP 4: REVIEW & CONFIRMATION */}
                {effectiveStep === 4 && (
                  <Step4ReviewSubmit
                    key="step4"
                    orderState={effectiveState}
                    financeEmail={financeField?.saved || financeInput}
                    isFinanceAccepted={financeField?.state === 'accepted'}
                    getMealTypesLabel={getMealTypesLabel}
                    isSubmitting={isSubmitting}
                    handleOrderSubmission={handleOrderSubmission}
                    isGuest={authChecked && !currentUser && !demoActive}
                    signedInEmail={demoActive ? undefined : currentUser?.email ?? undefined}
                    emailVerified={currentUser?.emailVerified !== false}
                    signInSheetOpen={authModalOpen}
                    googleBusy={googleBusy}
                    onGoogleSignIn={() => { void handleGoogleSignInToSend(); }}
                    onEmailSignIn={openEmailSignIn}
                    setCurrentStep={navigateStep}
                    triggerLightImpact={triggerLightImpact}
                    tText={tText}
                    t={t}
                  />
                )}

                {/* STEP 5: KEJAYAAN / SUCCESS */}
                {effectiveStep === 5 && (
                  <Step5OrderSuccess
                    key="step5"
                    orderState={effectiveState}
                    referenceNumber={referenceNumber}
                    bookingId={submittedOrder?.id}
                    getMealTypesLabel={getMealTypesLabel}
                    emailStatus={emailStatus}
                    emailSentTo={emailSentTo}
                    setShowPdfPreviewModal={setShowPdfPreviewModal}
                    handleResetForm={handleResetForm}
                    handleShareBookingReference={handleShareBookingReference}
                    language={language === 'bm' ? 'bm' : 'en'}
                    tText={tText}
                  />
                )}
              </motion.div>
            </div>
          </div>

          {effectiveStep < 5 && orderSummary}
        </div>{' '}
        {/* End of Responsive Grid */}
      </div>{' '}
      {/* End of Outer Wrapper */}
      {/* PDF Preview Modal for submitted order */}
      {submittedOrder && (
        <CustomerInvoicePreviewModal
          isOpen={showPdfPreviewModal}
          onClose={() => setShowPdfPreviewModal(false)}
          order={submittedOrder}
          language={language}
        />
      )}
      <motion.video
        ref={mascotVideoRef}
        src={getAssetUrl('/assets/mascots/daun_penarik.webm')}
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        onError={finishWithoutAnimation}
        initial={false}
        animate={{ x: stepPulling ? pullDistance : 0 }}
        transition={{ duration: pullDuration, ease: [0.5, 0.05, 0.25, 1] }}
        className="customer-step-mascot pointer-events-none fixed right-0 z-[60]"
        style={{
          // Shown only while a step change runs (the form is locked then), never at rest.
          visibility: mascotVisible && stepTransitionBusy ? 'visible' : 'hidden',
        }}
      />
      {/* Screen-reader feedback during asynchronous order submission. */}
      <span role="status" aria-live="polite" className="sr-only">
        {isSubmitting
          ? tText('Submitting your order. Please wait.', 'Menghantar tempahan anda. Sila tunggu.')
          : ''}
      </span>
      {/* Ghost Demo Overlay & Floating Skip Button */}
      {demoActive && (
        <div className="fixed top-[calc(68px+env(safe-area-inset-top,8px))] right-3 sm:right-6 z-[9999]">
          <Button
            type="button"
            onClick={handleEndDemo}
            className="bg-stone-900/90 hover:bg-black text-white px-3.5 py-1.5 h-auto rounded-full text-xs font-bold shadow-lg border border-white/20 flex items-center gap-1.5 backdrop-blur-md cursor-pointer active:scale-[0.96]"
          >
            <span>{tText('Skip demo', 'Langkau demo')}</span><X className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}
      <DemoOverlay
        active={demoActive}
        onDone={handleEndDemo}
        applyDemoUpdate={applyDemoUpdate}
        applyDemoStep={applyDemoStep}
      />
    </>
  );
}
