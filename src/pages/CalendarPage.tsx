import { fetchCalendarEndpoint } from '@/lib/calendarApi';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { db, auth } from '@/firebaseConfig';
import { getCustomerBookingPath } from '@/lib/appEntryRoutes';
import { useLanguage } from '@/context/LanguageContext';
import { getApiUrl } from '@/lib/api';
import { sortOrdersByCreatedAt } from '@/lib/orderTimestamp';
import { mergeCalendarOrders } from '@/lib/calendarOrderVisibility';
import { triggerLightImpact, triggerMediumImpact } from '@/lib/haptics';
import { useRegisterPullToRefresh } from '@/hooks/ui/usePullToRefresh';
import { 
  Calendar as CalendarIcon, 
  ChevronLeft, 
  ChevronRight, 
  Clock, 
  Plus, 
  Trash2, 
  X, 
  FileText, 
  User as UserIcon, 
  Shield, 
  MapPin, 
  UtensilsCrossed, 
  Coffee,
  Sun,
  CheckCircle2,
  Sparkles,
  Check,
  FileSpreadsheet,
  Copy,
  Share2,
  ExternalLink,
  CalendarPlus,
  Eye
} from 'lucide-react';
import { CalendarEventCard } from '@/components/calendar/CalendarEventCard';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/Toast';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  getDay, 
  isSameDay, 
  isToday,
  isWeekend,
  parseISO
} from 'date-fns';
import { ms, enUS } from 'date-fns/locale';
import { getMalaysiaHolidayInfo } from '@/constants/malaysiaHolidays';
import { getEarliestBookingSlot } from '@/lib/dateUtils';
import { orderPlace } from '@/lib/orderCharges';
import { isRestrictedBookingDay, MIN_RESTRICTED_DAY_PAX } from '@/lib/bookingPolicy';
import { cn, toJSDate } from '@/lib/utils';
import { ErrorBoundary } from '@/components/system/ErrorBoundary';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { CustomerPageHeader } from '@/components/layout/CustomerPageHeader';
import CustomerPageLayout from '@/components/layout/CustomerPageLayout';
import './customer-calendar-profile.css';
import AuthModal from '@/components/auth/AuthModal';
import { hasPositiveOrderPricing } from '@/lib/adminKpiStats';
import { billingConfirmation } from '@/lib/adminConfirmations';
import { orderBillingMode } from '@/lib/billingMode';
import { getOrderStatus } from '@/lib/orderStatus';
import { showConfirm } from '@/lib/nativeService';
import type { Order } from '@/types';

const cateringBanner = '/assets/ui/catering_banner.jpg';

interface CalendarNote {
  id: string;
  date: string;
  userId: string;
  userName: string;
  note: string;
  updatedAt: string;
}

export default function CalendarPage() {
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const dateLocale = language === 'bm' ? ms : enUS;
  const reduceMotion = useReducedMotion();

  const [currentDate, setCurrentDate] = useState(new Date());
  const [monthDirection, setMonthDirection] = useState(0);
  const [publicOrders, setPublicOrders] = useState<Order[]>([]);
  const [authorizedOrders, setAuthorizedOrders] = useState<{ scope: string; items: Order[] } | null>(null);
  const [calendarNotes, setCalendarNotes] = useState<CalendarNote[]>([]);
  const [aggregatedSessions, setAggregatedSessions] = useState<Record<string, {
    breakfast: { count: number; pax: number };
    lunch: { count: number; pax: number };
    hi_tea: { count: number; pax: number };
  }>>({});
  const [calendarDataLoading, setCalendarDataLoading] = useState(true);
  const [calendarDataError, setCalendarDataError] = useState(false);
  const [calendarRefresh, setCalendarRefresh] = useState(0);
  const calendarRefreshResolversRef = useRef<(() => void)[]>([]);
  const refreshCalendar = useCallback((): Promise<void> => {
    return new Promise<void>((resolve) => {
      calendarRefreshResolversRef.current.push(resolve);
      setCalendarRefresh((prev) => prev + 1);
    });
  }, []);
  useRegisterPullToRefresh(refreshCalendar);
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Active Selected Day
  const [selectedDay, setSelectedDay] = useState<Date | null>(new Date());
  const agendaHeading = useRef<HTMLHeadingElement | null>(null);
  const eventDialogTrigger = useRef<HTMLElement | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [quickActionEvent, setQuickActionEvent] = useState<Order | null>(null);
  const { toast } = useToast();
  const [noteText, setNoteText] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  // Translation helper
  const tl = (en: string, bm: string) => (language === 'bm' ? bm : en);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  const isAdmin = currentUser?.uid === 'admin' || localStorage.getItem('wawasan_admin_token') !== null;

  const calendarMonth = format(currentDate, 'yyyy-MM');
  // Include adjacent grid cells, but do not download the entire booking history.
  const calendarRangeStart = format(startOfMonth(subMonths(currentDate, 1)), 'yyyy-MM-dd');
  const calendarRangeEnd = format(endOfMonth(addMonths(currentDate, 1)), 'yyyy-MM-dd');
  const loadNotesFromApi = useCallback(async (signal?: AbortSignal) => {
    if (!isAdmin && !currentUser) return;
    const token = isAdmin
      ? localStorage.getItem('wawasan_admin_token') || (await currentUser?.getIdToken())
      : await currentUser!.getIdToken();
    if (!token || signal?.aborted) return;
    try {
      const response = await fetch(getApiUrl(`/api/calendar-notes?month=${calendarMonth}`), {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (!result.success || !Array.isArray(result.notes)) throw new Error('Unexpected note response');
      if (!signal?.aborted) setCalendarNotes(result.notes);
    } catch (error) {
      if (!signal?.aborted) console.warn('Calendar note API fallback unavailable:', error);
    }
  }, [calendarMonth, currentUser, isAdmin]);
  const authorizedScope = isAdmin ? 'admin' : currentUser?.uid ?? null;
  const ownOrders = authorizedScope && authorizedOrders?.scope === authorizedScope ? authorizedOrders.items : null;
  // Profile can open records from its userId stream. Calendar also reads legacy uid
  // records and public placeholders, which still lead to the general booking list.
  const memberBookingPath = (id?: string) => {
    const booking = !isAdmin && currentUser && id && ownOrders?.find(order =>
      order.id === id && order.userId === currentUser.uid &&
      (import.meta.env.VITE_FIRESTORE_ORDER_VISIBILITY_READY === 'true' ? order.deletedByUser === false : !order.deletedByUser)
    );
    return getCustomerBookingPath(booking ? id : undefined);
  };
  const orders = useMemo(() => {
    // Admin stream is authoritative after its first snapshot. Members and guests
    // retain public (PII-stripped) events; only owned records gain extra details.
    if (isAdmin && ownOrders) return ownOrders;
    return mergeCalendarOrders(publicOrders, ownOrders ?? []);
  }, [isAdmin, ownOrders, publicOrders]);

  // 1. Fetch public workload aggregates; individual records come from the authorized stream.
  useEffect(() => {
    const controller = new AbortController();
    const pendingResolvers = calendarRefreshResolversRef.current;
    setCalendarDataLoading(true);
    setCalendarDataError(false);
    const fetchCalendarData = async () => {
      try {
        const data = await fetchCalendarEndpoint<{
          success: boolean; sessions: typeof aggregatedSessions; orders: Order[];
        }>(getApiUrl('/api/calendar-data?'+ new URLSearchParams({ from: calendarRangeStart, to: calendarRangeEnd }).toString()), controller.signal);
        if (!data.success || !data.sessions || !Array.isArray(data.orders)) throw new Error('Calendar response is incomplete');
        if (controller.signal.aborted) return;
        setAggregatedSessions(data.sessions);
        setPublicOrders(data.orders);
        setCalendarDataError(false);
      } catch (err: any) {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        console.warn('Public calendar data unavailable; available records retained:', err);
        setCalendarDataError(true);
      } finally {
        if (!controller.signal.aborted) setCalendarDataLoading(false);
        const resolvers = pendingResolvers.splice(0);
        resolvers.forEach((resolve) => resolve());
      }
    };
    fetchCalendarData();

    return () => {
      controller.abort();
      const resolvers = pendingResolvers.splice(0);
      resolvers.forEach((resolve) => resolve());
    };
  }, [calendarRefresh, calendarRangeStart, calendarRangeEnd]);

  // 2. Real-time direct Firestore bindings
  useEffect(() => {
    setAuthorizedOrders(null);
    const notesController = new AbortController();
    let unsubscribeOrders1 = () => {};
    let unsubscribeOrders2 = () => {};
    let unsubscribeNotes = () => {};

    if (isAdmin) {
      const ordersCol = collection(db, 'orders');
      // Avoid query-level orderBy/limit so documents missing createdAt remain eligible.
      const qOrders = query(ordersCol);
      unsubscribeOrders1 = onSnapshot(qOrders, (snapshot) => {
        const list: Order[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Order;
          // Match the server calendar endpoint: soft-deleted orders must not reappear.
          if (data.deletedByAdmin) return;
          list.push({ ...data, id: docSnap.id });
        });
        // Calendar events are selected by event date, not creation recency; do not drop older orders here.
        setAuthorizedOrders({ scope: 'admin', items: sortOrdersByCreatedAt(list, 'desc') });
      }, (err) => {
        console.warn("Order stream permission note:", err);
      });

      const notesCol = collection(db, 'calendar_notes');
      unsubscribeNotes = onSnapshot(notesCol, (snapshot) => {
        const list: CalendarNote[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as any;
          list.push({ ...data, id: docSnap.id });
        });
        setCalendarNotes(list);
      }, (err) => {
        console.warn("Notes stream permission note:", err);
        void loadNotesFromApi(notesController.signal);
      });
    } else if (currentUser) {
      const ordersCol = collection(db, 'orders');
      const q1 = query(ordersCol, where('userId', '==', currentUser.uid));
      const q2 = query(ordersCol, where('uid', '==', currentUser.uid));

      const handleSnapshot = (snapshot1: any, snapshot2: any) => {
        const map = new Map<string, Order>();
        snapshot1?.forEach((docSnap: any) => {
          map.set(docSnap.id, { ...(docSnap.data() as Order), id: docSnap.id });
        });
        snapshot2?.forEach((docSnap: any) => {
          map.set(docSnap.id, { ...(docSnap.data() as Order), id: docSnap.id });
        });
        setAuthorizedOrders({ scope: currentUser.uid, items: Array.from(map.values()).filter(order => !order.deletedByAdmin) });
      };

      let snap1Docs: any[] = [];
      let snap2Docs: any[] = [];

      unsubscribeOrders1 = onSnapshot(q1, (snapshot) => {
        snap1Docs = snapshot.docs;
        handleSnapshot(snap1Docs, snap2Docs);
      }, (err) => console.warn("Member order Q1 permission note:", err));

      unsubscribeOrders2 = onSnapshot(q2, (snapshot) => {
        snap2Docs = snapshot.docs;
        handleSnapshot(snap1Docs, snap2Docs);
      }, (err) => console.warn("Member order Q2 permission note:", err));

      const notesCol = collection(db, 'calendar_notes');
      const qNotes = query(notesCol, where('userId', '==', currentUser.uid));
      unsubscribeNotes = onSnapshot(qNotes, (snapshot) => {
        const list: CalendarNote[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as any;
          list.push({ ...data, id: docSnap.id });
        });
        setCalendarNotes(list);
      }, (err) => {
        console.warn("Member notes stream permission note:", err);
        void loadNotesFromApi(notesController.signal);
      });
    } else {
      // Unauthenticated visitor
      setAuthorizedOrders(null);
      setCalendarNotes([]);
    }

    return () => {
      notesController.abort();
      unsubscribeOrders1();
      unsubscribeOrders2();
      unsubscribeNotes();
    };
  }, [currentUser, isAdmin, calendarRefresh, loadNotesFromApi]);

  // Normalize and extract Date string YYYY-MM-DD from an Order
  const getOrderDateString = (order: Order): string | null => {
    const val = order.eventDate || order.date || order.dateTime || order.createdAt;
    const d = toJSDate(val);
    if (!d) return null;

    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const getCustomerSelectedEventTime = (order: Order): string => {
    if (order.dateTime) {
      try {
        const parsed = parseISO(order.dateTime);
        if (!isNaN(parsed.getTime())) {
          return format(parsed, 'h:mm a');
        }
      } catch {
        // ignore
      }
    }
    return order.dateTime ? order.dateTime.split('T')[1]?.slice(0, 5) || '3:00 PM' : '3:00 PM';
  };

  const getCustomerSelectedEventDay = (order: Order): string => {
    if (order.dateTime) {
      try {
        const parsed = parseISO(order.dateTime);
        if (!isNaN(parsed.getTime())) {
          return format(parsed, 'EEEE, dd MMM yyyy', { locale: dateLocale });
        }
      } catch {
        // ignore
      }
    }
    const oDateStr = getOrderDateString(order);
    return oDateStr ? format(parseISO(oDateStr), 'EEEE, dd MMM yyyy', { locale: dateLocale }) : '';
  };

  const formatNoteTimestamp = (value: string): string => {
    try {
      const parsed = parseISO(value);
      return Number.isNaN(parsed.getTime()) ? '—' : format(parsed, 'hh:mm a');
    } catch {
      return '—';
    }
  };

  const handleQuickUpdateStatus = async (orderId: string, newStatus: string) => {
    const order = orders.find((candidate) => candidate.id === orderId);
    if (newStatus === 'billed' && order
      && !(await showConfirm(billingConfirmation(order, order.totalAmount ?? 0, orderBillingMode(order), language)))) return;
    try {
      const adminToken = localStorage.getItem('wawasan_admin_token');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {})
      };
      const res = await fetch(getApiUrl(`/api/admin/orders/${orderId}/status`), {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: newStatus })
      });
      if (res.ok) {
        setAuthorizedOrders(prev => prev ? { ...prev, items: prev.items.map(o => o.id === orderId ? { ...o, status: newStatus as any } : o) } : prev);
        setPublicOrders(prev => prev.map(o => o.id === orderId ? { ...o, status: newStatus as any } : o));
        setCalendarRefresh(prev => prev + 1);
        toast({
          title: language === 'bm' ? 'Status Dikemas kini' : 'Status Updated',
          description: language === 'bm' ? `Status acara ditukar kepada ${getOrderStatus(newStatus, 'bm').label}.` : `Event status changed to ${getOrderStatus(newStatus, 'en').label}.`,
          variant: 'success'
        });
      } else {
        const errData = await res.json().catch(() => ({}));
        toast({
          title: language === 'bm' ? 'Ralat' : 'Error',
          description: errData.error || (language === 'bm' ? 'Gagal mengemas kini status.' : 'Failed to update status.'),
          variant: 'error'
        });
      }
    } catch (err) {
      console.error('Failed to update event status:', err);
      toast({
        title: language === 'bm' ? 'Ralat' : 'Error',
        description: language === 'bm' ? 'Gagal mengemas kini status acara.' : 'Failed to update event status.',
        variant: 'error'
      });
    }
  };

  const handleCopyEventSummary = async (ord: Order) => {
    try {
      const dateText = getCustomerSelectedEventDay(ord);
      const timeText = getCustomerSelectedEventTime(ord);
      const paxCount = ord.guests || ord.quantity || 0;
      const refNumber = ord.invoiceNo || ord.id?.slice(0, 8).toUpperCase();
      const clientName = ord.to || ord.name || (language === 'bm' ? 'Pelanggan Katering' : 'Catering Client');

      const lines = [
        `📋 ${language === 'bm' ? 'Acara Katering' : 'Catering Event'} #${refNumber}`,
        `👤 ${language === 'bm' ? 'Pelanggan' : 'Client'}: ${clientName}`,
        ord.company && ord.company !== ord.to ? `🏢 ${language === 'bm' ? 'Syarikat' : 'Company'}: ${ord.company}` : '',
        `📅 ${language === 'bm' ? 'Tarikh' : 'Date'}: ${dateText}`,
        `⏰ ${language === 'bm' ? 'Waktu Sesi' : 'Session Time'}: ${timeText}`,
        `👥 Pax: ${paxCount}`,
        ord.location ? `📍 ${language === 'bm' ? 'Lokasi' : 'Location'}: ${ord.location}` : '',
        ord.menu ? `🍽️ Menu: ${ord.menu}` : ''
      ].filter(Boolean);

      const text = lines.join('\n');
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      toast({
        title: language === 'bm' ? 'Berjaya Disalin' : 'Copied to Clipboard',
        description: language === 'bm' ? 'Ringkasan acara katering telah disalin.' : 'Catering event summary copied.',
        variant: 'success'
      });
      setQuickActionEvent(null);
    } catch (err) {
      console.error('Failed to copy event summary:', err);
      toast({
        title: language === 'bm' ? 'Ralat' : 'Error',
        description: language === 'bm' ? 'Gagal menyalin ringkasan acara.' : 'Failed to copy summary.',
        variant: 'error'
      });
    }
  };

  const handleShareWhatsApp = (ord: Order) => {
    const dateText = getCustomerSelectedEventDay(ord);
    const timeText = getCustomerSelectedEventTime(ord);
    const paxCount = ord.guests || ord.quantity || 0;
    const refNumber = ord.invoiceNo || ord.id?.slice(0, 8).toUpperCase();
    const clientName = ord.to || ord.name || (language === 'bm' ? 'Pelanggan Katering' : 'Catering Client');

    const lines = [
      `📋 *${language === 'bm' ? 'Acara Katering' : 'Catering Event'} #${refNumber}*`,
      `👤 *${language === 'bm' ? 'Pelanggan' : 'Client'}*: ${clientName}`,
      ord.company && ord.company !== ord.to ? `🏢 *${language === 'bm' ? 'Syarikat' : 'Company'}*: ${ord.company}` : '',
      `📅 *${language === 'bm' ? 'Tarikh' : 'Date'}*: ${dateText}`,
      `⏰ *${language === 'bm' ? 'Waktu Sesi' : 'Session Time'}*: ${timeText}`,
      `👥 *Pax*: ${paxCount}`,
      ord.location ? `📍 *${language === 'bm' ? 'Lokasi' : 'Location'}*: ${ord.location}` : '',
      ord.menu ? `🍽️ *Menu*: ${ord.menu}` : ''
    ].filter(Boolean);

    const message = encodeURIComponent(lines.join('\n'));
    let url = `https://wa.me/?text=${message}`;
    if (ord.phone) {
      const cleanPhone = ord.phone.replace(/[^0-9]/g, '');
      const waPhone = cleanPhone.startsWith('60') ? cleanPhone : cleanPhone.startsWith('0') ? '6' + cleanPhone : cleanPhone;
      url = `https://wa.me/${waPhone}?text=${message}`;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    setQuickActionEvent(null);
  };

  // Filter out canceled and rejected orders
  const activeOrders = useMemo(() => {
    return orders.filter((o) => o.status !== 'cancelled' && o.status !== 'rejected');
  }, [orders]);

  // Bucket active orders by date string ONCE per activeOrders change, instead
  // of re-scanning the full array for every rendered day cell (~35-42 cells
  // per month). getOrdersForDay/getDailySessions become O(1) map lookups.
  const ordersByDate = useMemo(() => {
    const map = new Map<string, Order[]>();
    for (const order of activeOrders) {
      const key = getOrderDateString(order);
      if (!key) continue;
      const bucket = map.get(key);
      if (bucket) {
        bucket.push(order);
      } else {
        map.set(key, [order]);
      }
    }
    return map;
  }, [activeOrders]);

  type DailySessions = {
    breakfast: { count: number; pax: number };
    lunch: { count: number; pax: number };
    hi_tea: { count: number; pax: number };
  };

  // Same idea for the per-day session aggregates used as a fallback when the
  // server-computed `aggregatedSessions` cache doesn't have an entry.
  const sessionsByDate = useMemo(() => {
    const map = new Map<string, DailySessions>();
    for (const order of activeOrders) {
      const key = getOrderDateString(order);
      if (!key) continue;
      let sessions = map.get(key);
      if (!sessions) {
        sessions = {
          breakfast: { count: 0, pax: 0 },
          lunch: { count: 0, pax: 0 },
          hi_tea: { count: 0, pax: 0 },
        };
        map.set(key, sessions);
      }

      const pax = order.guests || order.quantity || 0;
      const meals = order.meals || [];

      if (meals.includes('breakfast')) {
        sessions.breakfast.count += 1;
        sessions.breakfast.pax += pax;
      }
      if (meals.includes('lunch')) {
        sessions.lunch.count += 1;
        sessions.lunch.pax += pax;
      }
      if (meals.includes('hi_tea') || meals.includes('hi-tea') || meals.includes('tea_break')) {
        sessions.hi_tea.count += 1;
        sessions.hi_tea.pax += pax;
      }
    }
    return map;
  }, [activeOrders]);

  const emptySessions: DailySessions = {
    breakfast: { count: 0, pax: 0 },
    lunch: { count: 0, pax: 0 },
    hi_tea: { count: 0, pax: 0 },
  };

  // Same idea for notes: bucket by date once per calendarNotes change.
  const notesByDate = useMemo(() => {
    const map = new Map<string, CalendarNote[]>();
    for (const note of calendarNotes) {
      const bucket = map.get(note.date);
      if (bucket) {
        bucket.push(note);
      } else {
        map.set(note.date, [note]);
      }
    }
    return map;
  }, [calendarNotes]);

  // Retrieve active orders on a given date
  const getOrdersForDay = (date: Date) => {
    const targetDateStr = format(date, 'yyyy-MM-dd');
    return ordersByDate.get(targetDateStr) || [];
  };

  // For aggregate counters on the grid cells
  const getDailySessions = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    if (aggregatedSessions[dateStr]) {
      return aggregatedSessions[dateStr];
    }
    return sessionsByDate.get(dateStr) || emptySessions;
  };

  const getNotesForDay = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    const dayNotes = notesByDate.get(dateStr) || [];
    if (isAdmin) return dayNotes;
    return dayNotes.filter((n) => n.userId === currentUser?.uid);
  };

  // Handle click on a calendar cell
  const handleDayClick = (date: Date) => {
    void triggerLightImpact();
    setSelectedDay(date);

    const dateStr = format(date, 'yyyy-MM-dd');
    const existingUserNote = calendarNotes.find(
      (n) => n.date === dateStr && n.userId === (isAdmin ? 'admin' : currentUser?.uid)
    );
    setNoteText(existingUserNote ? existingUserNote.note : '');
  };

  // Save/Update note in Firestore via Express API
  const handleSaveNote = async () => {
    if ((!currentUser && !isAdmin) || !selectedDay) return;
    setIsSavingNote(true);

    try {
      const dateStr = format(selectedDay, 'yyyy-MM-dd');
      const uid = isAdmin ? 'admin' : currentUser!.uid;
      const docId = `${uid}_${dateStr}`;

      const token = isAdmin
        ? localStorage.getItem('wawasan_admin_token') || (await currentUser?.getIdToken())
        : await currentUser!.getIdToken();
      if (!token) throw new Error('Authentication required');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const deletingNote = !noteText.trim();
      if (deletingNote) {
        if (!calendarNotes.some(note => note.id === docId)) {
          toast({ title: tl('No note to remove', 'Tiada nota untuk dipadam') });
          return;
        }
        const res = await fetch(getApiUrl(`/api/calendar-notes/${encodeURIComponent(docId)}`), {
          method: 'DELETE',
          headers
        });
        if (!res.ok) throw new Error('Failed to delete note');
      } else {
        const res = await fetch(getApiUrl('/api/calendar-notes'), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            date: dateStr,
            note: noteText.trim()
          })
        });
        if (!res.ok) throw new Error('Failed to save note');
      }

      await loadNotesFromApi();
      await triggerMediumImpact();
      toast({ title: deletingNote ? tl('Note deleted', 'Nota dipadam') : tl('Note saved', 'Nota disimpan'), variant: 'success' });
    } catch (error) {
      console.error('Failed to save calendar note via API:', error);
      toast({ title: tl('Could not save note', 'Gagal menyimpan nota'), variant: 'error' });
    } finally {
      setIsSavingNote(false);
    }
  };

  // Delete note from Firestore via Express API
  const handleDeleteNote = async (noteId: string) => {
    await triggerLightImpact();
    try {
      if (!currentUser && !isAdmin) return;
      const token = isAdmin
        ? localStorage.getItem('wawasan_admin_token') || (await currentUser?.getIdToken())
        : await currentUser!.getIdToken();
      if (!token) throw new Error('Authentication required');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      const res = await fetch(getApiUrl(`/api/calendar-notes/${encodeURIComponent(noteId)}`), {
        method: 'DELETE',
        headers
      });
      if (!res.ok) throw new Error('Failed to delete note');
      await loadNotesFromApi();
      await triggerMediumImpact();
      setNoteText('');
      toast({ title: tl('Note deleted', 'Nota dipadam'), variant: 'success' });
    } catch (error) {
      console.error('Failed to delete calendar note via API:', error);
      toast({ title: tl('Could not delete note', 'Gagal memadam nota'), variant: 'error' });
    }
  };

  // Quick Preset Insert for Notes
  const handleInsertPresetNote = (preset: string) => {
    setNoteText((prev) => (prev ? `${prev} • ${preset}` : preset));
  };

  // Navigation handlers
  const handlePrevMonth = () => {
    void triggerLightImpact();
    setMonthDirection(-1);
    setCurrentDate((prev) => subMonths(prev, 1));
    setSelectedDay(null);
  };

  const handleNextMonth = () => {
    void triggerLightImpact();
    setMonthDirection(1);
    setCurrentDate((prev) => addMonths(prev, 1));
    setSelectedDay(null);
  };

  const handleToday = () => {
    const today = new Date();
    setMonthDirection(0);
    setCurrentDate(today);
    handleDayClick(today);
  };

  const handleAdjacentDay = (day: Date) => {
    setMonthDirection(0);
    setCurrentDate(day);
    handleDayClick(day);
  };

  // Calendar calculations (Monday-first ISO grid)
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(monthStart);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startDayIndex = (getDay(monthStart) + 6) % 7; // Monday = 0

  // Padding days from previous month
  const prevMonthDays = useMemo(() => {
    if (startDayIndex === 0) return [];
    const prevMonthEnd = endOfMonth(subMonths(currentDate, 1));
    const days: Date[] = [];
    for (let i = startDayIndex - 1; i >= 0; i--) {
      const d = new Date(prevMonthEnd);
      d.setDate(prevMonthEnd.getDate() - i);
      days.push(d);
    }
    return days;
  }, [currentDate, startDayIndex]);

  // Trailing days for neat 7xN grid
  const nextMonthDays = useMemo(() => {
    const totalRendered = prevMonthDays.length + daysInMonth.length;
    const remaining = (7 - (totalRendered % 7)) % 7;
    const days: Date[] = [];
    const nextStart = addMonths(monthStart, 1);
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(nextStart);
      d.setDate(i);
      days.push(d);
    }
    return days;
  }, [prevMonthDays, daysInMonth, monthStart]);

  const weekdays = [
    { label: tl('M', 'I'), full: tl('Mon', 'Isn') },
    { label: tl('T', 'S'), full: tl('Tue', 'Sel') },
    { label: tl('W', 'R'), full: tl('Wed', 'Rab') },
    { label: tl('T', 'K'), full: tl('Thu', 'Kha') },
    { label: tl('F', 'J'), full: tl('Fri', 'Jum') },
    { label: tl('S', 'S'), full: tl('Sat', 'Sab'), weekend: true },
    { label: tl('S', 'A'), full: tl('Sun', 'Ahad'), weekend: true },
  ];

  // Quick preset tags for kitchen/operations
  const notePresets = [
    tl('Allergen Alert', 'Awas Alahan'),
    tl('VIP Protocol', 'Protokol VIP'),
    tl('Early Delivery', 'Hantar Awal'),
    tl('Extra Sambal', 'Sambal Tambahan'),
    tl('Buffet Setup', 'Susun Atur Bufet'),
  ];

  const selectedDaySessions = selectedDay ? getDailySessions(selectedDay) : null;
  const selectedHoliday = selectedDay ? getMalaysiaHolidayInfo(format(selectedDay, 'yyyy-MM-dd')) : null;
  const selectedDayTotalPax = selectedDaySessions 
    ? (selectedDaySessions.breakfast.pax + selectedDaySessions.lunch.pax + selectedDaySessions.hi_tea.pax)
    : 0;
  const selectedDayOrders = selectedDay ? getOrdersForDay(selectedDay) : [];
  const selectedDayHasBookings = selectedDayOrders.length > 0 || selectedDayTotalPax > 0;
  const selectedDayDate = selectedDay ? format(selectedDay, 'yyyy-MM-dd') : null;
  // Quantity is not known until the order form. Allow any day with a future
  // selectable minute; Step 3 and the server enforce the quantity-specific cutoff.
  const canStartBooking = Boolean(selectedDayDate && selectedDayDate >= getEarliestBookingSlot(1).date);
  const canBookSelectedDay = selectedDayDate && canStartBooking && !calendarDataLoading;
  const selectedDaySummary = calendarDataLoading
    ? tl('Loading bookings…', 'Memuatkan tempahan…')
    : calendarDataError
      ? tl('Booking information could not be confirmed.', 'Maklumat tempahan belum dapat dipastikan.')
      : selectedDayTotalPax > 0
        ? `${selectedDayTotalPax} ${isAdmin ? tl('guests booked', 'tetamu ditempah') : t('customer_session_servings')}`
        : selectedDayOrders.length > 0
          ? `${selectedDayOrders.length} ${selectedDayOrders.length === 1 ? tl('booking', 'tempahan') : tl('bookings', 'tempahan')}`
          : tl('No bookings found for this date.', 'Tiada tempahan untuk tarikh ini.');

  return (
    <ErrorBoundary>
      <CustomerPageLayout className="customer-calendar-page">
        <CustomerPageHeader
          title={tl('Catering schedule', 'Jadual katering')}
          subtitle={tl('Bookings by date', 'Tempahan mengikut tarikh')}
          actions={[
            { label: tl('Go to today', 'Kembali ke hari ini'), onSelect: () => { void handleToday(); } },
            { label: currentUser ? tl('Your account', 'Akaun anda') : tl('Sign in', 'Log masuk'), onSelect: () => {
              if (currentUser) navigate(isAdmin ? '/admin' : '/profile?tab=profile');
              else setAuthModalOpen(true);
            } },
            { label: tl('Settings', 'Tetapan'), onSelect: () => navigate('/settings') },
          ]}
        />
        <div className="customer-content customer-calendar-content space-y-5">

          <div className={cn('customer-calendar-range', !isAdmin && 'customer-calendar-range--customer')}>
            {/* 1. CALENDAR CONTROLS & HEADER */}
            <div className="customer-calendar-panel customer-calendar-toolbar batik-header">
              <div className="customer-calendar-month">
                <span className="jawi-calligraphy" aria-hidden="true" />
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={handlePrevMonth}
                  className="rounded-xl shrink-0 bg-card dark:bg-secondary text-foreground hover:bg-secondary border border-secondary/60"
                  aria-label={tl('Previous Month', 'Bulan Sebelumnya')}
                >
                  <ChevronLeft className="w-5 h-5" />
                </Button>

                <div className="min-w-0 text-center flex-1" aria-live="polite">
                  <motion.h2
                    key={format(currentDate, 'yyyy-MM')}
                    className="customer-calendar-month-title"
                    initial={reduceMotion ? false : { opacity: .6, x: monthDirection * 6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: .18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {format(currentDate, 'MMMM yyyy', { locale: dateLocale })}
                  </motion.h2>
                </div>

                <Button
                  variant="secondary"
                  size="icon"
                  onClick={handleNextMonth}
                  className="rounded-xl shrink-0 bg-card dark:bg-secondary text-foreground hover:bg-secondary border border-secondary/60"
                  aria-label={tl('Next Month', 'Bulan Seterusnya')}
                >
                  <ChevronRight className="w-5 h-5" />
                </Button>
              </div>
              <div className="customer-calendar-toolbar-foot">
                <div className="customer-calendar-date-summary" role="status" aria-atomic="true">
                  {selectedDay ? (
                    <>
                      <h3>{format(selectedDay, 'EEE, d MMM yyyy', { locale: dateLocale })}</h3>
                      {selectedHoliday && (
                        <p className="font-bold text-[var(--ui-action-text)]">
                          {language === 'bm' ? selectedHoliday.nameBm : selectedHoliday.nameEn}
                        </p>
                      )}
                      <p>{selectedDaySummary}</p>
                      {canStartBooking && isRestrictedBookingDay(selectedDayDate) && (
                        <p>{tl(`Weekends and public holidays: at least ${MIN_RESTRICTED_DAY_PAX} pax.`, `Hujung minggu dan cuti umum: sekurang-kurangnya ${MIN_RESTRICTED_DAY_PAX} orang.`)}</p>
                      )}
                      {!canStartBooking && selectedDayOrders.length === 0 && (
                        <p>{tl('New bookings cannot be made for past dates.', 'Tempahan baharu tidak boleh dibuat untuk tarikh yang telah berlalu.')}</p>
                      )}
                    </>
                  ) : (
                    <p>{tl('Choose a date to see its bookings.', 'Pilih tarikh untuk melihat tempahan.')}</p>
                  )}
                </div>
                <div className="customer-calendar-date-actions">
                  <Button type="button" variant="outline" size="compact" onClick={handleToday}>
                    {tl('Today', 'Hari Ini')}
                  </Button>
                  {selectedDayHasBookings ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="compact"
                      onClick={() => {
                        agendaHeading.current?.focus({ preventScroll: true });
                        agendaHeading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
                      }}
                    >
                      {!isAdmin && selectedDayOrders.length === 0
                        ? t('customer_calendar_view_schedule')
                        : tl('View bookings', 'Lihat tempahan')}
                    </Button>
                  ) : null}
                  {canBookSelectedDay && (
                    <Button
                      type="button"
                      size="compact"
                      className="customer-calendar-book-date"
                      onClick={() => navigate('/order', { state: { bookingDate: selectedDayDate } })}
                    >
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {calendarDataError
                        ? tl('Start an order', 'Mulakan tempahan')
                        : tl('Book for this date', 'Tempah untuk tarikh ini')}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {calendarDataError && (
              <div className="customer-calendar-error" role="alert">
                <div>
                  <p>{tl('Calendar data is incomplete', 'Data jadual belum lengkap')}</p>
                  <span>{tl('Some booking data could not be loaded. Please try again.', 'Sebahagian data tempahan gagal dimuatkan. Sila cuba lagi.')}</span>
                </div>
                <Button type="button" variant="outline" onClick={() => setCalendarRefresh(value => value + 1)}>{tl('Try again', 'Cuba lagi')}</Button>
              </div>
            )}

            {/* 2. CALENDAR GRID WITH BATIK PATTERN OVERLAYS */}
              <div className="customer-calendar-panel overflow-hidden">

                {/* Weekdays Header Row with Batik Overlay */}
                <div className="customer-calendar-weekdays relative overflow-hidden grid grid-cols-7">
                  {/* Batik Background Layer for Weekday Header */}
                  <div
                    className="absolute inset-0 pattern-batik opacity-35 dark:opacity-25 pointer-events-none mix-blend-overlay"
                    aria-hidden="true"
                  />
                  {weekdays.map((day, idx) => (
                    <div
                      key={idx}
                      aria-label={day.full}
                      data-weekend={day.weekend}
                      className={cn(
                        "customer-calendar-weekday relative z-10 py-2.5 sm:py-3 text-center text-xs sm:text-xs font-bold tracking-widest uppercase select-none drop-shadow-xs",
                        day.weekend
                          ? "text-rose-300 dark:text-rose-400 font-bold"
                          : "text-amber-100 dark:text-amber-200/90"
                      )}
                    >
                      <span className="hidden sm:inline">{day.full}</span>
                      <span className="sm:hidden">{day.label}</span>
                    </div>
                  ))}
                </div>

                {/* Days Matrix */}
                <div className="grid grid-cols-7 divide-x divide-y divide-secondary/80 dark:divide-secondary" aria-label={tl('Select a date', 'Pilih tarikh')}>

                  {/* 1. Leading Prev Month Days (Batik Overlay + Stripe Shading) */}
                  {prevMonthDays.map((pDay) => (
                    <button
                      type="button"
                      key={`prev-${pDay.toISOString()}`}
                      onClick={() => handleAdjacentDay(pDay)}
                      aria-label={`${format(pDay, 'EEEE, d MMMM yyyy', { locale: dateLocale })}, ${tl('previous month', 'bulan sebelumnya')}`}
                      className="customer-calendar-outside min-h-[64px] sm:min-h-[100px] p-1 sm:p-2.5 relative select-none overflow-hidden cal-striped-outside pattern-batik flex flex-col justify-start bg-amber-950/5 dark:bg-amber-100/5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-crisp-carrot focus-visible:outline-offset-[-2px]"
                    >
                      <span className="text-xs sm:text-xs font-semibold text-muted-foreground tabular-nums relative z-10">
                        {format(pDay, 'd')}
                      </span>
                    </button>
                  ))}

                  {/* 2. Current Month Days */}
                  {daysInMonth.map((day) => {
                    const isCurrentDay = isToday(day);
                    const isDaySelected = selectedDay ? isSameDay(day, selectedDay) : false;
                    const dayOrders = getOrdersForDay(day);
                    const dayNotes = isAdmin ? getNotesForDay(day) : [];
                    const sessions = getDailySessions(day);
                    const totalPax = sessions.breakfast.pax + sessions.lunch.pax + sessions.hi_tea.pax;
                    const hasOrders = dayOrders.length > 0 || totalPax > 0;
                    const isWeekendDay = isWeekend(day);
                    const dateIso = format(day, 'yyyy-MM-dd');
                    const holiday = getMalaysiaHolidayInfo(dateIso);

                    return (
                      /**
                       * DESIGN-SYSTEM-EXCEPTION: Calendar Matrix Day Cell
                       * Domain-specific calendar grid cell (aspect-square matrix item with indicators).
                       * Exempt from generic <Button> primitive migration.
                       */
                      <button
                        type="button"
                        key={day.toISOString()}
                        onClick={() => handleDayClick(day)}
                        aria-pressed={isDaySelected}
                        data-past={dateIso < getEarliestBookingSlot(1).date || undefined}
                        data-weekend={isWeekendDay || undefined}
                        data-holiday={Boolean(holiday) || undefined}
                        aria-label={[
                          format(day, 'EEEE, d MMMM yyyy', { locale: dateLocale }),
                          ...(isCurrentDay ? [tl('Today', 'Hari ini')] : []),
                          ...(holiday ? [language === 'bm' ? holiday.nameBm : holiday.nameEn] : []),
                          ...(hasOrders ? [totalPax > 0 ? `${totalPax} ${isAdmin ? tl('pax booked', 'pax ditempah') : t('customer_session_servings')}` : `${dayOrders.length} ${tl('bookings', 'tempahan')}`] : []),
                          ...(dayNotes.length ? [tl('Has note', 'Ada nota')] : []),
                        ].join(', ')}
                        className={cn(
                          "customer-calendar-day min-h-[64px] sm:min-h-[100px] p-1 sm:p-2.5 flex flex-col justify-between transition-all text-left relative cursor-pointer group select-none bg-card hover:bg-card/80 dark:hover:bg-secondary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-crisp-carrot focus-visible:outline-offset-[-2px]",
                          isDaySelected
                            ? "ring-2 ring-inset ring-crisp-carrot bg-orange-50/70 dark:bg-orange-950/30 z-10"
                            : holiday
                            ? "bg-amber-50/60 dark:bg-amber-950/20"
                            : ""
                        )}
                      >
                        {/* Selection stays inside the existing cell: no height or
                            scroll change when a different day is chosen. */}
                        {isDaySelected && (
                          <motion.span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-2 top-1 h-[2px] rounded-full bg-[var(--customer-accent)]"
                            initial={reduceMotion ? false : { opacity: .5, scaleX: 0 }}
                            animate={{ opacity: 1, scaleX: 1 }}
                            transition={reduceMotion ? { duration: 0 } : { duration: .2, ease: [0.16, 1, 0.3, 1] }}
                          />
                        )}
                        {/* Top Row: Day Number & Indicators */}
                        <div className="flex items-center justify-between w-full">
                          {isCurrentDay ? (
                            <span className="customer-calendar-today-number w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-crisp-carrot text-white text-xs sm:text-xs font-bold flex items-center justify-center shadow-xs">
                              {format(day, 'd')}
                            </span>
                          ) : (
                            <span className={cn(
                              "customer-calendar-day-number text-xs sm:text-sm font-bold tabular-nums transition-colors flex items-center gap-1",
                              isDaySelected
                                ? "text-crisp-carrot scale-105"
                                : holiday
                                ? "text-amber-600 dark:text-amber-400 font-bold"
                                : isWeekendDay
                                ? "text-rose-500 dark:text-rose-400"
                                : "text-foreground group-hover:text-crisp-carrot"
                            )}>
                              {format(day, 'd')}
                            </span>
                          )}

                          {/* Holiday / Note Indicators */}
                          <div className="flex items-center gap-0.5 sm:gap-1">
                            {holiday && (
                              <span title={holiday.nameBm}>
                                <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                              </span>
                            )}
                            {dayNotes.length > 0 && (
                              <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-amber-500 ring-1 ring-card dark:ring-background" title={tl('Has note', 'Ada nota')} />
                            )}
                          </div>
                        </div>

                        {/* Holiday Micro-label */}
                        {holiday && (
                          <div className="customer-calendar-holiday-label hidden sm:block text-xs font-extrabold text-amber-600 dark:text-amber-400 truncate max-w-full my-0.5" title={holiday.nameBm}>
                            {holiday.nameBm}
                          </div>
                        )}

                        {/* Bottom Info: Meal Badges */}
                        <div className="mt-auto pt-1 w-full">
                          {hasOrders ? (
                            <div className="space-y-1">
                              {/* Meal Badges */}
                              <div className="flex items-center gap-1 flex-wrap">
                                {sessions.breakfast.count > 0 && (
                                  <span className="px-1.5 py-0.5 rounded text-xs font-extrabold bg-[var(--color-warning)] text-foreground shadow-2xs leading-none">
                                    B
                                  </span>
                                )}
                                {sessions.lunch.count > 0 && (
                                  <span className="px-1.5 py-0.5 rounded text-xs font-extrabold bg-[var(--ui-green)] text-white shadow-2xs leading-none">
                                    L
                                  </span>
                                )}
                                {sessions.hi_tea.count > 0 && (
                                  <span className="px-1.5 py-0.5 rounded text-xs font-extrabold bg-[var(--color-accent)] text-[var(--ui-on-action)] shadow-2xs leading-none">
                                    T
                                  </span>
                                )}
                              </div>

                              {/* Pax summary line */}
                              <div className="text-xs font-bold tracking-tight text-muted-foreground truncate flex items-center gap-1">
                                <span className="px-1.5 py-0.5 rounded bg-card dark:bg-secondary text-foreground font-extrabold tabular-nums text-xs leading-none">
                                  {totalPax > 0 ? `${totalPax}p` : <>{dayOrders.length}<span className="hidden sm:inline"> ord</span></>}
                                </span>
                                {dayOrders.length > 0 && (
                                  <span className="hidden sm:inline opacity-75 font-medium text-xs">
                                    ({dayOrders.length})
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-transparent select-none leading-none">·</span>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {/* 3. Trailing Next Month Days (Batik Overlay + Stripe Shading) */}
                  {nextMonthDays.map((nDay) => (
                    <button
                      type="button"
                      key={`next-${nDay.toISOString()}`}
                      onClick={() => handleAdjacentDay(nDay)}
                      aria-label={`${format(nDay, 'EEEE, d MMMM yyyy', { locale: dateLocale })}, ${tl('next month', 'bulan seterusnya')}`}
                      className="customer-calendar-outside min-h-[64px] sm:min-h-[100px] p-1 sm:p-2.5 relative select-none overflow-hidden cal-striped-outside pattern-batik flex flex-col justify-start bg-amber-950/5 dark:bg-amber-100/5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-crisp-carrot focus-visible:outline-offset-[-2px]"
                    >
                      <span className="text-xs sm:text-xs font-semibold text-muted-foreground tabular-nums relative z-10">
                        {format(nDay, 'd')}
                      </span>
                    </button>
                  ))}

                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-secondary/80 dark:border-secondary px-3 py-3 text-xs text-muted-foreground sm:px-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-full bg-crisp-carrot" aria-hidden="true" />
                    {tl('Today', 'Hari ini')}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm border-2 border-[var(--customer-accent)]" aria-hidden="true" />
                    {tl('Selected', 'Dipilih')}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                    {tl('Public holiday', 'Cuti umum')}
                  </span>
                  {isAdmin && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                    {tl('Has note', 'Ada nota')}
                  </span>
                  )}
                </div>
              </div>
          </div>

          {/* 3. REFINED SELECTED DAY AGENDA */}
          {selectedDay && (selectedDayHasBookings || isAdmin) && (
            <motion.div
              key={format(selectedDay, 'yyyy-MM-dd')}
              className="customer-calendar-panel overflow-hidden"
              initial={reduceMotion ? false : { opacity: .72, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduceMotion ? { duration: 0 } : { duration: .18, ease: [0.22, 1, 0.36, 1] }}
            >
              
              {/* Day Header */}
              <div className="customer-calendar-agenda-heading batik-header p-4 sm:p-5 border-b border-card dark:border-secondary/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card/50 dark:bg-background/40">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-card dark:bg-secondary flex items-center justify-center text-foreground shrink-0">
                    <CalendarIcon className="w-4 h-4 text-crisp-carrot" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 ref={agendaHeading} tabIndex={-1} className="customer-calendar-agenda-title font-display font-bold text-base sm:text-lg text-foreground leading-tight">
                        {format(selectedDay, 'EEEE, dd MMMM yyyy', { locale: dateLocale })}
                      </h3>
                      {isToday(selectedDay) && (
                        <span className="px-2 py-0.5 rounded-full bg-crisp-carrot/10 text-crisp-carrot text-xs font-bold">
                          {tl('Today', 'Hari Ini')}
                        </span>
                      )}
                    </div>
                    {/* Audit C1: the full holiday name; narrow day cells show only the ✦ marker. */}
                    {selectedHoliday && (
                      <p className="customer-calendar-agenda-holiday mt-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                        {language === 'bm' ? selectedHoliday.nameBm : selectedHoliday.nameEn}
                      </p>
                    )}
                  </div>
                </div>

                  {/* Meal Breakdown Pills */}
                  {selectedDaySessions && selectedDayTotalPax > 0 && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {selectedDaySessions.breakfast.pax > 0 && (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[var(--color-warning)] text-stone-950 flex items-center gap-1.5 shadow-xs">
                          <Coffee className="w-3.5 h-3.5" />
                          <span>{tl('Breakfast', 'Sarapan')}: {selectedDaySessions.breakfast.pax}p</span>
                        </span>
                      )}
                      {selectedDaySessions.lunch.pax > 0 && (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[var(--ui-green)] text-white flex items-center gap-1.5 shadow-xs">
                          <Sun className="w-3.5 h-3.5" />
                          <span>{tl('Lunch', 'Tengah hari')}: {selectedDaySessions.lunch.pax}p</span>
                        </span>
                      )}
                      {selectedDaySessions.hi_tea.pax > 0 && (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--ui-on-action)] flex items-center gap-1.5 shadow-xs">
                          <UtensilsCrossed className="w-3.5 h-3.5" />
                          <span>Hi-Tea: {selectedDaySessions.hi_tea.pax}p</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Day Body: Orders & Notes */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-4 sm:p-5">
                  
                  {/* Left: Orders (7 cols) */}
                  <div className={cn("space-y-3", isAdmin ? "lg:col-span-7" : "lg:col-span-12")}>
                    <div className="flex items-center justify-between pb-1">
                      <span className="text-xs font-extrabold text-foreground uppercase tracking-wider">
                        {isAdmin ? tl('Bookings for this date', 'Tempahan pada tarikh ini') : tl('Your bookings for this date', 'Tempahan anda pada tarikh ini')} ({calendarDataLoading || calendarDataError ? '—' : selectedDayOrders.length})
                      </span>
                    </div>

                    {selectedDayOrders.length === 0 ? (
                      <div className="customer-calendar-empty p-4 text-center">
                        <p className="text-xs font-medium text-[var(--customer-muted)]">{!isAdmin && selectedDayHasBookings ? tl('Other bookings are shown as session totals only.', 'Tempahan lain dipaparkan sebagai jumlah sesi sahaja.') : selectedDaySummary}</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                        {selectedDayOrders.map((ord) => {
                          const totalPax = ord.guests || ord.quantity || 0;
                          const eventDeliveryTime = getCustomerSelectedEventTime(ord);

                          return (
                            <CalendarEventCard
                              key={ord.id}
                              order={ord}
                              isAdmin={isAdmin}
                              language={language}
                              tl={tl}
                              totalPax={totalPax}
                              eventTime={eventDeliveryTime}
                              onOpenDetails={(o) => {
                                eventDialogTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                                setSelectedOrder(o);
                              }}
                              onLongPress={(o) => {
                                eventDialogTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                                setQuickActionEvent(o);
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Internal notes stay in the admin calendar. */}
                  {isAdmin && (
                  <div className="customer-calendar-internal-notes lg:col-span-5 space-y-3">
                    <div className="flex items-center justify-between pb-1">
                      <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                        {tl('Operational Notes', 'Nota Operasi')}
                      </span>
                    </div>

                      <div className="space-y-3">
                        {/* Notes list */}
                        <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1">
                          {getNotesForDay(selectedDay).length === 0 ? (
                            <div className="p-4 text-center rounded-xl bg-card/60 dark:bg-background/30 border border-dashed border-secondary">
                              <p className="text-xs text-muted-foreground">
                                {tl('No notes for this date.', 'Tiada nota untuk tarikh ini.')}
                              </p>
                            </div>
                          ) : (
                            getNotesForDay(selectedDay).map((n) => (
                              <div 
                                key={n.id}
                                className="p-3 rounded-xl bg-card dark:bg-background/60 border border-secondary/80 dark:border-secondary text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-xs text-muted-foreground font-semibold flex items-center gap-1">
                                    {n.userId === 'admin' ? (
                                      <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1">
                                        <Shield className="w-3 h-3" /> Admin
                                      </span>
                                    ) : (
                                      <span className="flex items-center gap-1">
                                        <UserIcon className="w-3 h-3" /> {n.userName}
                                      </span>
                                    )}
                                    <span>•</span>
                                    <span>{formatNoteTimestamp(n.updatedAt)}</span>
                                  </span>

                                  {(isAdmin || n.userId === currentUser?.uid) && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleDeleteNote(n.id)}
                                      className="text-muted-foreground hover:text-rose-500 p-0.5 h-6 w-6 rounded transition-colors"
                                      aria-label={tl('Delete note', 'Padam nota')}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </Button>
                                  )}
                                </div>
                                <p className="text-foreground font-medium whitespace-pre-wrap">
                                  {n.note}
                                </p>
                              </div>
                            ))
                          )}
                        </div>

                        {/* Note composer */}
                        <div className="space-y-2 pt-2 border-t border-card dark:border-secondary">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {notePresets.slice(0, 3).map((preset, pIdx) => (
                              <Chip
                                key={pIdx}
                                variant="preset"
                                size="xs"
                                onClick={() => handleInsertPresetNote(preset)}
                              >
                                +{preset}
                              </Chip>
                            ))}
                          </div>

                          <textarea
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                            placeholder={tl('Add prep alert, special request...', 'Tambah arahan penyediaan, permintaan khusus...')}
                            maxLength={500}
                            rows={2}
                            className="w-full text-xs p-2.5 rounded-xl border border-secondary bg-card dark:bg-background text-foreground placeholder-stone-400 focus:outline-none focus:ring-1 focus:ring-crisp-carrot transition-all resize-none"
                          />

                          <div className="flex items-center justify-end">
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={handleSaveNote}
                              disabled={isSavingNote || !noteText.trim()}
                              className="text-xs font-semibold rounded-lg gap-1"
                            >
                              {isSavingNote ? (
                                <span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              {tl('Save Note', 'Simpan')}
                            </Button>
                          </div>
                        </div>
                      </div>
                  </div>
                  )}
                </div>
              </motion.div>
          )}

          {/* 4. MODAL: ORDER DETAILS */}
          <Dialog open={!!selectedOrder} onOpenChange={(open) => !open && setSelectedOrder(null)}>
            <DialogContent
              className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-2xl border-secondary bg-card dark:bg-background p-0 sm:max-w-md sm:p-0"
              showCloseButton={false}
              aria-describedby={undefined}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                eventDialogTrigger.current?.focus({ preventScroll: true });
              }}
            >
              {selectedOrder && <>
                
                {/* Banner Header */}
                <div className="relative h-32 w-full overflow-hidden shrink-0">
                  <img 
                    src={cateringBanner} 
                    alt="Catering" 
                    className="w-full h-full object-cover brightness-90"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex flex-col justify-end p-4 text-white">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase bg-crisp-carrot px-2 py-0.5 rounded-md">
                        {tl('Catering Event', 'Acara Katering')}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setSelectedOrder(null)}
                        className="h-11 w-11 min-h-11 min-w-11 rounded-full bg-black/40 hover:bg-black/60 text-white transition-colors"
                        aria-label={tl('Close', 'Tutup')}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                    <DialogTitle className="font-display font-bold text-base tracking-tight mt-1 text-white">
                      {selectedOrder.guests || selectedOrder.quantity || 0} Pax • {selectedOrder.meals?.join(' & ') || tl('Event', 'Acara')}
                    </DialogTitle>
                  </div>
                </div>

                {/* Modal Body */}
                <div className="p-4 overflow-y-auto space-y-3.5 text-xs flex-grow">
                  <div className="pb-2.5 border-b border-card dark:border-secondary flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-foreground">
                        {isAdmin ? selectedOrder.to || selectedOrder.name : tl('Catering Session', 'Sesi Katering')}
                      </h4>
                      <p className="text-xs text-crisp-carrot font-semibold mt-0.5">
                        #{selectedOrder.invoiceNo || selectedOrder.id?.slice(0, 8).toUpperCase()}
                      </p>
                    </div>
                    <OrderStatusBadge status={selectedOrder.status} language={language} />
                  </div>

                  {/* Details */}
                  <div className="space-y-2.5 text-muted-foreground">
                    <div className="flex items-start gap-2.5">
                      <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-foreground">
                          {getCustomerSelectedEventTime(selectedOrder)}
                        </span>
                        <span className="text-muted-foreground block text-xs">
                          {getCustomerSelectedEventDay(selectedOrder)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-foreground">
                          {orderPlace(selectedOrder, language === 'bm') || tl('Delivery Location', 'Lokasi Penghantaran')}
                        </span>
                        {selectedOrder.to && (
                          <span className="text-muted-foreground block text-xs">{selectedOrder.to}</span>
                        )}
                      </div>
                    </div>

                    {(selectedOrder.menu || selectedOrder.dishes) && (
                      <div className="flex items-start gap-2.5">
                        <UtensilsCrossed className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                        <div className="flex-grow">
                          <span className="font-semibold text-foreground block mb-1">
                            {tl('Menu & Dishes', 'Menu & Hidangan')}
                          </span>
                          {selectedOrder.menu && (
                            <p className="bg-card dark:bg-secondary p-2 rounded-lg text-xs font-semibold text-foreground">
                              {selectedOrder.menu}
                            </p>
                          )}
                          {selectedOrder.dishes && selectedOrder.dishes.length > 0 && (
                            <div className="space-y-1 mt-1 pl-1">
                              {selectedOrder.dishes.map((dish, i) => (
                                <div key={i} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                                  <span>{dish}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {selectedOrder.notes && (
                      <div className="flex items-start gap-2.5 pt-1">
                        <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                        <div className="flex-grow">
                          <span className="font-semibold text-foreground block">
                            {tl('Notes', 'Nota')}
                          </span>
                          <p className="bg-card dark:bg-secondary p-2 rounded-lg text-xs text-muted-foreground italic mt-0.5">
                            "{selectedOrder.notes}"
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer */}
                <div className="p-3.5 border-t border-card dark:border-secondary bg-card/50 dark:bg-background/40 flex items-center justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedOrder(null)}
                    className="text-xs font-semibold rounded-lg"
                  >
                    {tl('Close', 'Tutup')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setSelectedOrder(null);
                      if (isAdmin) {
                        navigate('/admin', { state: { highlightOrderId: selectedOrder.id } });
                      } else {
                        navigate(memberBookingPath(selectedOrder.id));
                      }
                    }}
                    className="text-xs font-semibold rounded-lg shadow-xs"
                  >
                    {isAdmin ? tl('Open in Admin', 'Buka di Admin') : tl('View in Profile', 'Lihat di Profil')}
                  </Button>
                </div>

              </>}
            </DialogContent>
          </Dialog>

          {/* Quick Actions Dialog for Calendar Event */}
          <Dialog open={!!quickActionEvent} onOpenChange={(open) => !open && setQuickActionEvent(null)}>
            <DialogContent className="sm:max-w-md bg-card dark:bg-background p-0 border-0 overflow-hidden">
              <div className="p-4 sm:p-6 bg-card border-b border-card dark:border-secondary">
                <DialogHeader>
                  <div className="flex items-center justify-between gap-2">
                    <DialogTitle className="text-lg font-bold text-deep-forest dark:text-foreground">
                      {tl('Quick Actions', 'Tindakan Pantas')}: #{quickActionEvent?.invoiceNo || quickActionEvent?.id?.slice(0, 8).toUpperCase()}
                    </DialogTitle>
                    {quickActionEvent && (
                      <OrderStatusBadge status={quickActionEvent.status} language={language} />
                    )}
                  </div>
                  <DialogDescription className="text-muted-foreground font-medium">
                    {isAdmin ? (quickActionEvent?.to || quickActionEvent?.name) : tl('Corporate Catering Event', 'Acara Katering Korporat')} • {quickActionEvent?.guests || quickActionEvent?.quantity || 0} {tl('Pax', 'Orang')}
                  </DialogDescription>
                </DialogHeader>
              </div>

              <div className="p-3 sm:p-4 grid gap-2">
                <Button
                  variant="outline"
                  className="w-full justify-start py-5 text-deep-forest dark:text-foreground hover:bg-card dark:hover:bg-secondary cursor-pointer"
                  onClick={async () => {
                    if (quickActionEvent) {
                      await triggerLightImpact();
                      setSelectedOrder(quickActionEvent);
                      setQuickActionEvent(null);
                    }
                  }}
                >
                  <Eye className="w-4 h-4 mr-3 text-crisp-carrot" />
                  {tl('View Event Details', 'Lihat Butiran Acara')}
                </Button>

                <Button
                  variant="outline"
                  className="w-full justify-start py-5 text-foreground hover:bg-card dark:hover:bg-secondary cursor-pointer"
                  onClick={() => {
                    if (quickActionEvent) {
                      handleCopyEventSummary(quickActionEvent);
                    }
                  }}
                >
                  <Copy className="w-4 h-4 mr-3 text-blue-500" />
                  {tl('Copy Event Summary', 'Salin Ringkasan Acara')}
                </Button>

                <Button
                  variant="outline"
                  className="w-full justify-start py-5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 cursor-pointer"
                  onClick={() => {
                    if (quickActionEvent) {
                      handleShareWhatsApp(quickActionEvent);
                    }
                  }}
                >
                  <Share2 className="w-4 h-4 mr-3 text-emerald-600" />
                  {tl('Share on WhatsApp', 'Kongsi ke WhatsApp')}
                </Button>

                {selectedDay && (
                  <Button
                    variant="outline"
                    className="w-full justify-start py-5 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 cursor-pointer"
                    onClick={() => {
                      const dateStr = format(selectedDay, 'yyyy-MM-dd');
                      setQuickActionEvent(null);
                      navigate('/order', { state: { bookingDate: dateStr } });
                    }}
                  >
                    <CalendarPlus className="w-4 h-4 mr-3 text-amber-600" />
                    {tl('Book Another Event on this Date', 'Tempah Acara Baru pada Tarikh Ini')}
                  </Button>
                )}

                {isAdmin && quickActionEvent && (
                  <>
                    <div className="h-px bg-secondary my-1" />

                    {quickActionEvent.status === 'pending' && quickActionEvent.id && (
                      <Button
                        variant="outline"
                        className="w-full justify-start py-5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950 border-emerald-200 dark:border-emerald-900 font-bold cursor-pointer"
                        onClick={() => {
                          if (quickActionEvent.id) {
                            handleQuickUpdateStatus(quickActionEvent.id, 'approved');
                            setQuickActionEvent(null);
                          }
                        }}
                      >
                        <Check className="w-4 h-4 mr-3 text-emerald-600" />
                        {tl('Approve Catering Event', 'Luluskan Acara Katering')}
                      </Button>
                    )}

                    {quickActionEvent.status === 'approved' && quickActionEvent.id && hasPositiveOrderPricing(quickActionEvent) && (
                      <Button
                        variant="outline"
                        className="w-full justify-start py-5 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950 border-indigo-200 dark:border-indigo-900 font-bold cursor-pointer"
                        onClick={() => {
                          if (quickActionEvent.id) {
                            handleQuickUpdateStatus(quickActionEvent.id, 'billed');
                            setQuickActionEvent(null);
                          }
                        }}
                      >
                        <FileSpreadsheet className="w-4 h-4 mr-3 text-indigo-600" />
                        {tl('Mark as Billed', 'Tandakan Sebagai Dibilkan')}
                      </Button>
                    )}

                    <Button
                      variant="outline"
                      className="w-full justify-start py-5 text-deep-forest dark:text-foreground hover:bg-card dark:hover:bg-secondary cursor-pointer"
                      onClick={() => {
                        const orderId = quickActionEvent.id;
                        setQuickActionEvent(null);
                        navigate('/admin', { state: { highlightOrderId: orderId } });
                      }}
                    >
                      <ExternalLink className="w-4 h-4 mr-3 text-muted-foreground" />
                      {tl('Open in Admin Dashboard', 'Buka di Papan Pemuka Admin')}
                    </Button>
                  </>
                )}

                {!isAdmin && currentUser && (
                  <Button
                    variant="outline"
                    className="w-full justify-start py-5 text-deep-forest dark:text-foreground hover:bg-card dark:hover:bg-secondary cursor-pointer"
                    onClick={() => {
                      const path = memberBookingPath(quickActionEvent?.id);
                      setQuickActionEvent(null);
                      navigate(path);
                    }}
                  >
                    <UserIcon className="w-4 h-4 mr-3 text-muted-foreground" />
                    {tl('View in My Profile', 'Lihat di Profil Saya')}
                  </Button>
                )}
              </div>
            </DialogContent>
          </Dialog>

          <AuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            initialMode="signin"
          />

        </div>
      </CustomerPageLayout>
    </ErrorBoundary>
  );
}

