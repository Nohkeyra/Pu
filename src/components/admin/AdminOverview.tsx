import { useMemo, useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { ArrowRight, BellRing, CalendarDays, CheckCircle2, ChevronRight, CirclePlus, FileWarning, MailWarning, MapPin, RefreshCw, Truck, Users, XCircle } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import {
  adminSessions, getAdminAgenda, matchesAdminOrderFilter, type AdminScheduleRange,
} from '@/lib/adminOrderFilters';
import { isSelfPickup, orderPlace } from '@/lib/orderCharges';
import { getDeliveryStage } from '@/lib/riderTracking';
import { OrderStatusBadge } from '@/components/order/OrderStatusBadge';
import type { Order } from '@/types';

interface AdminOverviewProps {
  orders: Order[];
  today: string;
  range: AdminScheduleRange;
  onRangeChange: (range: AdminScheduleRange) => void;
  conflictIds: ReadonlySet<string>;
  onOpenOrder: (order: Order) => void;
  onOpenOrders: (filter: string) => void;
  onOpenDelivery: (order: Order) => void;
  onOpenSchedule: () => void;
  compact?: boolean;
}

/** Count only actual data changes; expose the authoritative value to assistive tech. */
function MetricNumber({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const current = useRef(value);
  useEffect(() => {
    if (reduced || current.current === value) { current.current = value; setDisplay(value); return; }
    const animation = animate(current.current, value, { duration: 0.3, ease: 'easeOut', onUpdate: next => { current.current = next; setDisplay(Math.round(next)); } });
    return () => animation.stop();
  }, [value, reduced]);
  return <strong><span className="sr-only">{value}</span><span aria-hidden="true">{reduced ? value : display}</span></strong>;
}

const actionFilters = [
  { filter: 'pending', icon: CirclePlus, tone: 'amber' },
  { filter: 'pricing', icon: FileWarning, tone: 'amber' },
  { filter: 'cancel_requested', icon: XCircle, tone: 'red' },
  { filter: 'conflict', icon: RefreshCw, tone: 'blue' },
  { filter: 'email_failed', icon: MailWarning, tone: 'red' },
  { filter: 'payment_due', icon: BellRing, tone: 'amber' },
] as const;

function OverviewPanel({ className, title, subtitle, action, children }: {
  className: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`admin-overview-panel ${className}`}>
      <div className="admin-panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function AdminOverview({
  orders, today, range, onRangeChange, conflictIds, onOpenOrder, onOpenOrders, onOpenDelivery, onOpenSchedule, compact = false,
}: AdminOverviewProps) {
  const { t, language } = useLanguage();
  const todayAgenda = useMemo(() => getAdminAgenda(orders, today, 'today'), [orders, today]);
  const rangeAgenda = useMemo(() => getAdminAgenda(orders, today, range), [orders, today, range]);
  const agenda = compact ? todayAgenda : rangeAgenda;
  const deliveries = orders.filter((order) => matchesAdminOrderFilter(order, 'in_transit', today));
  const shown = compact ? agenda.events.slice(0, 4) : agenda.events;
  const lead = shown.find(({ order }) => !matchesAdminOrderFilter(order, 'in_transit', today) &&
    !['completed', 'delivered'].includes(order.status || '') && getDeliveryStage(order) !== 'delivered') ?? shown[0];

  const locale = language === 'bm' ? 'ms-MY' : 'en-MY';
  const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' });
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'Asia/Kuala_Lumpur' });
  const todayDate = new Date(`${today}T00:00:00+08:00`);
  const count = (filter: string) => orders.filter((order) => matchesAdminOrderFilter(order, filter, today, conflictIds)).length;
  // Only what has something waiting is listed; an empty list says so plainly.
  const actions = actionFilters.map((action) => ({ ...action, total: count(action.filter) })).filter(({ total }) => total > 0);
  const rangeControls = (
    <div className="admin-range" role="group" aria-label={t('admin_event_schedule')}>
      {(['today', 'tomorrow', 'week'] as const).map((value) => (
        <button key={value} type="button" aria-pressed={range === value} onClick={() => onRangeChange(value)}>
          {t(`admin_${value}`)}
        </button>
      ))}
    </div>
  );
  const schedule = (
    <OverviewPanel className="admin-agenda" title={t(compact ? 'admin_events_today' : 'admin_event_schedule')}
      subtitle={`${agenda.events.length} ${t(agenda.events.length === 1 ? 'admin_event_single' : 'admin_events')} · ${agenda.pax} ${t(agenda.pax === 1 ? 'admin_event_guest_single' : 'admin_event_guests')}`}
      action={compact ? undefined : rangeControls}>
      {agenda.events.length > 0 && <dl className="admin-meal-grid">
        {adminSessions.map((session) => (
          <div key={session}>
            <dt>{t(`admin_${session}`)}</dt>
            <dd>{agenda.sessions[session]} <small>pax</small></dd>
          </div>
        ))}
      </dl>}
      {shown.length ? (
        <ul className="admin-event-list">
          {shown.map((event) => (
            <li key={event.order.id || event.order.orderId} className={event === lead ? 'admin-mobile-lead' : undefined}>
              <button type="button" className="admin-event-row" onClick={() => onOpenOrder(event.order)}>
                <span className="admin-event-time">
                  <strong>{event.time || '—'}</strong>
                  <small>{shortDate.format(new Date(`${event.date}T00:00:00+08:00`))}</small>
                </span>
                <span className="admin-event-info">
                  <strong>{event.order.to || event.order.name || t('admin_client_missing')}</strong>
                  <small>{[
                    `${event.pax} pax`,
                    ...event.sessions.map((session) => t(`admin_${session}`)),
                    isSelfPickup(event.order.delivery) ? t('admin_pickup') : '',
                  ].filter(Boolean).join(' · ')}</small>
                </span>
                <span className="admin-event-status"><OrderStatusBadge status={event.order.status} language={language} /></span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="admin-overview-empty">{t(compact ? 'admin_no_events_today' : 'admin_no_events')}</p>}
      {compact && <div className="admin-panel-footer"><button type="button" className="admin-text-button" onClick={onOpenSchedule}>{t('admin_open_schedule')} <ArrowRight size={15} /></button></div>}
    </OverviewPanel>
  );

  if (!compact) return schedule;

  return (
    <div className="admin-today">
      <section className="admin-hero">
        <div>
          <p><CalendarDays size={16} aria-hidden="true" /> <time dateTime={today}>{fullDate.format(todayDate)}</time></p>
          <h1>{t('admin_today')}</h1>
        </div>
        <div className="admin-hero-actions">
          <button type="button" className="admin-hero-button" onClick={() => onOpenOrders('all')}>
            {t('admin_open_orders')} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </section>
      <section className="admin-metrics" aria-label={t('admin_overview')}>
        {[
          { value: todayAgenda.events.length, label: 'admin_events_today', icon: CalendarDays, filter: 'scheduled', tone: 'neutral' },
          { value: todayAgenda.pax, label: 'admin_guests_today', icon: Users, filter: 'scheduled', tone: 'amber' },
          { value: deliveries.length, label: 'admin_filter_in_transit', icon: Truck, filter: 'in_transit', tone: 'blue' },
        ].map(({ value, label, icon: Icon, filter, tone }) => (
          <button key={label} type="button" className="admin-metric" onClick={() => onOpenOrders(filter)}>
            <span className="admin-tone-icon" data-tone={tone}><Icon size={19} aria-hidden="true" /></span>
            <span><MetricNumber value={value} /><small>{t(label)}</small></span>
            <ChevronRight className="admin-metric-arrow" size={16} aria-hidden="true" />
          </button>
        ))}
      </section>
      <div className="admin-workspace">
        <OverviewPanel className="admin-actions" title={t('admin_needs_attention')}>
          {actions.length ? <ul className="admin-action-list">
            {actions.map(({ filter, icon: Icon, tone, total }) => (
              <li key={filter}>
                <button type="button" className="admin-action-row" onClick={() => onOpenOrders(filter)}>
                  <span className="admin-tone-icon" data-tone={tone}><Icon size={18} aria-hidden="true" /></span>
                  <span>{t(`admin_filter_${filter}`)}</span>
                  <strong>{total}</strong>
                  <ChevronRight className="admin-action-arrow" size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul> : (
            <p className="admin-overview-empty admin-all-clear" role="status">
              <CheckCircle2 size={16} aria-hidden="true" /> {t('admin_all_clear')}
            </p>
          )}
        </OverviewPanel>
        {schedule}
        <OverviewPanel className="admin-deliveries" title={t('admin_filter_in_transit')} action={deliveries.length > 1 && (
          <button type="button" className="admin-text-button" onClick={() => onOpenOrders('in_transit')}>{t('admin_view_all')} <ArrowRight size={15} /></button>
        )}>
          {deliveries.length ? (
            <ul className="admin-delivery-list">
              {deliveries.map((order) => (
                <li key={order.id || order.orderId}>
                  <button type="button" className="admin-action-row" onClick={() => onOpenDelivery(order)}>
                    <span className="admin-tone-icon" data-tone="blue"><MapPin size={18} aria-hidden="true" /></span>
                    <span className="admin-event-info">
                      <strong>{order.to || order.name || t('admin_client_missing')}</strong>
                      <small>{orderPlace(order, language === 'bm') || t('admin_location_missing')}</small>
                    </span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="admin-overview-empty">{t('admin_no_deliveries')}</p>}
        </OverviewPanel>
      </div>
    </div>
  );
}
