import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { Calendar, CalendarDays, Ellipsis, FileText, Home, House, Settings, User, Utensils, type LucideIcon } from 'lucide-react';
import { auth } from '@/firebaseConfig';
import { useLanguage } from '@/context/LanguageContext';
import { getCustomerHomePath, getCustomerNavId, type AdminNavId, type CustomerNavId } from '@/lib/appEntryRoutes';

export interface CustomerNavItem { id: CustomerNavId | AdminNavId; icon: LucideIcon; label: string; path: string }

function hasAdminSession() {
  try {
    return localStorage.getItem('wawasan_admin_token') !== null || auth.currentUser?.uid === 'admin';
  } catch {
    return false;
  }
}

/**
 * The single list of primary destinations on pages outside the admin panel. The APK bottom tab bar
 * and the web top navigation both render it, so the two never disagree. An admin gets the panel's
 * own four destinations, so no page turns them into a customer.
 */
export function useCustomerNavigation() {
  const { t } = useLanguage();
  const location = useLocation();
  const [signedIn, setSignedIn] = useState(() => Boolean(auth.currentUser));
  const [isAdmin, setIsAdmin] = useState(hasAdminSession);

  useEffect(() => {
    const checkAdmin = () => setIsAdmin(hasAdminSession());
    checkAdmin();
    const unsubscribe = onAuthStateChanged(auth, user => {
      setSignedIn(Boolean(user));
      checkAdmin();
    });
    window.addEventListener('admin:login-state-change', checkAdmin);
    window.addEventListener('storage', checkAdmin);
    return () => {
      unsubscribe();
      window.removeEventListener('admin:login-state-change', checkAdmin);
      window.removeEventListener('storage', checkAdmin);
    };
  }, []);

  const items = useMemo<CustomerNavItem[]>(() => isAdmin ? [
    { id: 'today', icon: House, label: t('admin_today'), path: '/admin' },
    { id: 'orders', icon: FileText, label: t('admin_orders'), path: '/admin?view=orders' },
    { id: 'schedule', icon: CalendarDays, label: t('admin_schedule'), path: '/admin?view=schedule' },
    { id: 'more', icon: Ellipsis, label: t('admin_more'), path: '/admin?view=more' },
  ] : [
    { id: 'home', icon: Home, label: t('nav_home'), path: getCustomerHomePath(Capacitor.isNativePlatform(), signedIn) },
    { id: 'order', icon: Utensils, label: t('nav_order'), path: '/order' },
    { id: 'profile', icon: User, label: t('nav_profile'), path: '/profile' },
    { id: 'calendar', icon: Calendar, label: t('nav_calendar'), path: '/calendar' },
    { id: 'settings', icon: Settings, label: t('nav_settings'), path: '/settings' },
  ], [isAdmin, signedIn, t]);

  const currentId = useMemo(() => getCustomerNavId(location.pathname, isAdmin), [location.pathname, isAdmin]);
  return { items, currentId, isAdmin };
}

/** Warm a destination's route chunk on hover, focus or touch. */
export function prefetchCustomerRoute(path: string) {
  try {
    if (path.startsWith('/admin')) void import('../../pages/AdminPage').catch(() => {});
    else if (path.includes('order')) void import('../../pages/OrderPage').catch(() => {});
    else if (path.includes('calendar')) void import('../../pages/CalendarPage').catch(() => {});
    else if (path.includes('profile')) void import('../../pages/ProfilePage').catch(() => {});
    else if (path.includes('settings')) void import('../../pages/SettingsPage').catch(() => {});
    else if (path === '/app') void import('../../pages/CustomerDashboard').catch(() => {});
  } catch {
    // Best-effort prefetch.
  }
}
