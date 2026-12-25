import {
  useState,
  useEffect,
  useId,
  useRef,
  useCallback,
  Suspense,
} from 'react';
import { doc, updateDoc, getDoc } from 'firebase/firestore';
import { normalizeLocationDetails } from '@/lib/locationDetails';
import { normalizeBillingAddress } from '@/lib/profileBillingAddress';
import { isInvalidFinanceEmail, normalizeFinanceEmail, sameCompany } from '@/lib/invoiceRecipients';
import { saveFinanceEmail, type FinanceEmailProblem } from '@/services/financeEmailService';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db } from '@/firebaseConfig';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/components/ui/Toast';
import { Button } from '@/components/ui/button';
import { useCustomerOrders } from '@/hooks/ui/useCustomerOrders';
import { useRegisterPullToRefresh } from '@/hooks/ui/usePullToRefresh';
import { useShareOrderLink } from '@/hooks/ui/useShareOrderLink';
import { useOverlayAccessibility } from '@/hooks/ui/useOverlayAccessibility';
import { User as UserIcon, X, LogOut, Share2 } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { format } from 'date-fns';
import type { Order, UserProfile, SavedLocation } from '@/types';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { getApiUrl } from '@/lib/api';

import { CustomerInbox } from './CustomerInbox';
import { ProfileNavigation, type ProfileTab } from '@/components/profile/ProfileNavigation';
import '@/components/profile/profile-dashboard.css';

import { ProfileInfoTab } from '@/components/profile/ProfileInfoTab';
import { ProfileLocationsTab } from '@/components/profile/ProfileLocationsTab';
import { ProfilePreferencesTab } from '@/components/profile/ProfilePreferencesTab';
import type { TrackingMapOrigin } from '@/components/delivery/RiderMapReveal';
import { ProfileOrdersTab } from '@/components/profile/ProfileOrdersTab';
import { OrderDetailsSheet } from '@/components/profile/OrderDetailsSheet';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { SAVED_COMPANIES } from '@/constants/companies';
import { resolvePetronasCompany, resolveVerifiedPetronasCode } from '@/lib/petronasAutofill';

const CustomerInvoicePreviewModal = lazyWithRetry(
  () =>
    import('@/components/order/CustomerInvoicePreviewModal').then((m) => ({
      default: m.CustomerInvoicePreviewModal,
    })),
  'CustomerInvoicePreviewModal'
);
const DeliveryMap = lazyWithRetry(
  () => import('@/components/delivery/DeliveryMap').then((m) => ({ default: m.DeliveryMap })),
  'DeliveryMapCustomer'
);

interface UserProfileDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  onReorder: (orderData: Order) => void;
  isEmbedded?: boolean;
  focusedBookingId?: string;
  activeTab?: ProfileTab;
  onTabChange?: (tab: ProfileTab) => void;
}

const FINANCE_PROBLEMS: Record<FinanceEmailProblem, string> = {
  INVALID_EMAIL: 'order_finance_email_invalid',
  OWN_EMAIL: 'finance_email_problem_own',
  NO_COMPANY: 'finance_email_problem_company',
  DECLINED: 'finance_email_problem_declined',
  TOO_MANY: 'finance_email_problem_many',
  UNAVAILABLE: 'finance_email_problem_unavailable',
};

export default function UserProfileDashboard({
  isOpen,
  onClose,
  onReorder,
  isEmbedded = false,
  focusedBookingId,
  activeTab: routeTab,
  onTabChange,
}: UserProfileDashboardProps) {
  const { language, t: tGlobal } = useLanguage();
  const profileId = useId();
  const reduceMotion = useReducedMotion();
  const { toast } = useToast();
  const { shareOrder, isSharing } = useShareOrderLink();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const { orders, isLoadingOrders, ordersError, retryOrders } = useCustomerOrders(isOpen ? currentUser?.uid : undefined);
  const profileOwnerRef = useRef<string | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);

  const [drawerTab, setDrawerTab] = useState<ProfileTab>('orders');
  const activeTab = routeTab ?? drawerTab;

  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [pokingOrderId, setPokingOrderId] = useState<string | null>(null);

  const [editName, setEditName] = useState('');
  const [editContact, setEditContact] = useState('');
  const [editTo, setEditTo] = useState('');
  const [editAttn, setEditAttn] = useState('');
  const [editBillingAddress, setEditBillingAddress] = useState('');
  const [editFinanceEmail, setEditFinanceEmail] = useState('');
  const [isAskingFinance, setIsAskingFinance] = useState(false);
  const [editDepartment, setEditDepartment] = useState('');
  const [editInitials, setEditInitials] = useState('');
  const [selectedCompany, setSelectedCompany] = useState('');
  const [editCompanyCode, setEditCompanyCode] = useState('');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [notifyOrderStatus, setNotifyOrderStatus] = useState(true);
  const [notifyBilledUpdates, setNotifyBilledUpdates] = useState(true);
  const [notifyCancelApproval, setNotifyCancelApproval] = useState(true);

  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);
  const [isAddingLocation, setIsAddingLocation] = useState(false);
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null);
  const [newLocationLabel, setNewLocationLabel] = useState('');
  const [newLocationAddress, setNewLocationAddress] = useState('');
  const [newLocationDetails, setNewLocationDetails] = useState('');

  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [showCombineModal, setShowCombineModal] = useState(false);
  const [, setIncludeNotes] = useState(true);

  const [previewOrder, setPreviewOrder] = useState<Order | null>(null);
  // "Lihat butiran" follows the live order, so a new status or invoice shows while it is open.
  const [detailsOrderId, setDetailsOrderId] = useState<string | null>(null);
  const [previewFromDetails, setPreviewFromDetails] = useState<string | null>(null);
  const detailsOrder = orders.find((order) => order.id && order.id === detailsOrderId) ?? null;
  const [confirmDialog, setConfirmDialog] = useState<{
    type: 'cancel' | 'delete';
    orderId: string;
  } | null>(null);
  const [trackingOrder, setTrackingOrder] = useState<Order | null>(null);
  const [trackingOrigin, setTrackingOrigin] = useState<TrackingMapOrigin | null>(null);
  const openTrackingOrder = (order: Order | null, origin?: TrackingMapOrigin) => {
    setTrackingOrigin(origin ?? null);
    setTrackingOrder(order);
  };

  const t = (en: string, bm: string) => (language === 'bm' ? bm : en);
  const combineModalRef = useRef<HTMLDivElement>(null);
  const closeCombineModal = useCallback(() => setShowCombineModal(false), []);
  useOverlayAccessibility({ isOpen: showCombineModal, onClose: closeCombineModal, containerRef: combineModalRef });

  const fetchUserProfile = useCallback(async (user: User) => {
    setIsLoadingProfile(true);
    try {
      const docRef = doc(db, 'users', user.uid);
      const docSnap = await getDoc(docRef);
      if (auth.currentUser?.uid !== user.uid) return;
      if (docSnap.exists()) {
        const data = docSnap.data() as UserProfile;
        setProfile(data);
        setEditName(data.name || user.displayName || '');
        setEditContact(data.contact || user.phoneNumber || '');
        const userTo = data.to || '';
        const isKnownCompany =
          Boolean(userTo) &&
          (SAVED_COMPANIES.includes(userTo) || Boolean(resolvePetronasCompany(userTo)));
        setEditTo(userTo);
        setEditAttn(data.attn || '');
        setEditBillingAddress(typeof data.billingAddress === 'string' ? data.billingAddress : '');
        setEditFinanceEmail(typeof data.financeEmail === 'string' ? data.financeEmail : '');
        setEditDepartment(data.department || data.division || '');
        setEditInitials(data.initials || data.initialIdentifier || '');
        setSelectedCompany(isKnownCompany ? userTo : userTo ? 'other' : '');
        setEditCompanyCode(resolveVerifiedPetronasCode(userTo).companyCode);
        setNotifyOrderStatus(data.notifyOrderStatus ?? true);
        setNotifyBilledUpdates(data.notifyBilledUpdates ?? true);
        setNotifyCancelApproval(data.notifyCancelApproval ?? true);
        setSavedLocations(data.savedLocations || []);
      } else {
        setEditName(user.displayName || '');
        setEditContact(user.phoneNumber || '');
      }
    } catch (err) {
      console.error('Error fetching user profile:', err);
    } finally {
      if (auth.currentUser?.uid === user.uid) setIsLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    return onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      const userId = user?.uid ?? null;
      if (profileOwnerRef.current !== userId) {
        profileOwnerRef.current = userId;
        setProfile(null);
        setSavedLocations([]);
      }
      if (user) void fetchUserProfile(user);
    });
  }, [fetchUserProfile, isOpen]);

  // AppContent owns the pull gesture and indicator. Register only when embedded on /profile.
  useRegisterPullToRefresh(
    async () => {
      if (!currentUser) return;
      await Promise.all([
        retryOrders(),
        !isEditingProfile && !isSaving ? fetchUserProfile(currentUser) : Promise.resolve(),
      ]);
    },
    isEmbedded && isOpen && Boolean(currentUser)
  );

  const saveProfileFields = async (fields: Partial<UserProfile>, successTitle: string, failureDescription: string) => {
    const userId = currentUser?.uid;
    if (!userId || auth.currentUser?.uid !== userId) return false;
    setIsSaving(true);
    try {
      const update = { ...fields, updatedAt: new Date().toISOString() };
      await updateDoc(doc(db, 'users', userId), update);
      if (auth.currentUser?.uid !== userId) return false;
      setProfile(previous => ({ ...previous, ...update }) as UserProfile);
      toast({ title: successTitle, variant: 'success' });
      return true;
    } catch (error) {
      console.error('Error saving profile:', error);
      if (auth.currentUser?.uid === userId) {
        toast({ title: t('Update Failed', 'Gagal Dikemas Kini'), description: failureDescription, variant: 'error' });
      }
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveProfile = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (isInvalidFinanceEmail(editFinanceEmail)) {
      document.getElementById('profile-finance-email')?.focus();
      return;
    }
    const financeEmail = normalizeFinanceEmail(editFinanceEmail);
    const verifiedCode = resolveVerifiedPetronasCode(editTo).companyCode;
    const saved = await saveProfileFields({
      name: editName,
      contact: editContact,
      to: editTo,
      companyCode: verifiedCode,
      attn: editAttn,
      // Only sent when changed, so an older deployed rule set never blocks the other fields.
      ...(normalizeBillingAddress(editBillingAddress) !== normalizeBillingAddress(profile?.billingAddress)
        ? { billingAddress: normalizeBillingAddress(editBillingAddress) }
        : {}),
      department: editDepartment,
      division: editDepartment,
      initials: editInitials,
      initialIdentifier: editInitials,
    }, t('Profile Updated', 'Profil Dikemas Kini'), t('Could not update profile details.', 'Gagal mengemas kini profil.'));
    if (!saved) return;
    setEditCompanyCode(verifiedCode);
    // A new address, or the same one for another company, is asked for its yes by the server.
    const isFinanceChanged = financeEmail !== (profile?.financeEmail || '') || (financeEmail && !sameCompany(editTo, profile?.to));
    if (isFinanceChanged && !(await askFinance(financeEmail, editTo))) return;
    setIsEditingProfile(false);
  };

  const askFinance = async (email: string, company: string, resend = false) => {
    const user = currentUser;
    if (!user || auth.currentUser?.uid !== user.uid) return false;
    setIsAskingFinance(true);
    try {
      const problem = await saveFinanceEmail(user, { email, company, lang: language, resend });
      if (auth.currentUser?.uid !== user.uid) return false;
      if (problem) {
        toast({ title: tGlobal('finance_email_not_saved'), description: tGlobal(FINANCE_PROBLEMS[problem]), variant: 'error' });
        return false;
      }
      const data = (await getDoc(doc(db, 'users', user.uid))).data() as UserProfile | undefined;
      if (data && auth.currentUser?.uid === user.uid) setProfile(data);
      if (email) toast({ title: tGlobal('finance_email_asked'), description: email, variant: 'success' });
      return true;
    } catch (error) {
      console.error('Error reading the finance email answer:', error);
      return true;
    } finally {
      setIsAskingFinance(false);
    }
  };

  const handleSavePreferences = () => saveProfileFields(
    { notifyOrderStatus, notifyBilledUpdates, notifyCancelApproval },
    tGlobal('customer_preferences_saved'),
    tGlobal('customer_preferences_save_failed'),
  );

  const handleAddLocation = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!currentUser || !newLocationLabel.trim() || !newLocationAddress.trim()) return;

    // Firestore rejects undefined values, so the optional note is set or removed explicitly.
    const details = normalizeLocationDetails(newLocationDetails);
    const withDetails = (loc: SavedLocation): SavedLocation => {
      const next: SavedLocation = { ...loc };
      if (details) next.details = details;
      else delete next.details;
      return next;
    };
    let updatedList: SavedLocation[];
    if (editingLocationId) {
      updatedList = savedLocations.map((loc) =>
        loc.id === editingLocationId
          ? withDetails({ ...loc, label: newLocationLabel.trim(), address: newLocationAddress.trim() })
          : loc
      );
    } else {
      const newLoc: SavedLocation = withDetails({
        id: `loc_${Date.now()}`,
        label: newLocationLabel.trim(),
        address: newLocationAddress.trim(),
      });
      updatedList = [...savedLocations, newLoc];
    }

    try {
      const docRef = doc(db, 'users', currentUser.uid);
      await updateDoc(docRef, { savedLocations: updatedList });
      setSavedLocations(updatedList);
      setIsAddingLocation(false);
      setEditingLocationId(null);
      setNewLocationLabel('');
      setNewLocationAddress('');
      setNewLocationDetails('');
      toast({
        title: editingLocationId
          ? t('Location Updated', 'Lokasi Dikemas Kini')
          : t('Location Added', 'Lokasi Ditambah'),
        description: t(
          'Your saved delivery locations have been updated.',
          'Senarai lokasi penghantaran anda telah dikemas kini.'
        ),
        variant: 'success',
      });
    } catch (err) {
      console.error('Error saving location:', err);
      toast({
        title: t('Save Failed', 'Gagal Disimpan'),
        description: t('Could not save location.', 'Gagal menyimpan lokasi.'),
        variant: 'error',
      });
    }
  };

  const handleDeleteLocation = async (id: string) => {
    if (!currentUser) return;
    const updatedList = savedLocations.filter((loc) => loc.id !== id);
    try {
      const docRef = doc(db, 'users', currentUser.uid);
      await updateDoc(docRef, { savedLocations: updatedList });
      setSavedLocations(updatedList);
      toast({
        title: t('Location Removed', 'Lokasi Dipadam'),
        description: t('The location has been deleted.', 'Lokasi telah dipadamkan.'),
        variant: 'success',
      });
    } catch (err) {
      console.error('Error deleting location:', err);
    }
  };

  /** One address is the main one: the order form offers it first. PakHub reads the same field. */
  const handleSetDefaultLocation = async (id: string) => {
    if (!currentUser) return;
    const updatedList = savedLocations.map((loc) => ({ ...loc, isDefault: loc.id === id }));
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { savedLocations: updatedList });
      setSavedLocations(updatedList);
      toast({ title: t('Main location saved', 'Lokasi utama disimpan'), variant: 'success' });
    } catch (err) {
      console.error('Error saving the main location:', err);
      toast({ title: t('Could not save the main location', 'Lokasi utama tidak dapat disimpan'), variant: 'error' });
    }
  };

  const handleEditLocationClick = (loc: SavedLocation) => {
    setEditingLocationId(loc.id);
    setNewLocationLabel(loc.label);
    setNewLocationAddress(loc.address);
    setNewLocationDetails(loc.details ?? '');
    setIsAddingLocation(true);
  };

  const handleSignOut = async () => {
    try {
      await auth.signOut();
      try {
        sessionStorage.removeItem('wawasan_session_started');
        sessionStorage.removeItem('wawasan_guest_allowed');
      } catch (e) {
        console.warn('Failed to clear session storage:', e);
      }
      onClose();
      toast({
        title: t('Signed Out', 'Telah Log Keluar'),
        description: t('You have been signed out successfully.', 'Anda telah berjaya log keluar.'),
        variant: 'info',
      });
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const handleRemindRestaurant = async (order: Order) => {
    if (!order.id) return;
    setPokingOrderId(order.id);
    try {
      let idToken = '';
      if (currentUser) {
        try {
          idToken = await currentUser.getIdToken();
        } catch (err) {
          console.warn('Could not get idToken:', err);
        }
      }

      const response = await fetch(getApiUrl('/api/orders/poke'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ orderId: order.id }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        if (data.code === 'REMINDED_ALREADY') {
          toast({ title: t('Already reminded', 'Sudah diingatkan'), description: data.error, variant: 'info' });
          return;
        }
        throw new Error(data.error || 'Failed to nudge admin');
      }

      toast({
        title: t('The restaurant has been reminded', 'Restoran sudah diingatkan'),
        description: t(
          'You will hear from us when there is an answer.',
          'Kami akan maklumkan apabila ada jawapan.'
        ),
        variant: 'success',
      });

      if (currentUser) {
        // Real-time listener handles the update automatically
      }
    } catch (err) {
      console.error('Poke error:', err);
      toast({
        title: t('Request Failed', 'Permintaan Gagal'),
        description: t('Could not remind the restaurant right now. Try again.', 'Restoran belum dapat diingatkan. Cuba lagi.'),
        variant: 'error',
      });
    } finally {
      setPokingOrderId(null);
    }
  };

  const handleToggleOrderSelect = (id: string) => {
    const next = new Set(selectedOrders);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedOrders(next);
  };

  const handleSelectAllForCombine = () => {
    if (selectedOrders.size === orders.length) {
      setSelectedOrders(new Set());
    } else {
      setSelectedOrders(new Set(orders.map((o) => o.id!).filter(Boolean)));
    }
  };

  const executeCancelOrder = async (orderId: string) => {
    if (!currentUser) return;
    setConfirmDialog(null);
    setCancellingOrderId(orderId);
    try {
      const idToken = await currentUser.getIdToken();
      const response = await fetch(getApiUrl('/api/orders/cancel'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ orderId }),
      });

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to submit cancellation request.');
      }

      toast({
        title: t('Cancellation Requested', 'Pembatalan Diminta'),
        description: t(
          'Your cancellation request has been submitted to the admin for review.',
          'Permintaan pembatalan anda telah dihantar kepada admin untuk disemak.'
        ),
        variant: 'success',
      });
    } catch (err) {
      console.error('Error cancelling order:', err);
      toast({
        title: t('Cancellation Failed', 'Permintaan Batal Gagal'),
        description:
          err instanceof Error
            ? err.message
            : t('Failed to request cancellation.', 'Gagal meminta pembatalan.'),
        variant: 'error',
      });
    } finally {
      setCancellingOrderId(null);
    }
  };

  const executeDeleteOrder = async (orderId: string) => {
    if (!currentUser) return;
    setConfirmDialog(null);
    setDeletingOrderId(orderId);
    try {
      const idToken = await currentUser.getIdToken();
      const response = await fetch(getApiUrl('/api/orders/delete'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ orderId }),
      });

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to delete order.');
      }

      toast({
        title: t('Order hidden', 'Tempahan disorok'),
        description: t(
          'It is no longer in your list.',
          'Ia tiada lagi dalam senarai anda.'
        ),
        variant: 'success',
      });
    } catch (err) {
      console.error('Error deleting order:', err);
      toast({
        title: t('Could not hide the order', 'Tempahan tidak dapat disorok'),
        description:
          err instanceof Error
            ? err.message
            : t('Try again.', 'Cuba lagi.'),
        variant: 'error',
      });
    } finally {
      setDeletingOrderId(null);
    }
  };

  const handleGenerateCombinedInvoice = async (withNotes: boolean) => {
    setShowCombineModal(false);
    try {
      toast({
        title: t('Generating PDF...', 'Menjana PDF...'),
        description: t('Creating consolidated invoice.', 'Sedang mencipta invois gabungan.'),
        variant: 'info',
      });

      const selectedOrderData = orders.filter((o) => selectedOrders.has(o.id!));
      const orderIds = selectedOrderData.map((o) => o.id);

      const idToken = auth.currentUser
        ? await auth.currentUser.getIdToken().catch(() => null)
        : null;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      };

      const res = await fetch(getApiUrl('/api/invoice/combined/pdf'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ orderIds, includeNotes: withNotes, lang: language }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to fetch combined PDF');
      }
      const blob = await res.blob();

      const fileName = `Invois_Gabungan_Wawasan_${format(new Date(), 'yyyyMMdd_HHmm')}.pdf`;

      if (Capacitor.isNativePlatform()) {
        try {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = reader.result;
              if (typeof res === 'string') {
                resolve(res.split(',')[1]);
              } else {
                reject(new Error('Failed to read file as data URL'));
              }
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          const savedFile = await Filesystem.writeFile({
            path: fileName,
            data: base64Data,
            directory: Directory.Cache,
          });
          await Share.share({
            title: fileName,
            url: savedFile.uri,
          });
        } catch (shareErr) {
          console.error('Error sharing PDF on mobile:', shareErr);
        }
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      }

      setSelectedOrders(new Set());
      toast({
        title: t('Success', 'Berjaya'),
        description: t('Consolidated invoice generated.', 'Invois gabungan telah dijana.'),
        variant: 'success',
      });
    } catch (err) {
      console.error('Failed to generate combined PDF:', err);
      toast({
        title: t('Error', 'Ralat'),
        description:
          err instanceof Error
            ? err.message
            : t('Failed to generate combined invoice.', 'Gagal menjana invois gabungan.'),
        variant: 'error',
      });
    }
  };

  if (!isEmbedded && !isOpen) return null;

  const content = (
    <div
      className={cn(
        'profile-dashboard relative w-full bg-cream dark:bg-background flex flex-col z-10',
        isEmbedded ? 'h-auto' : 'h-full max-w-xl border-l border-border shadow-2xl'
      )}
    >
      {/* Header (Only shown when not embedded as a page) */}
      {!isEmbedded && (
        <div className="px-6 border-b border-border flex items-center justify-between pt-[var(--sat)] h-[calc(76px+var(--sat))] relative overflow-hidden bg-card">
          <div className="absolute inset-0 pattern-dots opacity-20 pointer-events-none"></div>
          <div className="flex items-center gap-3 relative z-10">
            <div className="w-10 h-10 rounded-full bg-[var(--color-sunshine-cta)]/10 border border-[var(--color-sunshine-cta)]/20 flex items-center justify-center text-[var(--ui-action-text)]">
              <UserIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-deep-forest tracking-wide">
                {t('Member Portal', 'Portal Ahli')}
              </h2>
              <p className="microcopy-12-upper text-stone uppercase tracking-widest font-bold">
                Restoran Wawasan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 relative z-10">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={isSharing}
                  onClick={() => { void shareOrder(); }}
                  aria-label={tGlobal('share_order_btn')}
                  className="text-stone hover:text-deep-forest dark:hover:text-foreground hover:bg-foreground/5 dark:hover:bg-foreground/10 rounded-lg"
                >
                  <Share2 className="w-5 h-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{tGlobal('share_order_btn')}</p>
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleSignOut}
                  aria-label={t('Log Out', 'Log Keluar')}
                  className="text-stone hover:text-tomato-burst hover:bg-tomato-burst/10 rounded-lg"
                >
                  <LogOut className="w-5 h-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{t('Log Out', 'Log Keluar')}</p>
              </TooltipContent>
            </Tooltip>
            {!isEmbedded && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onClose}
                    aria-label={t('Close Profile', 'Tutup Profil')}
                    className="text-stone hover:text-deep-forest hover:bg-black/5 rounded-lg"
                  >
                    <X className="w-5 h-5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{t('Close', 'Tutup')}</p>
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      )}

      <div className="profile-overview flex items-center justify-between gap-3 flex-wrap">
        <div className="profile-welcome">
          <span className="jawi-calligraphy" aria-hidden="true" />
          <div className="profile-avatar" aria-hidden="true">
            {Array.from(
              (profile?.name || currentUser?.displayName || 'W').trim()
            )[0]?.toLocaleUpperCase() || 'W'}
          </div>
          <div className="min-w-0">
            <p>{t('Welcome back,', 'Selamat kembali,')}</p>
            <h2>
              {profile?.name ||
                currentUser?.displayName ||
                t('Welcome to Wawasan', 'Selamat datang ke Wawasan')}
            </h2>
          </div>
        </div>
      </div>
      <ProfileNavigation idPrefix={profileId} value={activeTab} onChange={onTabChange ?? setDrawerTab} t={t} />

      {/* Content Scrollable Area */}
      <div
        className={cn(
          'profile-tab-content flex-1 space-y-6 font-sans',
          isEmbedded ? 'overflow-y-visible' : 'overflow-y-auto pb-24'
        )}
      >
        <motion.div
          key={activeTab}
          id={`${profileId}-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`${profileId}-tab-${activeTab}`}
          className="profile-tab-panel"
          tabIndex={0}
          initial={reduceMotion ? false : { opacity: 0.72, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {activeTab === 'orders' && (
            <ProfileOrdersTab
              inbox={currentUser ? <CustomerInbox /> : null}
              orders={orders}
              isLoadingOrders={isLoadingOrders}
              ordersError={ordersError}
              onRetryOrders={retryOrders}
              focusedBookingId={focusedBookingId}
              language={language}
              selectedOrders={selectedOrders}
              isSelectMode={isSelectMode}
              setIsSelectMode={setIsSelectMode}
              setShowCombineModal={setShowCombineModal}
              handleToggleOrderSelect={handleToggleOrderSelect}
              handleSelectAllForCombine={handleSelectAllForCombine}
              onReorder={onReorder}
              handleRemindRestaurant={handleRemindRestaurant}
              pokingOrderId={pokingOrderId}
              setPreviewOrder={setPreviewOrder}
              onOpenDetails={(order) => setDetailsOrderId(order.id ?? null)}
              setConfirmDialog={setConfirmDialog}
              cancellingOrderId={cancellingOrderId}
              deletingOrderId={deletingOrderId}
              setTrackingOrder={openTrackingOrder}
              t={t}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileInfoTab
              profile={profile}
              isLoadingProfile={isLoadingProfile}
              isEditing={isEditingProfile}
              setIsEditing={setIsEditingProfile}
              editName={editName}
              setEditName={setEditName}
              editContact={editContact}
              setEditContact={setEditContact}
              editTo={editTo}
              setEditTo={setEditTo}
              editAttn={editAttn}
              setEditAttn={setEditAttn}
              editBillingAddress={editBillingAddress}
              setEditBillingAddress={setEditBillingAddress}
              editFinanceEmail={editFinanceEmail}
              setEditFinanceEmail={setEditFinanceEmail}
              isAskingFinance={isAskingFinance}
              onAskFinanceAgain={() => { void askFinance(profile?.financeEmail || '', profile?.to || '', true); }}
              editDepartment={editDepartment}
              setEditDepartment={setEditDepartment}
              editInitials={editInitials}
              setEditInitials={setEditInitials}
              selectedCompany={selectedCompany}
              setSelectedCompany={setSelectedCompany}
              editCompanyCode={editCompanyCode}
              setEditCompanyCode={setEditCompanyCode}
              language={language}
              handleSaveProfile={handleSaveProfile}
              isSaving={isSaving}
              t={t}
            />
          )}

          {activeTab === 'locations' && (
            <ProfileLocationsTab
              savedLocations={savedLocations}
              isAddingLocation={isAddingLocation}
              setIsAddingLocation={setIsAddingLocation}
              editingLocationId={editingLocationId}
              setEditingLocationId={setEditingLocationId}
              newLocationLabel={newLocationLabel}
              setNewLocationLabel={setNewLocationLabel}
              newLocationAddress={newLocationAddress}
              setNewLocationAddress={setNewLocationAddress}
              newLocationDetails={newLocationDetails}
              setNewLocationDetails={setNewLocationDetails}
              handleAddLocation={handleAddLocation}
              handleEditLocationClick={handleEditLocationClick}
              handleDeleteLocation={handleDeleteLocation}
              handleSetDefaultLocation={handleSetDefaultLocation}
              t={t}
              tGlobal={tGlobal}
            />
          )}

          {activeTab === 'preferences' && (
            <ProfilePreferencesTab
              notifyOrderStatus={notifyOrderStatus}
              setNotifyOrderStatus={setNotifyOrderStatus}
              notifyBilledUpdates={notifyBilledUpdates}
              setNotifyBilledUpdates={setNotifyBilledUpdates}
              notifyCancelApproval={notifyCancelApproval}
              setNotifyCancelApproval={setNotifyCancelApproval}
              handleSavePreferences={() => { void handleSavePreferences(); }}
              isLoading={!currentUser || isLoadingProfile}
              isSaving={isSaving}
              t={t}
            />
          )}
        </motion.div>
      </div>
    </div>
  );

  const combineModal = (
    <AnimatePresence>
      {showCombineModal && (
        <div
          key="combine-modal"
          className="fixed inset-0 z-[2000] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowCombineModal(false)}
            className="absolute inset-0 bg-charcoal/60 backdrop-blur-sm"
          />
          <motion.div
            ref={combineModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-combine-modal-title"
            tabIndex={-1}
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="relative w-full max-w-sm bg-card border border-stone/15 dark:border-foreground/10 rounded-2xl p-6 shadow-2xl space-y-6"
          >
            <div className="space-y-2">
              <h3 id="profile-combine-modal-title" className="font-display font-bold text-lg text-deep-forest dark:text-foreground">
                {t('Invoice Layout', 'Susun Atur Invois')}
              </h3>
              <p className="text-xs text-stone dark:text-stone/75 leading-relaxed">
                {t(
                  'Would you like to include the "Notes" section in this consolidated invoice?',
                  'Adakah anda ingin memasukkan bahagian "Nota" dalam invois gabungan ini?'
                )}
              </p>
            </div>

            <div className="space-y-3">
              <button
                onClick={() => {
                  setIncludeNotes(true);
                  handleGenerateCombinedInvoice(true);
                }}
                className="w-full h-12 bg-[var(--color-sunshine-cta)] text-[var(--ui-on-action)] rounded-xl text-sm font-bold hover:brightness-95 transition-colors"
              >
                {t('Yes, include Notes', 'Ya, masukkan Nota')}
              </button>
              <button
                onClick={() => {
                  setIncludeNotes(false);
                  handleGenerateCombinedInvoice(false);
                }}
                className="w-full h-12 bg-cream border border-border text-deep-forest rounded-xl text-sm font-bold hover:bg-black/5 transition-colors"
              >
                {t('No, hide Notes', 'Tidak, sembunyikan Nota')}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCombineModal(false)}
              aria-label={t('Close', 'Tutup')}
              className="absolute top-3 right-3 grid h-11 w-11 place-items-center text-stone hover:text-deep-forest hover:bg-black/5 rounded-xl transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  const confirmModal = (
    <Dialog open={!!confirmDialog} onOpenChange={(open) => !open && setConfirmDialog(null)}>
      <DialogContent showCloseButton={false} className="profile-customer-dialog">
        <DialogHeader>
          <DialogTitle>
            {confirmDialog?.type === 'cancel'
              ? tGlobal('customer_cancel_title')
              : t('Hide this order?', 'Sorok tempahan ini?')}
          </DialogTitle>
          <DialogDescription>
            {confirmDialog?.type === 'cancel'
              ? tGlobal('customer_cancel_cost_warning')
              : t(
                  'It leaves your list. The restaurant keeps its record.',
                  'Ia hilang dari senarai anda. Restoran tetap menyimpan rekodnya.'
                )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setConfirmDialog(null)}>
            {confirmDialog?.type === 'cancel' ? tGlobal('customer_cancel_keep') : t('Cancel', 'Batal')}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (!confirmDialog) return;
              if (confirmDialog.type === 'cancel') {
                executeCancelOrder(confirmDialog.orderId);
              } else {
                executeDeleteOrder(confirmDialog.orderId);
              }
            }}
          >
            {confirmDialog?.type === 'cancel'
              ? tGlobal('customer_cancel_send')
              : t('Hide', 'Sorok')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const overlays = (
    <>
      {combineModal}
      {confirmModal}
      <OrderDetailsSheet
        order={detailsOrder}
        onClose={() => setDetailsOrderId(null)}
        onOpenDocument={(order) => {
          setPreviewFromDetails(order.id ?? null);
          setDetailsOrderId(null);
          setPreviewOrder(order);
        }}
        onTrack={(order) => {
          setDetailsOrderId(null);
          openTrackingOrder(order);
        }}
      />
      <Suspense fallback={null}>
        {previewOrder && (
          <CustomerInvoicePreviewModal
            isOpen={true}
            onClose={() => {
              setPreviewOrder(null);
              // Closing the document returns to the details it was opened from.
              setDetailsOrderId(previewFromDetails);
              setPreviewFromDetails(null);
            }}
            order={previewOrder}
            language={language}
          />
        )}
        {trackingOrder && (
          <DeliveryMap
            order={trackingOrder}
            origin={trackingOrigin}
            isAdmin={false}
            onClose={() => openTrackingOrder(null)}
          />
        )}
      </Suspense>
    </>
  );

  if (isEmbedded) return <div className="w-full h-full relative">{content}{overlays}</div>;

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div key="sliding-panel" className="fixed inset-0 z-[1500] flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="absolute inset-0 bg-charcoal/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="relative w-full max-w-xl h-full flex flex-col z-10 shadow-2xl"
            >
              {content}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {overlays}
    </>
  );
}
