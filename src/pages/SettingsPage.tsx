import { WAWASAN_TERMS, WAWASAN_FAQ } from '@/constants/wawasanPolicies';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '@/context/LanguageContext';
import { useSettings } from '@/context/SettingsContext';
import { useTheme } from '@/context/ThemeContext';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { ColorSwatch } from '@/components/ui/color-swatch';
import { ErrorBoundary } from '@/components/system/ErrorBoundary';
import { getAssetUrl } from '@/lib/utils';
import BrandLogo from '@/components/brand/BrandLogo';
import { CustomerPageHeader } from '@/components/layout/CustomerPageHeader';
import CustomerPageLayout from '@/components/layout/CustomerPageLayout';
import {
  Globe,
  Bell,
  Cpu,
  Type,
  RefreshCw,
  Palette,
  Shield,
  RotateCcw,
  Paintbrush,
  Terminal,
  Radio,
  Sun,
  Moon,
  Smartphone,
  Maximize2,
  ChevronRight,
  Vibrate,
  Volume2,
  Database,
  FileText,
  ShieldCheck,
  Code2,
  Trash2,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Play,
  Fingerprint,
  LogOut,
  UserCircle,
} from 'lucide-react';
import { useAdminBiometric } from '@/hooks/admin/useAdminBiometric';
import { useCustomerBiometricEnrollment } from '@/hooks/native/useBiometricEnrollment';
import { BiometricEnrollDialog } from '@/components/auth/BiometricEnrollDialog';
import { DeleteAccountDialog } from '@/components/auth/DeleteAccountDialog';
import { clearAdminSession, signOutAllAdminDevices } from '@/services/authService';
import { isAnalyticsEnabled, setAnalyticsEnabled } from '@/services/analyticsService';
import { triggerLightImpact, triggerMediumImpact, playClickSound } from '@/lib/haptics';
import { Capacitor } from '@capacitor/core';
import { getCustomerHomePath } from '@/lib/appEntryRoutes';
import { Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Device } from '@capacitor/device';
import { useToast } from '@/components/ui/Toast';
import { useState, useEffect, useCallback, useRef } from 'react';
import { CURRENT_APP_VERSION, getInstalledAppInfo, type AppVersionConfig } from '@/services/updateService';
import { AdminDiagnosticsTab } from '@/components/admin/AdminDiagnosticsTab';
import { AdminUpdatesTab } from '@/components/admin/AdminUpdatesTab';
import { DeviceNotificationRows } from '@/components/system/DeviceNotificationRows';
import { SettingsRow } from '@/components/ui/SettingsRow';
import InAppUpdateModal from '@/components/system/InAppUpdateModal';
import { useAdminClaim } from '@/hooks/admin/useAdminClaim';

import { RESTORAN_CONTACT } from '@/constants/contact';

import { getApiUrl } from '@/lib/api';
import { clearTemporaryAppCaches } from '@/lib/appDiagnostics';
import { removeSecureItem } from '@/lib/preferences';
import { DiagnosticConsole } from '@/components/system/DiagnosticConsole';
import { onIdTokenChanged, signOut, type User } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { googleAuthErrorMessage, isGoogleLinked, isGooglePopupDismissed, linkCurrentUserWithGoogle } from '@/services/googleAuthService';
import {
  getPendingOrdersCount,
  rehydrateQueueFromNative,
} from '@/lib/pendingOrdersQueue';
import { PendingOrdersDialog } from '@/components/order/PendingOrdersDialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

function SettingsSection({
  id,
  title,
  children,
}: {
  id?: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="settings-section space-y-2">
      {title && (
        <h2 className="batik-header text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
          {title}
        </h2>
      )}
      <div className="settings-section-card bg-card border border-secondary/80 dark:border-foreground/10 rounded-2xl shadow-xs overflow-hidden">
        {children}
      </div>
    </section>
  );
}

export default function SettingsPage() {
  const { language, setLanguage, t } = useLanguage();
  const { theme, setTheme } = useTheme();
  const {
    notificationsEnabled,
    setNotificationsEnabled,
    developerMode,
    setDeveloperMode,
    keepAwakeEnabled,
    setKeepAwakeEnabled,
    statusBarHidden,
    setStatusBarHidden,
    isAdmin,
    adminToken,
    checkAdminStatus,
    customMainColor,
    setCustomMainColor,
    customFontSizePx,
    setCustomFontSizePx,
    hapticsEnabled,
    soundEffectsEnabled,
    setHapticsEnabled,
    setSoundEffectsEnabled,
    resetUiToDefault,
  } = useSettings();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { hasAdminBiometrics, isAvailable: adminBiometricsAvailable, removeBiometrics, checkBiometrics } = useAdminBiometric({ autoRehydrate: false });
  const customerBiometric = useCustomerBiometricEnrollment();
  const [adminEnrollOpen, setAdminEnrollOpen] = useState(false);
  const [customerEnrollOpen, setCustomerEnrollOpen] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [activeVersion, setActiveVersion] = useState(CURRENT_APP_VERSION);

  // Authentication state
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);
  const isAdminAccount = useAdminClaim(currentUser);
  const [googleLinked, setGoogleLinked] = useState(() => isGoogleLinked(auth.currentUser));
  const [googleLinking, setGoogleLinking] = useState(false);

  // Storage & Cache states
  const [cacheSizeStr, setCacheSizeStr] = useState<string>('Calculating...');
  const [clearingCache, setClearingCache] = useState(false);
  const [offlinePendingCount, setOfflinePendingCount] = useState<number>(() => getPendingOrdersCount());
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [pendingOrdersDialogOpen, setPendingOrdersDialogOpen] = useState(false);

  // Modals state
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [licensesModalOpen, setLicensesModalOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [signOutAllConfirmOpen, setSignOutAllConfirmOpen] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [deleteAccountModalOpen, setDeleteAccountModalOpen] = useState(false);
  const [adminProfileModalOpen, setAdminProfileModalOpen] = useState(false);

  // Admin sub-menu active tab state ('appearance' | 'updates' | 'diagnostics')
  const [adminSubTab, setAdminSubTab] = useState<'appearance' | 'updates' | 'diagnostics'>('appearance');
  const [previewUpdateConfig, setPreviewUpdateConfig] = useState<AppVersionConfig | null>(null);
  const [diagnosticOpen, setDiagnosticOpen] = useState(false);
  const [activeSettingsSection, setActiveSettingsSection] = useState('settings-account');

  const jumpToSettings = (id: string) => {
    setActiveSettingsSection(id);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  // Browser storage estimates are approximate and include IndexedDB / CacheStorage.
  // Do not misreport the length of a CacheStorage key as a fixed number of bytes.
  const calculateCacheSize = useCallback(async () => {
    try {
      const estimate = await navigator.storage?.estimate?.();
      if (typeof estimate?.usage === 'number') {
        setCacheSizeStr(`~ ${(estimate.usage / (1024 * 1024)).toFixed(1)} MB`);
      } else {
        setCacheSizeStr(language === 'bm' ? 'Tidak tersedia' : 'Unavailable');
      }
    } catch {
      setCacheSizeStr(language === 'bm' ? 'Tidak tersedia' : 'Unavailable');
    }
  }, [language]);

  useEffect(() => {
    // A provider can be linked without a sign-in state transition.
    const unsub = onIdTokenChanged(auth, (user) => {
      setCurrentUser(user);
      setOfflinePendingCount(getPendingOrdersCount());
      setGoogleLinked(isGoogleLinked(user));
    });
    calculateCacheSize();
    setOfflinePendingCount(getPendingOrdersCount());
    getInstalledAppInfo().then((info) => {
      if (info.version) {
        setActiveVersion(info.version);
      }
    });
    return () => unsub();
  }, [calculateCacheSize]);

  const handleLinkGoogle = async () => {
    if (googleLinking || googleLinked) return;
    setGoogleLinking(true);
    try {
      await linkCurrentUserWithGoogle();
      setGoogleLinked(true);
      toast({
        title: language === 'bm' ? 'Akaun Google Dihubungkan' : 'Google Account Connected',
        description: language === 'bm'
          ? 'Google kini menggunakan akaun Wawasan yang sama. Rekod sedia ada dikekalkan.'
          : 'Google now uses the same Wawasan account. Your existing records are kept.',
        variant: 'success',
      });
    } catch (error) {
      if (!isGooglePopupDismissed(error)) {
        toast({
          title: language === 'bm' ? 'Tidak Dapat Hubungkan Google' : 'Could Not Connect Google',
          description: googleAuthErrorMessage(error, language, 'link'),
          variant: 'error',
          duration: 7000,
        });
      }
    } finally {
      setGoogleLinking(false);
    }
  };

  // Clear disposable cached responses only. Do NOT erase localStorage or
  // sessionStorage: they contain drafts, queued offline orders and credentials.
  const handleClearCache = async () => {
    await triggerMediumImpact();
    setClearingCache(true);
    try {
      await clearTemporaryAppCaches();
      await calculateCacheSize();
      setOfflinePendingCount(getPendingOrdersCount());

      toast({
        title: language === 'bm' ? 'Cache Sementara Dibersihkan' : 'Temporary Cache Cleared',
        description: language === 'bm'
          ? 'Draf, pesanan luar talian dan sesi akaun anda dikekalkan.'
          : 'Drafts, offline orders and account sessions were preserved.',
        variant: 'success',
      });
    } catch {
      toast({
        title: language === 'bm' ? 'Gagal Membersihkan Cache' : 'Cache Clear Failed',
        description: language === 'bm' ? 'Sila cuba sebentar lagi.' : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setClearingCache(false);
    }
  };

  // Handle Manual Offline Sync
  const handleManualSync = async () => {
    await triggerLightImpact();
    setSyncingOffline(true);
    try {
      const refreshedQueue = await rehydrateQueueFromNative();
      const count = refreshedQueue.length;
      setOfflinePendingCount(count);
      if (count > 0) {
        setPendingOrdersDialogOpen(true);
      } else {
        toast({
          title: language === 'bm' ? 'Semua Data Terkini' : 'Already Up to Date',
          description: language === 'bm'
            ? 'Tiada pesanan luar talian yang menunggu.'
            : 'No pending offline orders found in queue.',
          variant: 'success',
        });
      }
    } catch {
      toast({
        title: language === 'bm' ? 'Ralat' : 'Error',
        description: language === 'bm'
          ? 'Gagal menyemak pesanan luar talian.'
          : 'Failed to check offline orders.',
        variant: 'error',
      });
    } finally {
      setSyncingOffline(false);
    }
  };

  // Handle Sign Out
  // Usage Analytics is its own stored choice, applied to Firebase Analytics at once.
  const [usageAnalytics, setUsageAnalytics] = useState(isAnalyticsEnabled);

  const hasCustomerAccount = Boolean(currentUser && !isAdmin &&
    currentUser.uid !== 'admin' && !isAdminAccount);

  const handleSignOutAll = async () => {
    await triggerMediumImpact();
    setSigningOutAll(true);
    try {
      const done = await signOutAllAdminDevices();
      if (!done) {
        toast({ title: t('admin_logout_all_failed'), variant: 'error' });
        return;
      }
      setSignOutAllConfirmOpen(false);
      await signOut(auth).catch(() => undefined);
      sessionStorage.removeItem('wawasan_session_started');
      toast({ title: t('admin_logout_all_done'), variant: 'success' });
    } finally {
      setSigningOutAll(false);
    }
  };

  const handleSignOut = async () => {
    await triggerMediumImpact();
    setSignOutConfirmOpen(false);
    try {
      // Clears the admin session everywhere (Preferences + localStorage + native widget token)
      // and keeps biometric enrolment so the next sign-in can use it.
      await clearAdminSession();
      await signOut(auth);
      sessionStorage.removeItem('wawasan_session_started');
      toast({
        title: language === 'bm' ? 'Log Keluar Berjaya' : 'Signed Out',
        description: language === 'bm' ? 'Anda telah dilog keluar.' : 'You have been signed out securely.',
        variant: 'success',
      });
    } catch {
      toast({
        title: language === 'bm' ? 'Ralat Log Keluar' : 'Sign Out Failed',
        description: language === 'bm' ? 'Gagal melog keluar. Cuba lagi.' : 'Could not sign out.',
        variant: 'error',
      });
    }
  };

  // Diagnostics states
  const [diagFirebase, setDiagFirebase] = useState<{ status: 'idle' | 'running' | 'pass' | 'fail'; message?: string; projectId?: string }>({ status: 'idle' });
  const [diagFcm, setDiagFcm] = useState<{ status: 'idle' | 'running' | 'pass' | 'fail'; message?: string }>({ status: 'idle' });
  const [diagCalendar, setDiagCalendar] = useState<{ status: 'idle' | 'running' | 'pass' | 'fail'; message?: string; calendarsReturned?: number }>({ status: 'idle' });
  const [diagEmail, setDiagEmail] = useState<{ status: 'idle' | 'running' | 'pass' | 'fail'; message?: string }>({ status: 'idle' });
  const [diagPdf, setDiagPdf] = useState<{ status: 'idle' | 'running' | 'pass' | 'fail'; message?: string }>({ status: 'idle' });
  const [diagImage, setDiagImage] = useState<{ status: 'idle' | 'running' | 'pass' | 'fail'; message?: string }>({ status: 'idle' });
  const [diagNative, setDiagNative] = useState<{
    status: 'idle' | 'running' | 'pass' | 'fail';
    details?: {
      isNative: boolean;
      platform: string;
      hasFilesystem: boolean;
      hasShare: boolean;
      userAgent?: string;
      deviceInfo?: Record<string, unknown>;
      deviceId?: Record<string, unknown>;
      batteryInfo?: Record<string, unknown>;
      error?: string;
    };
  }>({ status: 'idle' });

  const [diagTests, setDiagTests] = useState<{ id: string; status: 'idle' | 'running' | 'pass' | 'fail'; name: string }[]>([
    { id: 'combined_invoice', name: 'Combined Invoice Service', status: 'idle' },
    { id: 'consolidated_invoice', name: 'Consolidated Invoice Service', status: 'idle' },
    { id: 'db_latency', name: 'Cloud Firestore Ping', status: 'idle' },
    { id: 'auth_session', name: 'Admin Session Integrity', status: 'idle' }
  ]);

  const [testEmailAddress, setTestEmailAddress] = useState('');
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
  const [testPushTitle, setTestPushTitle] = useState('Ujian Notifikasi FCM / FCM Test Push');
  const [testPushBody, setTestPushBody] = useState('Notifikasi tolak berfungsi dengan cemerlang pada peranti anda!');
  const [isSendingTestPush, setIsSendingTestPush] = useState(false);

  const [erudaEnabled, setErudaEnabled] = useState(
    () => localStorage.getItem('wawasan_eruda_enabled') === 'true'
  );

  // F-AUTH-TOAST-DEDUP (audit 2026-09-02): runAllDiagnostics() fires several
  // admin-authenticated checks in parallel (Firebase, FCM, Calendar). If the
  // admin session is invalid, each of them independently calls
  // handleUnauthorized(), which used to show its own "Admin Session Expired"
  // toast every time — stacking 2-3 identical toasts on screen from a single
  // logical event. This ref debounces the toast (not the cleanup) so only
  // one shows per burst; a later, genuinely separate expiry (e.g. minutes
  // later, after a fresh login) will show the toast again as normal.
  const lastUnauthorizedToastAtRef = useRef(0);

  const authHeaders = (): HeadersInit => ({
    'Content-Type': 'application/json',
    ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
  });

  const handleUnauthorized = async (response: Response): Promise<boolean> => {
    if (response.status === 401) {
      await removeSecureItem('wawasan_admin_token');
      await checkAdminStatus();
      const now = Date.now();
      if (now - lastUnauthorizedToastAtRef.current > 3000) {
        lastUnauthorizedToastAtRef.current = now;
        toast({
          title: language === 'bm' ? 'Sesi Admin Tamat' : 'Admin Session Expired',
          description: language === 'bm' 
            ? 'Sesi pentadbir anda tidak sah atau telah tamat. Sila log masuk semula di Tab Admin.' 
            : 'Your admin session is invalid or has expired. Please log in again in the Admin Tab.',
          variant: 'error'
        });
      }
      return true;
    }
    return false;
  };

  const toggleEruda = async () => {
    const nextState = !erudaEnabled;
    setErudaEnabled(nextState);
    localStorage.setItem('wawasan_eruda_enabled', nextState ? 'true' : 'false');
    
    const erudaWin = window as unknown as { eruda?: { destroy: () => void } };
    
    if (nextState) {
      toast({
        title: "Developer Console Enabled",
        description: "Inspector console initialized.",
      });
      try {
        const fetchDesc = Object.getOwnPropertyDescriptor(window, 'fetch') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), 'fetch');
        const isFetchWritable = !fetchDesc || fetchDesc.writable || Boolean(fetchDesc.set);

        if (!isFetchWritable) {
          toast({
            title: "Unavailable in iFrame",
            description: "Open in a new window to inspect.",
            variant: "error"
          });
          return;
        }

        const erudaModule = await import('eruda');
        if (!document.getElementById('eruda') && !erudaWin.eruda) {
          erudaModule.default.init();
        }
      } catch (err) {
        console.error('Failed to load Eruda:', err);
        toast({
          title: "Console Load Failed",
          description: "Could not load eruda module.",
          variant: "error"
        });
      }
    } else {
      toast({
        title: "Console Disabled",
        description: "Inspector console closed.",
      });
      if (erudaWin.eruda) {
        try {
          erudaWin.eruda.destroy();
          erudaWin.eruda = undefined;
        } catch (e) {
          console.warn('Eruda destroy error:', e);
        }
      }
    }
  };

  const runFirebaseDiag = async () => {
    setDiagFirebase({ status: 'running' });
    try {
      const response = await fetch(getApiUrl('/api/diagnostics/firebase'), { headers: authHeaders() });
      if (await handleUnauthorized(response)) {
        setDiagFirebase({ 
          status: 'fail', 
          message: language === 'bm' ? 'Sesi pentadbir telah tamat' : 'Admin session expired' 
        });
        return;
      }
      const data = await response.json();
      if (response.ok) {
        setDiagFirebase({ 
          status: 'pass', 
          projectId: data.projectId,
          message: data.message || 'Connected successfully' 
        });
      } else {
        setDiagFirebase({ 
          status: 'fail', 
          message: data.message || data.error || 'Failed to connect to Firestore' 
        });
      }
    } catch (err: unknown) {
      setDiagFirebase({ status: 'fail', message: err instanceof Error ? err.message : 'Network connection failed' });
    }
  };

  const runFcmDiag = async () => {
    setDiagFcm({ status: 'running' });
    try {
      const response = await fetch(getApiUrl('/api/diagnostics/fcm'), { headers: authHeaders() });
      if (await handleUnauthorized(response)) {
        setDiagFcm({
          status: 'fail',
          message: language === 'bm' ? 'Sesi pentadbir telah tamat' : 'Admin session expired'
        });
        return;
      }
      const data = await response.json();
      if (response.ok && data.status === 'healthy') {
        setDiagFcm({
          status: 'pass',
          message: data.message || 'FCM messaging pipeline active (channels: order_status, new_orders)'
        });
      } else {
        setDiagFcm({
          status: 'fail',
          message: data.message || data.error || 'FCM service check failed'
        });
      }
    } catch (err: unknown) {
      setDiagFcm({ status: 'fail', message: err instanceof Error ? err.message : 'Network connection failed' });
    }
  };

  const runCalendarDiag = async () => {
    setDiagCalendar({ status: 'running' });
    try {
      const response = await fetch(getApiUrl('/api/diagnostics/calendar'), { headers: authHeaders() });
      if (await handleUnauthorized(response)) {
        setDiagCalendar({
          status: 'fail',
          message: language === 'bm' ? 'Sesi pentadbir telah tamat' : 'Admin session expired'
        });
        return;
      }
      const data = await response.json();
      if (response.ok && data.status === 'healthy') {
        setDiagCalendar({ 
          status: 'pass', 
          calendarsReturned: data.calendarsReturned,
          message: data.message 
        });
      } else {
        setDiagCalendar({ 
          status: 'fail', 
          message: data.message || data.error || `Status: ${data.status || response.status}` 
        });
      }
    } catch (err: unknown) {
      setDiagCalendar({ status: 'fail', message: err instanceof Error ? err.message : 'Network connection failed' });
    }
  };

  const runNativeDiag = async () => {
    setDiagNative({ status: 'running' });
    try {
      const isNative = Capacitor.isNativePlatform();
      const platform = Capacitor.getPlatform();
      const hasFilesystem = typeof Filesystem !== 'undefined';
      const hasShare = typeof Share !== 'undefined';

      let deviceInfo: Record<string, unknown> | undefined;
      let deviceId: Record<string, unknown> | undefined;
      let batteryInfo: Record<string, unknown> | undefined;

      try {
        deviceInfo = (await Device.getInfo()) as unknown as Record<string, unknown>;
        deviceId = (await Device.getId()) as unknown as Record<string, unknown>;
      } catch (e) {
        console.warn('Device info error:', e);
      }

      try {
        batteryInfo = (await Device.getBatteryInfo()) as unknown as Record<string, unknown>;
      } catch (e) {
        console.warn('Battery info error:', e);
      }

      setDiagNative({
        status: 'pass',
        details: {
          isNative,
          platform,
          hasFilesystem,
          hasShare,
          userAgent: navigator.userAgent,
          deviceInfo,
          deviceId,
          batteryInfo,
        }
      });
    } catch (err: unknown) {
      setDiagNative({
        status: 'fail',
        details: {
          isNative: false,
          platform: 'unknown',
          hasFilesystem: false,
          hasShare: false,
          error: err instanceof Error ? err.message : String(err),
        }
      });
    }
  };

  const runPdfDiag = async () => {
    setDiagPdf({ status: 'running' });
    try {
      const response = await fetch(getApiUrl('/api/diagnostics/pdf'), { headers: authHeaders() });
      if (await handleUnauthorized(response)) {
        setDiagPdf({ status: 'fail', message: language === 'bm' ? 'Sesi pentadbir telah tamat' : 'Admin session expired' });
        return;
      }
      const result = await response.json();
      setDiagPdf(response.ok && result.status === 'healthy'
        ? { status: 'pass', message: result.message || 'Server PDF engine available' }
        : { status: 'fail', message: result.message || result.error || 'Server PDF diagnostic failed' });
    } catch (err: unknown) {
      setDiagPdf({ status: 'fail', message: err instanceof Error ? err.message : 'PDF diagnostic unavailable' });
    }
  };

  const runImageDiag = async () => {
    setDiagImage({ status: 'running' });
    try {
      // Check a real same-origin image asset. Do not claim that proxy repair
      // or third-party anti-hotlink services were tested by this check.
      const response = await fetch(getAssetUrl('/assets/brand/wawasan_logo.png'), { cache: 'no-store' });
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.startsWith('image/')) {
        throw new Error(`Image asset returned HTTP ${response.status} (${contentType || 'no content type'})`);
      }
      setDiagImage({ status: 'pass', message: 'Local brand image loaded successfully.' });
    } catch (err: unknown) {
      setDiagImage({ status: 'fail', message: err instanceof Error ? err.message : 'Image asset unavailable' });
    }
  };

  const runSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmailAddress) {
      toast({
        title: 'Email Required',
        description: 'Please enter a recipient email address',
        variant: 'error'
      });
      return;
    }

    setIsSendingTestEmail(true);
    setDiagEmail({ status: 'running' });
    try {
      const response = await fetch(getApiUrl('/api/diagnostics/email'), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ testEmail: testEmailAddress })
      });

      if (await handleUnauthorized(response)) {
        setDiagEmail({
          status: 'fail',
          message: language === 'bm' ? 'Sesi pentadbir telah tamat' : 'Admin session expired'
        });
        return;
      }

      if (response.ok) {
        const data = await response.json();
        setDiagEmail({ status: 'pass', message: `Email sent (ID: ${data.messageId})` });
        toast({
          title: 'Email Dispatched',
          description: 'Test email delivered successfully.',
          variant: 'success'
        });
      } else {
        const data = await response.json();
        setDiagEmail({ status: 'fail', message: data.error || 'SMTP delivery failed' });
        toast({
          title: 'Email Failed',
          description: data.error || 'SMTP delivery failed',
          variant: 'error'
        });
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Network error';
      setDiagEmail({ status: 'fail', message: errorMsg });
      toast({
        title: 'Network Error',
        description: errorMsg,
        variant: 'error'
      });
    } finally {
      setIsSendingTestEmail(false);
    }
  };

  const runSendTestPush = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSendingTestPush(true);
    try {
      const response = await fetch(getApiUrl('/api/admin/send-test-push'), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          target: 'topic',
          topic: 'new_orders',
          title: testPushTitle,
          body: testPushBody
        })
      });

      if (await handleUnauthorized(response)) {
        return;
      }

      if (response.ok) {
        toast({
          title: 'FCM Push Dispatched',
          description: "Test notification broadcasted to topic 'new_orders'.",
          variant: 'success'
        });
      } else {
        const data = await response.json();
        toast({
          title: 'FCM Push Failed',
          description: data.error || 'Failed to dispatch push notification',
          variant: 'error'
        });
      }
    } catch (err: unknown) {
      toast({
        title: 'Network Error',
        description: err instanceof Error ? err.message : 'Push dispatch failed',
        variant: 'error'
      });
    } finally {
      setIsSendingTestPush(false);
    }
  };

  const runAllDiagnostics = () => {
    runFirebaseDiag();
    runFcmDiag();
    runCalendarDiag();
    runNativeDiag();
    runPdfDiag();
    runImageDiag();
  };

  const handleCheckForUpdates = async () => {
    await triggerMediumImpact();
    setCheckingUpdates(true);

    const onResult = ({ hasUpdate, error, config }: any) => {
      setCheckingUpdates(false);
      if (error) {
        toast({
          title: language === 'bm' ? 'Ralat Semakan' : 'Check Failed',
          description: language === 'bm' 
            ? 'Gagal menyemak kemaskini terkini.' 
            : 'Could not check for updates.',
          variant: 'error',
        });
        return;
      }

      if (hasUpdate && config) {
        toast({
          title: language === 'bm' ? 'Kemaskini Tersedia' : 'Update Available',
          description: `v${config.latestVersion} ${language === 'bm' ? 'sedia dimuat turun.' : 'is ready to download.'}`,
          variant: 'success',
        });
      } else {
        toast({
          title: language === 'bm' ? 'Aplikasi Terkini' : 'Up to Date',
          description: `v${activeVersion} ${language === 'bm' ? 'adalah versi terkini.' : 'is the latest version.'}`,
          variant: 'success',
        });
      }
    };

    window.dispatchEvent(new CustomEvent('app:check-updates-manually', {
      detail: { onResult }
    }));
  };

  const handleLanguageChange = async (lang: 'en' | 'bm') => {
    await triggerLightImpact();
    setLanguage(lang);
  };

  const handleToggleNotifications = async (checked: boolean) => {
    await triggerLightImpact();
    setNotificationsEnabled(checked);
  };

  const handleToggleDeveloper = async (checked: boolean) => {
    await triggerLightImpact();
    setDeveloperMode(checked);
  };

  const handleToggleKeepAwake = async (checked: boolean) => {
    await triggerLightImpact();
    setKeepAwakeEnabled(checked);
  };

  const handleToggleStatusBarHidden = async (checked: boolean) => {
    await triggerLightImpact();
    setStatusBarHidden(checked);
  };

  return (
    <ErrorBoundary>
      <CustomerPageLayout className="customer-settings-page relative">
        <CustomerPageHeader
          title={language === 'bm' ? 'Tetapan' : 'Settings'}
          subtitle={language === 'bm' ? 'Pilihan aplikasi anda' : 'Make the app yours'}
          actions={[
            { label: language === 'bm' ? 'Akaun anda' : 'Your account', onSelect: () => jumpToSettings('settings-account') },
            { label: language === 'bm' ? 'Soalan lazim' : 'Frequently asked questions', onSelect: () => setFaqModalOpen(true) },
            { label: language === 'bm' ? 'Halaman utama' : 'Home', onSelect: () => navigate(getCustomerHomePath(Capacitor.isNativePlatform(), Boolean(currentUser))) },
          ]}
        />

        <div className="customer-content customer-settings-content">
          <nav aria-label={language === 'bm' ? 'Pergi ke bahagian tetapan' : 'Jump to settings section'} className="customer-settings-tabs">
            {[
              { id: 'settings-account', label: language === 'bm' ? 'Akaun' : 'Account' },
              { id: 'settings-appearance', label: language === 'bm' ? 'Paparan' : 'Appearance' },
              { id: 'settings-notifications', label: language === 'bm' ? 'Notifikasi' : 'Notifications' },
              { id: 'settings-support', label: language === 'bm' ? 'Sokongan' : 'Support' },
            ].map(({ id, label }) => (
              <button key={id} type="button" onClick={() => jumpToSettings(id)} aria-current={activeSettingsSection === id ? 'true' : undefined}>
                {label}
              </button>
            ))}
          </nav>

          {/* SECTION 1: ACCOUNT & SECURITY */}
          <SettingsSection id="settings-account" title={language === 'bm' ? 'Akaun & Keselamatan' : 'Account & Security'}>
            {isAdmin || currentUser?.uid === 'admin' || isAdminAccount ? (
              <>
                <div className="p-4 sm:p-5 flex items-center justify-between gap-3 border-b border-secondary/70 dark:border-foreground/5 bg-stone-50/50 dark:bg-white/[0.02]">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center font-bold font-display text-base shrink-0">
                      W
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-deep-forest dark:text-foreground truncate">
                        {language === 'bm' ? 'Pentadbir Wawasan' : 'Wawasan Administrator'}
                      </p>
                      <p className="text-xs text-muted-foreground truncate font-mono">
                        {currentUser?.email || RESTORAN_CONTACT.email}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    {language === 'bm' ? 'Aktif' : 'Active'}
                  </span>
                </div>

                <SettingsRow
                  icon={UserCircle}
                  iconBg="bg-amber-500/10"
                  iconColor="text-amber-600 dark:text-amber-400"
                  title={language === 'bm' ? 'Maklumat Profil Pentadbir' : 'Admin Profile Info'}
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await triggerLightImpact();
                        setAdminProfileModalOpen(true);
                      }}
                      className="h-8 px-3 text-xs font-bold text-foreground hover:text-deep-forest dark:hover:text-foreground flex items-center gap-1 rounded-xl"
                    >
                      <span>{language === 'bm' ? 'Lihat' : 'View'}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                    </Button>
                  }
                />

                <SettingsRow
                  icon={Fingerprint}
                  iconBg="bg-emerald-500/10"
                  iconColor="text-emerald-600 dark:text-emerald-400"
                  title={language === 'bm' ? 'Keselamatan Biometrik Admin' : 'Admin Biometric Security'}
                  action={
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground font-medium">
                        {hasAdminBiometrics ? (language === 'bm' ? 'Aktif' : 'Enabled') : (language === 'bm' ? 'Sediakan' : 'Set Up')}
                      </span>
                      <Switch
                        aria-label={language === 'bm' ? 'Keselamatan Biometrik Admin' : 'Admin Biometric Security'}
                        checked={hasAdminBiometrics}
                        onCheckedChange={async (checked) => {
                          await triggerLightImpact();
                          if (!checked) {
                            await removeBiometrics();
                            toast({
                              title: language === 'bm' ? 'Biometrik Dinyahaktifkan' : 'Biometrics Disabled',
                              description: language === 'bm' ? 'Kredensial biometrik dipadam dari peranti.' : 'Biometric credentials removed from device.',
                              variant: 'success',
                            });
                          } else {
                            if (!adminBiometricsAvailable) {
                              toast({
                                title: language === 'bm' ? 'Biometrik Tidak Tersedia' : 'Biometrics Unavailable',
                                description: language === 'bm'
                                  ? 'Peranti ini tiada cap jari / Face ID yang didaftarkan, atau anda berada dalam pelayar web.'
                                  : 'This device has no enrolled fingerprint / Face ID, or you are in a web browser.',
                                variant: 'warning',
                              });
                              return;
                            }
                            setAdminEnrollOpen(true);
                          }
                        }}
                      />
                    </div>
                  }
                />

                <SettingsRow
                  icon={Smartphone}
                  iconBg="bg-rose-500/10"
                  iconColor="text-rose-600 dark:text-rose-400"
                  title={t('admin_logout_all')}
                  description={t('admin_logout_all_desc')}
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await triggerLightImpact();
                        setSignOutAllConfirmOpen(true);
                      }}
                      className="h-8 px-3 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded-xl"
                    >
                      {t('admin_logout_all_button')}
                    </Button>
                  }
                />

                <SettingsRow
                  icon={LogOut}
                  iconBg="bg-rose-500/10"
                  iconColor="text-rose-600 dark:text-rose-400"
                  title={language === 'bm' ? 'Log Keluar Sesi Pentadbir' : 'Sign Out Admin Session'}
                  isLast={true}
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await triggerLightImpact();
                        setSignOutConfirmOpen(true);
                      }}
                      className="h-8 px-3 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded-xl"
                    >
                      {language === 'bm' ? 'Keluar' : 'Sign Out'}
                    </Button>
                  }
                />
              </>
            ) : currentUser ? (
              <>
                <div className="p-4 sm:p-5 flex items-center justify-between gap-3 border-b border-secondary/70 dark:border-foreground/5 bg-stone-50/50 dark:bg-white/[0.02]">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center font-bold font-display text-base shrink-0">
                      {currentUser.email?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-deep-forest dark:text-foreground truncate">
                        {currentUser.displayName || (language === 'bm' ? 'Pengguna' : 'User')}
                      </p>
                      <p className="text-xs text-muted-foreground truncate font-mono">
                        {currentUser.email}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    {language === 'bm' ? 'Aktif' : 'Active'}
                  </span>
                </div>

                <SettingsRow
                  icon={UserCircle}
                  iconBg="bg-amber-500/10"
                  iconColor="text-amber-600 dark:text-amber-400"
                  title={t('customer_profile_and_locations')}
                  description={t('customer_manage_profile_details')}
                  action={
                    <Button type="button" variant="ghost" size="sm" aria-label={t('customer_profile_and_locations')}
                      onClick={() => navigate('/profile?tab=profile')}>
                      {t('customer_open')} <ChevronRight className="size-4" aria-hidden="true" />
                    </Button>
                  }
                />
                {(
                  <SettingsRow
                    icon={ShieldCheck}
                    iconBg="bg-blue-500/10"
                    iconColor="text-blue-600 dark:text-blue-400"
                    title={language === 'bm' ? 'Akaun Google' : 'Google Account'}
                    description={googleLinked
                      ? (language === 'bm' ? 'Google boleh digunakan untuk log masuk ke akaun Wawasan yang sama.' : 'Google can sign in to the same Wawasan account.')
                      : (language === 'bm' ? 'Log masuk dengan Google. Akaun dan rekod tempahan anda kekal.' : 'Sign in with Google. Your account and order records stay the same.')}
                    action={googleLinked ? (
                      <span className="inline-flex min-h-11 max-w-full items-center gap-2 text-xs font-semibold text-deep-forest dark:text-foreground" role="status">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34A853]" aria-hidden="true" />
                        <span className="text-left">{language === 'bm' ? 'Akaun Google Telah Dihubungkan' : 'Google Account Connected'}</span>
                      </span>
                    ) : (
                      <GoogleAuthButton
                        compact
                        label={language === 'bm' ? 'Hubungkan ke Akaun Google' : 'Connect to Google'}
                        busy={googleLinking}
                        onClick={handleLinkGoogle}
                      />
                    )}
                  />
                )}

                <SettingsRow
                  icon={Fingerprint}
                  iconBg="bg-emerald-500/10"
                  iconColor="text-emerald-600 dark:text-emerald-400"
                  title={language === 'bm' ? 'Log masuk biometrik pada peranti ini' : 'Biometric sign-in on this device'}
                  action={
                    <div className="flex items-center gap-2">
                      <Switch
                        aria-label={language === 'bm' ? 'Log masuk biometrik pada peranti ini' : 'Biometric sign-in on this device'}
                        checked={customerBiometric.enabled}
                        onCheckedChange={async (checked) => {
                          await triggerLightImpact();
                          if (checked) {
                            if (!customerBiometric.available) {
                              toast({
                                title: language === 'bm' ? 'Biometrik Tidak Tersedia' : 'Biometrics Unavailable',
                                description: language === 'bm'
                                  ? 'Peranti ini tiada cap jari / Face ID yang didaftarkan, atau anda berada dalam pelayar web.'
                                  : 'This device has no enrolled fingerprint / Face ID, or you are in a web browser.',
                                variant: 'warning',
                              });
                              return;
                            }
                            setCustomerEnrollOpen(true);
                            return;
                          }
                          const removed = await customerBiometric.disable();
                          toast({
                            title: removed
                              ? (language === 'bm' ? 'Biometrik Dinyahaktifkan' : 'Biometrics Disabled')
                              : (language === 'bm' ? 'Gagal Menyahaktifkan' : 'Could not disable'),
                            description: removed
                              ? (language === 'bm' ? 'Kredensial biometrik dipadam daripada peranti ini.' : 'Biometric credentials removed from this device.')
                              : (language === 'bm' ? 'Sila cuba lagi.' : 'Please try again.'),
                            variant: removed ? 'success' : 'error',
                          });
                        }}
                      />
                    </div>
                  }
                />

                <SettingsRow
                  icon={LogOut}
                  iconBg="bg-rose-500/10"
                  iconColor="text-rose-600 dark:text-rose-400"
                  title={language === 'bm' ? 'Log Keluar' : 'Sign Out'}
                  isLast={true}
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await triggerLightImpact();
                        setSignOutConfirmOpen(true);
                      }}
                      className="h-8 px-3 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded-xl"
                    >
                      {language === 'bm' ? 'Keluar' : 'Sign Out'}
                    </Button>
                  }
                />
              </>
            ) : (
                <div className="settings-row flex items-center gap-3">
                  <UserCircle className="h-8 w-8 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="settings-row-title font-semibold">{language === 'bm' ? 'Semuanya dalam satu akaun' : 'Everything in one account'}</p>
                    <p className="settings-row-description mt-1">{language === 'bm' ? 'Profil dan tempahan lebih mudah diurus.' : 'Manage your profile and orders in one place.'}</p>
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label={language === 'bm' ? 'Log masuk' : 'Sign in'} onClick={() => navigate('/login')}>
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </Button>
                </div>
            )}
          </SettingsSection>

          {/* SECTION 4: PREFERENCES */}
          <SettingsSection id="settings-appearance" title={language === 'bm' ? 'Pilihan Paparan' : 'Preferences'}>
            {/* Language Selector */}
            <SettingsRow
              icon={Globe}
              iconBg="bg-blue-500/10"
              iconColor="text-blue-600 dark:text-blue-400"
              title={language === 'bm' ? 'Bahasa' : 'Language'}
              action={
                <SegmentedControl
                  aria-label={language === 'bm' ? 'Bahasa' : 'Language'}
                  value={language}
                  onValueChange={(val) => handleLanguageChange(val as 'en' | 'bm')}
                >
                  <SegmentedControlItem value="en">
                    English
                  </SegmentedControlItem>
                  <SegmentedControlItem value="bm">
                    Melayu
                  </SegmentedControlItem>
                </SegmentedControl>
              }
            />

            {/* Theme Mode */}
            <SettingsRow
              icon={Palette}
              iconBg="bg-amber-500/10"
              iconColor="text-amber-600 dark:text-amber-400"
              title={language === 'bm' ? 'Tema Warna' : 'Appearance'}
              action={
                <SegmentedControl
                  aria-label={language === 'bm' ? 'Tema warna' : 'Appearance'}
                  value={theme}
                  onValueChange={async (val) => {
                    await triggerLightImpact();
                    setTheme(val as 'light' | 'dark');
                  }}
                >
                  <SegmentedControlItem
                    value="light"
                    className="flex items-center gap-1.5"
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-600" />
                    <span>{language === 'bm' ? 'Siang' : 'Light'}</span>
                  </SegmentedControlItem>
                  <SegmentedControlItem
                    value="dark"
                    className="flex items-center gap-1.5"
                  >
                    <Moon className="w-3.5 h-3.5 text-amber-300" />
                    <span>{language === 'bm' ? 'Malam' : 'Dark'}</span>
                  </SegmentedControlItem>
                </SegmentedControl>
              }
            />

            {/* Text Sizing Slider */}
            <SettingsRow
              icon={Type}
              iconBg="bg-emerald-500/10"
              iconColor="text-emerald-600 dark:text-emerald-400"
              title={language === 'bm' ? 'Saiz Tulisan' : 'Text Size'}
              isLast={true}
              action={
                <div className="flex items-center gap-2.5 w-36 sm:w-44">
                  <input
                    type="range"
                    min={12}
                    max={20}
                    step={1}
                    value={customFontSizePx}
                    onChange={async (e) => {
                      const newSize = Number(e.target.value);
                      setCustomFontSizePx(newSize);
                    }}
                    className="w-full h-1.5 bg-secondary rounded-lg appearance-none cursor-pointer accent-emerald-600 dark:accent-emerald-400"
                    aria-label={language === 'bm' ? 'Saiz Tulisan' : 'Text Size'}
                  />
                  <span className="font-mono text-xs text-muted-foreground shrink-0 w-8 text-right font-medium">
                    {customFontSizePx}px
                  </span>
                </div>
              }
            />
          </SettingsSection>

          {/* SECTION 5: NOTIFICATIONS */}
          <SettingsSection id="settings-notifications" title={language === 'bm' ? 'Pemberitahuan' : 'Notifications'}>
            <SettingsRow
              icon={Bell}
              iconBg="bg-rose-500/10"
              iconColor="text-rose-600 dark:text-rose-400"
              title={language === 'bm' ? 'Notifikasi pada peranti ini' : 'Notifications on this device'}
              action={
                <Switch
                  checked={notificationsEnabled}
                  onCheckedChange={handleToggleNotifications}
                  aria-label={language === 'bm' ? 'Notifikasi pada peranti ini' : 'Notifications on this device'}
                />
              }
            />
            {hasCustomerAccount && (
              <SettingsRow
                icon={Bell}
                iconBg="bg-amber-500/10"
                iconColor="text-amber-600 dark:text-amber-400"
                title={t('customer_account_notifications')}
                description={t('customer_account_notifications_description')}
                action={
                  <Button type="button" variant="ghost" size="sm" aria-label={t('customer_account_notifications')}
                    onClick={() => navigate('/profile?tab=preferences')}>
                    {t('customer_open')} <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                }
              />
            )}
            <DeviceNotificationRows />
          </SettingsSection>


          {/* SECTION 2: PRIVACY & DATA */}
          <SettingsSection title={language === 'bm' ? 'Privasi & Data' : 'Privacy & Data'}>
            <SettingsRow
              icon={ShieldCheck}
              iconBg="bg-blue-500/10"
              iconColor="text-blue-600 dark:text-blue-400"
              title={language === 'bm' ? 'Analitik Penggunaan' : 'Usage Analytics'}
              isLast={true}
              action={
                <Switch
                  checked={usageAnalytics}
                  aria-label={language === 'bm' ? 'Analitik Penggunaan' : 'Usage Analytics'}
                  onCheckedChange={async (checked) => {
                    await triggerLightImpact();
                    setUsageAnalytics(checked);
                    await setAnalyticsEnabled(checked);
                  }}
                />
              }
            />
          </SettingsSection>

          {/* SECTION 3: SUPPORT */}
          <SettingsSection id="settings-support" title={language === 'bm' ? 'Sokongan' : 'Support'}>
            <SettingsRow
              icon={HelpCircle}
              iconBg="bg-amber-500/10"
              iconColor="text-amber-600 dark:text-amber-400"
              title={language === 'bm' ? 'Soalan Lazim (FAQ)' : 'FAQ'}
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs font-bold text-foreground"
                  onClick={() => setFaqModalOpen(true)}
                >
                  {language === 'bm' ? 'Buka' : 'Open'}
                </Button>
              }
            />
            <SettingsRow
              icon={Smartphone}
              iconBg="bg-emerald-500/10"
              iconColor="text-emerald-600 dark:text-emerald-400"
              title={language === 'bm' ? 'Hubungi Kami' : 'Contact Support'}
              isLast={true}
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs font-bold text-foreground"
                  onClick={() => {
                     window.open(`https://wa.me/${RESTORAN_CONTACT.whatsappRaw}`, '_blank', 'noopener,noreferrer');
                  }}
                >
                  {language === 'bm' ? 'WhatsApp' : 'WhatsApp'}
                </Button>
              }
            />
          </SettingsSection>

          <details className="settings-advanced">
            <summary>{language === 'bm' ? 'Tetapan lanjutan' : 'Advanced settings'}</summary>
            <p className="settings-advanced-description">{language === 'bm' ? 'Sentuhan, bunyi, paparan peranti dan storan.' : 'Touch feedback, audio, device display and storage.'}</p>
            <div className="settings-advanced-content">
          {/* SECTION 6: HAPTICS & AUDIO */}
          <SettingsSection title={language === 'bm' ? 'Maklum Balas Sentuhan & Bunyi' : 'Haptics & Audio'}>
            <SettingsRow
              icon={Vibrate}
              iconBg="bg-teal-500/10"
              iconColor="text-teal-600 dark:text-teal-400"
              title={language === 'bm' ? 'Getaran Maklum Balas (Haptic)' : 'Haptic Feedback'}
              action={
                <Switch
                  checked={hapticsEnabled}
                  onCheckedChange={async (checked) => {
                    setHapticsEnabled(checked);
                    if (checked) {
                      await triggerMediumImpact();
                    }
                  }}
                  aria-label={language === 'bm' ? 'Getaran Maklum Balas (Haptic)' : 'Haptic Feedback'}
                />
              }
            />

            <SettingsRow
              icon={Volume2}
              iconBg="bg-violet-500/10"
              iconColor="text-violet-600 dark:text-violet-400"
              title={language === 'bm' ? 'Kesan Bunyi Sentuhan Mechanical "Thock"' : 'Mechanical "Thock" Touch Sounds'}
              isLast={true}
              action={
                <div className="flex items-center gap-2">
                  {soundEffectsEnabled && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => playClickSound('force', 'thock')}
                      className="px-2.5 py-1 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/20 text-violet-700 dark:text-violet-300 font-bold text-xs transition-colors flex items-center gap-1 focus-visible:ring-2 focus-visible:ring-violet-500 h-auto"
                      title={language === 'bm' ? 'Uji Bunyi Thock' : 'Test Thock Sound'}
                      aria-label={language === 'bm' ? 'Uji Bunyi Thock Mekanikal' : 'Test Mechanical Thock Sound'}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{language === 'bm' ? 'Uji Thock' : 'Test Thock'}</span>
                    </Button>
                  )}
                  <Switch
                    checked={soundEffectsEnabled}
                    onCheckedChange={(checked) => {
                      setSoundEffectsEnabled(checked);
                      if (checked) {
                        playClickSound('force', 'thock');
                      }
                      triggerLightImpact();
                    }}
                    aria-label={language === 'bm' ? 'Kesan Bunyi Sentuhan Mechanical "Thock"' : 'Mechanical "Thock" Touch Sounds'}
                  />
                </div>
              }
            />
          </SettingsSection>

          {/* SECTION 7: DEVICE & DISPLAY */}
          <SettingsSection title={language === 'bm' ? 'Peranti & Paparan' : 'Device & Display'}>
            <SettingsRow
              icon={Smartphone}
              iconBg="bg-purple-500/10"
              iconColor="text-purple-600 dark:text-purple-400"
              title={language === 'bm' ? 'Kekalkan Skrin Aktif' : 'Keep Screen Awake'}
              action={
                <Switch
                  checked={keepAwakeEnabled}
                  onCheckedChange={handleToggleKeepAwake}
                  aria-label={language === 'bm' ? 'Kekalkan Skrin Aktif' : 'Keep Screen Awake'}
                />
              }
            />

            <SettingsRow
              icon={Maximize2}
              iconBg="bg-teal-500/10"
              iconColor="text-teal-600 dark:text-teal-400"
              title={language === 'bm' ? 'Mod Skrin Penuh (Imersif)' : 'Immersive Fullscreen'}
              isLast
              action={
                <Switch
                  checked={statusBarHidden}
                  onCheckedChange={handleToggleStatusBarHidden}
                  aria-label={language === 'bm' ? 'Mod Skrin Penuh (Imersif)' : 'Immersive Fullscreen'}
                />
              }
            />

          </SettingsSection>

          {/* SECTION 8: STORAGE & CACHE MANAGEMENT */}
          <SettingsSection title={language === 'bm' ? 'Storan & Cache' : 'Storage & Cache'}>
            <SettingsRow
              icon={Database}
              iconBg="bg-cyan-500/10"
              iconColor="text-cyan-600 dark:text-cyan-400"
              title={language === 'bm' ? 'Anggaran Storan Aplikasi' : 'Estimated App Storage'}
              action={
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-muted-foreground">
                    {cacheSizeStr}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleClearCache}
                    disabled={clearingCache}
                    className="h-8 px-2.5 text-xs font-semibold rounded-xl border-secondary dark:border-foreground/10 hover:bg-card dark:hover:bg-secondary text-foreground flex items-center gap-1"
                  >
                    <Trash2 className={`w-3 h-3 ${clearingCache ? 'animate-spin' : ''}`} />
                    <span>{language === 'bm' ? 'Kosongkan' : 'Clear'}</span>
                  </Button>
                </div>
              }
            />

            <SettingsRow
              icon={Cloud}
              iconBg="bg-sky-500/10"
              iconColor="text-sky-600 dark:text-sky-400"
              title={language === 'bm' ? 'Penyegerakan Luar Talian' : 'Offline Orders Sync'}
              isLast={true}
              action={
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {offlinePendingCount > 0
                      ? `${offlinePendingCount} ${language === 'bm' ? 'menunggu' : 'pending'}`
                      : (language === 'bm' ? 'Terkini' : 'Synced')}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleManualSync}
                    disabled={syncingOffline}
                    className="h-8 px-2.5 text-xs font-semibold rounded-xl border-secondary dark:border-foreground/10 hover:bg-card dark:hover:bg-secondary text-foreground flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingOffline ? 'animate-spin' : ''}`} />
                    <span>{language === 'bm' ? 'Segerak' : 'Sync'}</span>
                  </Button>
                </div>
              }
            />
          </SettingsSection>

            </div>
          </details>

          {/* SECTION 9: LEGAL & PRIVACY */}
          <SettingsSection title={language === 'bm' ? 'Perundangan & Privasi' : 'Legal & Privacy'}>
            <SettingsRow
              icon={ShieldCheck}
              iconBg="bg-emerald-500/10"
              iconColor="text-emerald-600 dark:text-emerald-400"
              title={language === 'bm' ? 'Dasar Privasi (PDPA 2010)' : 'Privacy Policy'}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await triggerLightImpact();
                    setPrivacyModalOpen(true);
                  }}
                  className="h-8 px-3 text-xs font-bold text-foreground hover:text-deep-forest dark:hover:text-foreground flex items-center gap-1 rounded-xl"
                >
                  <span>{language === 'bm' ? 'Lihat' : 'View'}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                </Button>
              }
            />

            <SettingsRow
              icon={FileText}
              iconBg="bg-indigo-500/10"
              iconColor="text-indigo-600 dark:text-indigo-400"
              title={language === 'bm' ? 'Terma & Syarat Perkhidmatan' : 'Terms of Service'}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await triggerLightImpact();
                    setTermsModalOpen(true);
                  }}
                  className="h-8 px-3 text-xs font-bold text-foreground hover:text-deep-forest dark:hover:text-foreground flex items-center gap-1 rounded-xl"
                >
                  <span>{language === 'bm' ? 'Lihat' : 'View'}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                </Button>
              }
            />

            <SettingsRow
              icon={Code2}
              iconBg="bg-muted-foreground/10"
              iconColor="text-muted-foreground"
              title={language === 'bm' ? 'Lesen Sumber Terbuka' : 'Open-Source Licenses'}
              isLast={true}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await triggerLightImpact();
                    setLicensesModalOpen(true);
                  }}
                  className="h-8 px-3 text-xs font-bold text-foreground hover:text-deep-forest dark:hover:text-foreground flex items-center gap-1 rounded-xl"
                >
                  <span>{language === 'bm' ? 'Lihat' : 'View'}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                </Button>
              }
            />
          </SettingsSection>

          {/* Irreversible actions sit last, apart from everyday account controls. */}
          {hasCustomerAccount && (
            <SettingsSection id="settings-danger" title={language === 'bm' ? 'Zon Bahaya' : 'Danger Zone'}>
              <SettingsRow
                icon={Trash2}
                iconBg="bg-[var(--color-danger-soft)]"
                iconColor="text-[var(--ui-danger)]"
                title={language === 'bm' ? 'Padam Akaun & Data' : 'Delete Account & Data'}
                description={
                  language === 'bm'
                    ? 'Padam profil, nota peribadi dan akaun log masuk secara kekal.'
                    : 'Permanently delete your profile, personal notes and login account.'
                }
                isLast={true}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="compact"
                    onClick={async () => {
                      await triggerLightImpact();
                      setDeleteAccountModalOpen(true);
                    }}
                    className="rounded-xl text-xs font-bold border-[var(--ui-danger)]/60 !bg-[var(--ui-paper)] !text-[var(--ui-danger-text)] dark:!bg-[var(--ui-surface)] hover:!bg-[var(--ui-paper)] dark:hover:!bg-[var(--ui-surface)] hover:border-[var(--ui-danger)] shadow-none transition-colors"
                  >
                    {language === 'bm' ? 'Padam Akaun' : 'Delete Account'}
                  </Button>
                }
              />
            </SettingsSection>
          )}

          {isAdmin && (
            <>
              {/* SECTION 10: SYSTEM & DIAGNOSTICS */}
              <SettingsSection title={language === 'bm' ? 'Sistem & Diagnostik' : 'System & Tools'}>
                <SettingsRow
                  icon={Cpu}
                  iconBg="bg-indigo-500/10"
                  iconColor="text-indigo-600 dark:text-indigo-400"
                  title={language === 'bm' ? 'Mod Pembangun' : 'Developer Mode'}
                  action={
                    <Switch
                      checked={developerMode}
                      onCheckedChange={handleToggleDeveloper}
                      aria-label={language === 'bm' ? 'Mod Pembangun' : 'Developer Mode'}
                    />
                  }
                />

                <SettingsRow
                  icon={Terminal}
                  iconBg="bg-muted-foreground/10"
                  iconColor="text-muted-foreground"
                  title={language === 'bm' ? 'Konsol Diagnostik' : 'Diagnostics Console'}
                  isLast={true}
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await triggerLightImpact();
                        setDiagnosticOpen(true);
                      }}
                      className="h-8 px-3 text-xs font-bold text-foreground hover:text-deep-forest dark:hover:text-foreground flex items-center gap-1 rounded-xl"
                    >
                      <span>{language === 'bm' ? 'Buka' : 'Open'}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                    </Button>
                  }
                />
              </SettingsSection>
            </>
          )}

          {/* ADMIN MANAGEMENT CARD (If Logged In) */}
          {(isAdmin || currentUser?.uid === 'admin' || isAdminAccount) && (
            <div className="border border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/10 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <Shield className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-deep-forest dark:text-foreground">
                      {language === 'bm' ? 'Kawalan Pentadbir' : 'Admin Controls'}
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      {language === 'bm' ? 'Penyesuaian UI & Diagnostik' : 'UI Customization & Diagnostics'}
                    </span>
                  </div>
                </div>

                {/* Sub Tab Segmented Control */}
                <SegmentedControl
                  value={adminSubTab}
                  onValueChange={async (val) => {
                    await triggerLightImpact();
                    setAdminSubTab(val as 'appearance' | 'updates' | 'diagnostics');
                  }}
                  size="sm"
                >
                  <SegmentedControlItem value="appearance">
                    <Palette className="w-3.5 h-3.5 inline mr-1" />
                    UI
                  </SegmentedControlItem>
                  <SegmentedControlItem value="updates">
                    <Radio className="w-3.5 h-3.5 inline mr-1" />
                    Updates
                  </SegmentedControlItem>
                  <SegmentedControlItem value="diagnostics">
                    <Terminal className="w-3.5 h-3.5 inline mr-1" />
                    Diag
                  </SegmentedControlItem>
                </SegmentedControl>
              </div>

              {/* Tab Content 1: Appearance Customizer */}
              {adminSubTab === 'appearance' && (
                <div className="space-y-4 pt-2 border-t border-amber-500/20">
                  {/* Theme Accent Color */}
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold text-deep-forest dark:text-foreground flex items-center gap-1.5">
                      <Paintbrush className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      {language === 'bm' ? 'Warna Aksen' : 'Accent Color'}
                    </span>
                    <div className="flex items-center -mr-2.5">
                      {[
                        { name: 'Tangerine / Vermilion', role: 'orange', hex: 'var(--ui-orange)' },
                        { name: 'Sunshine / Amber', role: 'yellow', hex: 'var(--ui-yellow)' },
                        { name: 'Pandan / Emerald', role: 'green', hex: 'var(--ui-green)' },
                      ].map((preset) => (
                        <ColorSwatch
                          key={preset.hex}
                          value={preset.hex}
                          title={preset.name}
                          selected={customMainColor === preset.role}
                          onSelect={async () => {
                            await triggerLightImpact();
                            setCustomMainColor(preset.role);
                          }}
                        />
                      ))}

                    </div>
                  </div>

                  {/* Reset Defaults */}
                  <div className="flex justify-end pt-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await triggerMediumImpact();
                        await resetUiToDefault();
                        toast({
                          title: language === 'bm' ? 'Tetapan Diset Semula' : 'Reset Complete',
                          description: language === 'bm' ? 'Warna dan saiz telah kembali ke asal.' : 'Theme parameters restored to default.',
                          variant: 'success'
                        });
                      }}
                      className="text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline flex items-center gap-1 p-0 h-auto"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {language === 'bm' ? 'Seta Semula' : 'Reset to Default'}
                    </Button>
                  </div>
                </div>
              )}

              {/* Tab Content 2: In-App Updates */}
              {adminSubTab === 'updates' && (
                <div className="pt-2 border-t border-amber-500/20">
                  <AdminUpdatesTab
                    adminToken={adminToken}
                    onPreviewModal={(config) => setPreviewUpdateConfig(config)}
                  />
                </div>
              )}

              {/* Tab Content 3: System Diagnostics */}
              {adminSubTab === 'diagnostics' && (
                <div className="pt-2 border-t border-amber-500/20">
                  <AdminDiagnosticsTab
                    queueAuthHeaders={authHeaders}
                    onQueueUnauthorized={handleUnauthorized}
                    diagFirebase={diagFirebase}
                    diagFcm={diagFcm}
                    diagCalendar={diagCalendar}
                    diagPdf={diagPdf}
                    diagImage={diagImage}
                    diagNative={diagNative}
                    diagEmail={diagEmail}
                    diagTests={diagTests}
                    testEmailAddress={testEmailAddress}
                    isSendingTestEmail={isSendingTestEmail}
                    testPushTitle={testPushTitle}
                    testPushBody={testPushBody}
                    isSendingTestPush={isSendingTestPush}
                    erudaEnabled={erudaEnabled}
                    runAllDiagnostics={runAllDiagnostics}
                    runFirebaseDiag={runFirebaseDiag}
                    runFcmDiag={runFcmDiag}
                    runCalendarDiag={runCalendarDiag}
                    runPdfDiag={runPdfDiag}
                    runImageDiag={runImageDiag}
                    runNativeDiag={runNativeDiag}
                    runSendTestEmail={runSendTestEmail}
                    runSendTestPush={runSendTestPush}
                    toggleEruda={toggleEruda}
                    setTestEmailAddress={setTestEmailAddress}
                    setTestPushTitle={setTestPushTitle}
                    setTestPushBody={setTestPushBody}
                    setDiagTests={setDiagTests}
                  />
                </div>
              )}
            </div>
          )}


          {/* SECTION 9: APP INFO & VERSION */}
          <div className="settings-app-info pt-2 pb-6 flex flex-col items-center justify-center text-center space-y-3">
            <div className="settings-app-info-brand w-12 h-12 rounded-2xl bg-card border border-secondary/80 dark:border-foreground/10 shadow-2xs flex items-center justify-center p-2.5">
              <BrandLogo variant="mark" alt="Wawasan Logo" className="w-full h-full" />
            </div>

            <div>
              <p className="settings-app-info-name text-sm font-bold text-deep-forest dark:text-foreground">
                Restoran Wawasan Pak Usop
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                v{activeVersion}
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCheckForUpdates}
              disabled={checkingUpdates}
              className="h-8 rounded-xl px-3.5 text-xs font-semibold text-foreground border-secondary dark:border-foreground/10 hover:bg-card dark:hover:bg-secondary flex items-center gap-1.5 shadow-2xs"
            >
              <RefreshCw className={`w-3 h-3 ${checkingUpdates ? 'animate-spin' : ''}`} />
              {checkingUpdates
                ? (language === 'bm' ? 'Menyemak...' : 'Checking...')
                : (language === 'bm' ? 'Semak Kemaskini' : 'Check for Updates')}
            </Button>

          </div>
        </div>

        {/* DIALOG 1: PRIVACY POLICY */}
        <Dialog open={privacyModalOpen} onOpenChange={setPrivacyModalOpen}>
          <DialogContent className="max-h-[85vh] flex flex-col overflow-hidden sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {language === 'bm' ? 'Dasar Privasi' : 'Privacy Policy'}
              </DialogTitle>
              <DialogDescription>
                {language === 'bm'
                  ? 'Pematuhan Akta Perlindungan Data Peribadi 2010 (PDPA) Malaysia'
                  : 'Personal Data Protection Act 2010 (PDPA) Compliance'}
              </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 space-y-4 text-xs sm:text-sm text-foreground leading-relaxed py-2">
              <div className="space-y-1.5">
                <h4 className="font-bold text-deep-forest dark:text-foreground text-sm">
                  {language === 'bm' ? '1. Maklumat Yang Dikumpul' : '1. Information We Collect'}
                </h4>
                <p>
                  {language === 'bm'
                    ? 'Restoran Wawasan mengumpul maklumat yang anda berikan secara sukarela semasa membuat pesanan katering, termasuk nama penuh, nombor telefon WhatsApp, alamat penghantaran/lokasi majlis, tarikh acara, dan pilihan menu makanan.'
                    : 'Restoran Wawasan collects information you voluntarily provide when requesting catering quotes or placing orders, including full name, WhatsApp phone number, delivery/event venue address, event date, and menu preferences.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-deep-forest dark:text-foreground text-sm">
                  {language === 'bm' ? '2. Tujuan Penggunaan Data' : '2. How We Use Your Data'}
                </h4>
                <p>
                  {language === 'bm'
                    ? 'Maklumat anda digunakan untuk penyediaan sebut harga, pengesahan jadual katering, penjanaan invois PDF rasmi, penghantaran makanan ke lokasi majlis, komunikasi status pesanan, dan penambahbaikan aplikasi seperti di Seksyen 5.'
                    : 'Your information is used to generate quotation proposals, schedule catering logistics, create official PDF invoices, arrange on-time food delivery to your venue, send order status updates, and improve the app as described in Section 5.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-deep-forest dark:text-foreground text-sm">
                  {language === 'bm' ? '3. Keselamatan & Perlindungan' : '3. Security & Non-Disclosure'}
                </h4>
                <p>
                  {language === 'bm'
                    ? 'Kami TIDAK AKAN menjual, menyewa, atau berkongsi data peribadi anda kepada mana-mana pihak ketiga bagi tujuan pemasaran. Semua penghantaran data disulitkan menggunakan standard industri SSL/TLS.'
                    : 'We NEVER sell, rent, or disclose your personal data to third parties for marketing. All data transmissions are encrypted using industry-standard SSL/TLS protocols.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-deep-forest dark:text-foreground text-sm">
                  {language === 'bm' ? '4. Hak Pemadaman & Akses' : '4. Your Rights & Data Erasure'}
                </h4>
                <p>
                  {language === 'bm'
                    ? 'Anda berhak untuk menyemak, mengemas kini, atau meminta pemadaman sepenuhnya rekod profil anda pada bila-bila masa melalui tetapan akaun aplikasi atau menghubungi pengurusan Restoran Wawasan.'
                    : 'You have the right to review, update, or request permanent deletion of your profile and cached data at any time via the in-app account settings or by contacting our management team.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-deep-forest dark:text-foreground text-sm">
                  {language === 'bm' ? '5. Analitik Penggunaan & Laporan Ralat' : '5. Usage Analytics & Error Reports'}
                </h4>
                <p>
                  {language === 'bm'
                    ? 'Untuk menambah baik aplikasi, kami menggunakan Google Firebase Analytics bagi merekod cara aplikasi digunakan, seperti skrin yang dibuka, langkah borang tempahan yang dilalui, serta nombor rujukan dan jumlah tempahan yang dihantar, bersama maklumat asas peranti. Rekod ini dikaitkan dengan ID akaun anda, tetapi tidak mengandungi nama, nombor telefon atau alamat anda. Anda boleh mematikannya pada bila-bila masa melalui Tetapan → Analitik Penggunaan. Selepas dimatikan, tiada lagi data penggunaan dihantar dari peranti tersebut. Laporan ralat teknikal (Firebase Crashlytics) dihantar apabila aplikasi mengalami masalah, supaya kami dapat membaikinya.'
                    : 'To improve the app, we use Google Firebase Analytics to record how the app is used, such as screens opened, booking-form steps completed, and the reference number and total of submitted bookings, together with basic device information. These records are linked to your account ID but do not contain your name, phone number or address. You can switch this off at any time in Settings → Usage Analytics. Once it is off, no further usage data is sent from that device. Technical error reports (Firebase Crashlytics) are sent when the app runs into a problem, so we can fix it.'}
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                onClick={() => setPrivacyModalOpen(false)}
                className="w-full sm:w-auto font-bold bg-[var(--color-sunshine-cta)] text-[color:var(--color-sunshine-cta-fg)] hover:brightness-105 rounded-xl text-xs h-9"
              >
                {language === 'bm' ? 'Faham & Tutup' : 'Understood'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* DIALOG 2: TERMS OF SERVICE */}
        <Dialog open={termsModalOpen} onOpenChange={setTermsModalOpen}>
          <DialogContent className="max-h-[85vh] flex flex-col overflow-hidden sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                {language === 'bm' ? 'Terma & Syarat Perkhidmatan' : 'Terms of Service'}
              </DialogTitle>
              <DialogDescription>
                {language === 'bm'
                  ? 'Garis panduan pesanan dan perkhidmatan katering Restoran Wawasan'
                  : 'Catering orders, booking guidelines, and service agreements'}
              </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 space-y-4 text-xs sm:text-sm text-foreground leading-relaxed py-2">
              {WAWASAN_TERMS.map((term, index) => (
                <div key={term.en} className="space-y-1.5">
                  <h4 className="font-bold text-deep-forest dark:text-foreground text-sm">
                    {index + 1}. {language === 'bm' ? term.bm : term.en}
                  </h4>
                  <p>{language === 'bm' ? term.bodyBm : term.bodyEn}</p>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button
                type="button"
                onClick={() => setTermsModalOpen(false)}
                className="w-full sm:w-auto font-bold bg-[var(--color-sunshine-cta)] text-[color:var(--color-sunshine-cta-fg)] hover:brightness-105 rounded-xl text-xs h-9"
              >
                {language === 'bm' ? 'Tutup' : 'Close'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* DIALOG 3: OPEN SOURCE LICENSES */}
        <Dialog open={licensesModalOpen} onOpenChange={setLicensesModalOpen}>
          <DialogContent className="max-h-[85vh] flex flex-col overflow-hidden sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Code2 className="w-5 h-5 text-muted-foreground" />
                {language === 'bm' ? 'Lesen Sumber Terbuka' : 'Open-Source Licenses'}
              </DialogTitle>
              <DialogDescription>
                {language === 'bm'
                  ? 'Aplikasi ini dibina dengan bangga menggunakan komponen perisian sumber terbuka berikut:'
                  : 'This application is proudly built with the following open-source software libraries:'}
              </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 space-y-3 text-xs text-foreground py-2">
              {[
                { name: 'React 19 & React DOM', license: 'MIT License', desc: 'The library for web and native user interfaces' },
                { name: 'Capacitor Core & Plugins', license: 'MIT License', desc: 'Cross-platform native mobile runtime' },
                { name: 'Tailwind CSS', license: 'MIT License', desc: 'A utility-first CSS framework for rapid UI styling' },
                { name: 'Lucide React', license: 'ISC License', desc: 'Beautiful & consistent icon library' },
                { name: 'Firebase JavaScript SDK', license: 'Apache License 2.0', desc: 'Realtime database, authentication & cloud persistence' },
                { name: 'Radix UI Primitives', license: 'MIT License', desc: 'Accessible, unstyled UI component primitives' },
                { name: 'Motion', license: 'MIT License', desc: 'Production-ready motion and animation library for React' },
                { name: 'Vite', license: 'MIT License', desc: 'Next-generation frontend build tooling' },
              ].map((item, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-card dark:bg-secondary/80 border border-secondary/60 dark:border-foreground/5 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-deep-forest dark:text-foreground text-xs">{item.name}</p>
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-secondary text-foreground">
                      {item.license}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button
                type="button"
                onClick={() => setLicensesModalOpen(false)}
                className="w-full sm:w-auto font-bold bg-[var(--color-sunshine-cta)] text-[color:var(--color-sunshine-cta-fg)] hover:brightness-105 rounded-xl text-xs h-9"
              >
                {language === 'bm' ? 'Tutup' : 'Close'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {/* DIALOG 4: FAQ (SOALAN LAZIM) */}
        <Dialog open={faqModalOpen} onOpenChange={setFaqModalOpen}>
          <DialogContent className="max-h-[85vh] flex flex-col overflow-hidden sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                {language === 'bm' ? 'Soalan Lazim (FAQ)' : 'Frequently Asked Questions'}
              </DialogTitle>
              <DialogDescription>
                {language === 'bm'
                  ? 'Jawapan pantas untuk soalan biasa mengenai Restoran Wawasan.'
                  : 'Quick answers to common questions about Restoran Wawasan.'}
              </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 space-y-4 text-xs sm:text-sm text-foreground leading-relaxed py-2">
              {WAWASAN_FAQ.map((faq, i) => (
                <div key={i} className="space-y-1.5 p-3 rounded-xl bg-card dark:bg-secondary/50 border border-secondary/50 dark:border-foreground/5">
                  <h4 className="font-bold text-deep-forest dark:text-foreground">{language === 'bm' ? faq.bm : faq.en}</h4>
                  <p className="text-muted-foreground">{language === 'bm' ? faq.bodyBm : faq.bodyEn}</p>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button
                type="button"
                onClick={() => setFaqModalOpen(false)}
                className="w-full sm:w-auto font-bold bg-[var(--color-sunshine-cta)] text-[color:var(--color-sunshine-cta-fg)] hover:brightness-105 rounded-xl text-xs h-9"
              >
                {language === 'bm' ? 'Tutup' : 'Close'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* DIALOG 5: SIGN OUT CONFIRMATION */}
        <BiometricEnrollDialog
          open={adminEnrollOpen}
          onOpenChange={setAdminEnrollOpen}
          role="admin"
          onEnabled={() => {
            void checkBiometrics();
            toast({
              title: language === 'bm' ? 'Biometrik Diaktifkan' : 'Biometrics Enabled',
              description: language === 'bm' ? 'Panel admin kini dibuka dengan cap jari / Face ID.' : 'The admin panel now unlocks with fingerprint / Face ID.',
              variant: 'success',
            });
          }}
        />
        <BiometricEnrollDialog
          open={customerEnrollOpen}
          onOpenChange={setCustomerEnrollOpen}
          role="customer"
          onEnabled={() => {
            void customerBiometric.refresh();
            toast({
              title: language === 'bm' ? 'Biometrik Diaktifkan' : 'Biometrics Enabled',
              description: language === 'bm' ? 'Lain kali, log masuk dengan cap jari / Face ID.' : 'Next time, sign in with your fingerprint / Face ID.',
              variant: 'success',
            });
          }}
        />

        <Dialog open={signOutConfirmOpen} onOpenChange={setSignOutConfirmOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <LogOut className="w-5 h-5" />
                {language === 'bm' ? 'Sahkan Log Keluar' : 'Confirm Sign Out'}
              </DialogTitle>
              <DialogDescription>
                {language === 'bm'
                  ? 'Adakah anda pasti mahu log keluar daripada sesi aktif ini?'
                  : 'Are you sure you want to sign out of your current session?'}
              </DialogDescription>
            </DialogHeader>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSignOutConfirmOpen(false)}
                className="rounded-xl text-xs font-semibold"
              >
                {language === 'bm' ? 'Batal' : 'Cancel'}
              </Button>
              <Button
                type="button"
                onClick={handleSignOut}
                className="rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700"
              >
                {language === 'bm' ? 'Ya, Log Keluar' : 'Yes, Sign Out'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={signOutAllConfirmOpen} onOpenChange={(open) => { if (!signingOutAll) setSignOutAllConfirmOpen(open); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                <Smartphone className="w-5 h-5" />
                {t('admin_logout_all_confirm_title')}
              </DialogTitle>
              <DialogDescription>{t('admin_logout_all_confirm_body')}</DialogDescription>
            </DialogHeader>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                disabled={signingOutAll}
                onClick={() => setSignOutAllConfirmOpen(false)}
                className="rounded-xl text-xs font-semibold"
              >
                {language === 'bm' ? 'Batal' : 'Cancel'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={signingOutAll}
                onClick={handleSignOutAll}
                className="rounded-xl text-xs font-bold"
              >
                {t('admin_logout_all_confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* DIALOG 6: DELETE ACCOUNT & DATA REQUEST */}
        <DeleteAccountDialog
          open={deleteAccountModalOpen}
          onOpenChange={setDeleteAccountModalOpen}
          userEmail={currentUser?.email ?? ''}
          providerIds={currentUser?.providerData?.map((p) => p.providerId)}
          isAdminSession={isAdmin || currentUser?.uid === 'admin' || isAdminAccount}
          onCleanupLocalCache={async () => {
            await calculateCacheSize();
            setOfflinePendingCount(getPendingOrdersCount());
            await customerBiometric.refresh();
          }}
        />

        {/* DIALOG 7: ADMIN PROFILE INFO */}
        <Dialog open={adminProfileModalOpen} onOpenChange={setAdminProfileModalOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-deep-forest dark:text-foreground">
                <UserCircle className="w-5 h-5 text-amber-500" />
                {language === 'bm' ? 'Maklumat Profil Pentadbir' : 'Admin Profile Info'}
              </DialogTitle>
              <DialogDescription>
                {language === 'bm'
                  ? 'Butiran akaun dan kebenaran pentadbir sistem Restoran Wawasan.'
                  : 'System administrator account details and permissions.'}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs sm:text-sm">
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold font-display text-lg shrink-0">
                  W
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-deep-forest dark:text-foreground text-sm">
                    {language === 'bm' ? 'Pentadbir Wawasan' : 'Wawasan Administrator'}
                  </p>
                  <p className="text-xs text-muted-foreground font-mono truncate">
                    {currentUser?.email || RESTORAN_CONTACT.email}
                  </p>
                </div>
              </div>

              <div className="space-y-2 rounded-xl bg-muted/40 p-3 border border-stone/10">
                <div className="flex justify-between py-1 border-b border-stone/10">
                  <span className="text-muted-foreground">{language === 'bm' ? 'Peranan Sistem' : 'System Role'}:</span>
                  <span className="font-bold text-deep-forest dark:text-foreground">{language === 'bm' ? 'Pentadbir Utama' : 'Super Administrator'}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-stone/10">
                  <span className="text-muted-foreground">{language === 'bm' ? 'Status Akaun' : 'Account Status'}:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">{language === 'bm' ? 'Aktif (Disahkan)' : 'Active (Verified)'}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-stone/10">
                  <span className="text-muted-foreground">{language === 'bm' ? 'Log Masuk Pantas' : 'Biometric Auth'}:</span>
                  <span className="font-bold text-deep-forest dark:text-foreground">{hasAdminBiometrics ? (language === 'bm' ? 'Didayakan' : 'Enabled') : (language === 'bm' ? 'Tidak Didayakan' : 'Disabled')}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-muted-foreground">{language === 'bm' ? 'Kebenaran' : 'Permissions'}:</span>
                  <span className="font-bold text-deep-forest dark:text-foreground">{language === 'bm' ? 'Penuh (Catering, Menu, Invois)' : 'Full (Orders, Menu, Invoices)'}</span>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAdminProfileModalOpen(false)}
                className="rounded-xl text-xs font-semibold"
              >
                {language === 'bm' ? 'Tutup' : 'Close'}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setAdminProfileModalOpen(false);
                  navigate('/admin');
                }}
                className="rounded-xl text-xs font-bold bg-[var(--color-sunshine-cta)] text-[color:var(--color-sunshine-cta-fg)] hover:bg-[var(--color-sunshine-cta)]/90"
              >
                {language === 'bm' ? 'Buka Konsol Pentadbir' : 'Open Admin Console'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Live Update Preview Modal */}
        {previewUpdateConfig && (
          <InAppUpdateModal
            isOpen={Boolean(previewUpdateConfig)}
            config={previewUpdateConfig}
            isForceUpdate={previewUpdateConfig.forceUpdate}
            onDismiss={() => setPreviewUpdateConfig(null)}
          />
        )}

        {/* Diagnostic Console */}
        <DiagnosticConsole
          isOpen={diagnosticOpen}
          onClose={() => setDiagnosticOpen(false)}
        />

        {/* Pending Offline Orders Review & Confirmation Modal */}
        <PendingOrdersDialog
          open={pendingOrdersDialogOpen}
          onOpenChange={(open) => {
            setPendingOrdersDialogOpen(open);
            setOfflinePendingCount(getPendingOrdersCount());
          }}
        />
      </CustomerPageLayout>
    </ErrorBoundary>
  );
}
