import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, CheckCircle, Languages, Loader2, LogOut, Moon, RefreshCw, Settings, Sun, UserRound } from 'lucide-react';
import { TransparentLogo } from '@/components/brand/TransparentLogo';
import { getAssetUrl } from '@/lib/utils';

interface AdminHeaderProps {
  language: 'en' | 'bm';
  theme: string;
  title: string;
  toggleTheme: () => void;
  calendarState: { ok: boolean; error?: string; loading: boolean };
  onToggleLanguage: () => void;
  onRefresh: () => void;
  refreshDisabled: boolean;
  onLogout: () => void | Promise<void>;
  navigate: (path: string) => void;
  t: (key: string) => string;
}

/**
 * The bar keeps only the actions used every visit (calendar status and
 * refresh). Language, theme, settings and log out sit in one account menu, so
 * log out is never a single stray tap away.
 */
export function AdminHeader({
  language, theme, title, toggleTheme, calendarState, onToggleLanguage, onRefresh, refreshDisabled, onLogout, navigate, t,
}: AdminHeaderProps) {
  const isDark = theme === 'dark';
  const calendarNeedsSetup = !calendarState.loading && !calendarState.ok;
  const CalendarIcon = calendarState.loading ? Loader2 : calendarState.ok ? CheckCircle : AlertTriangle;
  const calendarLabel = t(calendarState.loading ? 'admin_calendar_checking' :
    calendarState.ok ? 'admin_calendar_synced' : 'admin_calendar_setup');

  return (
    <header className="admin-topbar">
      <span className="admin-breadcrumb">Admin <span aria-hidden="true">/</span> <strong>{title}</strong></span>
      <div className="admin-mobile-brand">
        <TransparentLogo src={getAssetUrl('/assets/brand/wawasan_logo.png')} alt="" className="admin-brand-logo" />
        <span className="font-artistic">Restoran Wawasan</span>
      </div>
      <div className="admin-header-tools">
        <button type="button" className="admin-control admin-calendar-status" onClick={() => navigate('/settings')}
          aria-label={calendarLabel} title={calendarState.error || calendarLabel}>
          <CalendarIcon size={16} aria-hidden="true" />
          <span>{calendarLabel}</span>
        </button>
        <button type="button" className="admin-control" onClick={onRefresh} disabled={refreshDisabled}
          aria-label={t('admin_refresh')} title={t('admin_refresh')}>
          <RefreshCw size={16} aria-hidden="true" />
        </button>
        <AdminAccountMenu
          label={t('admin_account_menu')}
          attention={calendarNeedsSetup}
          items={[
            ...(calendarNeedsSetup ? [{
              key: 'calendar', icon: AlertTriangle, label: calendarLabel, tone: 'warning' as const,
              onSelect: () => navigate('/settings'),
            }] : []),
            {
              key: 'language', icon: Languages, label: t('admin_language'),
              lang: language === 'bm' ? 'en' : 'ms', onSelect: onToggleLanguage,
            },
            {
              key: 'theme', icon: isDark ? Sun : Moon, label: t(isDark ? 'admin_light_theme' : 'admin_dark_theme'),
              onSelect: toggleTheme,
            },
            { key: 'settings', icon: Settings, label: t('nav_settings'), onSelect: () => navigate('/settings') },
            { key: 'logout', icon: LogOut, label: t('admin_logout'), tone: 'danger', separated: true, onSelect: () => { void onLogout(); } },
          ]}
        />
      </div>
    </header>
  );
}

interface AccountMenuItem {
  key: string;
  icon: typeof Settings;
  label: string;
  lang?: string;
  tone?: 'warning' | 'danger';
  separated?: boolean;
  onSelect: () => void;
}

/** Menu items that are shown; CSS hides the calendar item where the bar has it. */
const visibleItems = (menu: HTMLElement | null) =>
  [...(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])].filter((item) => item.getClientRects().length > 0);

function AdminAccountMenu({ label, attention, items }: { label: string; attention: boolean; items: AccountMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    visibleItems(menu.current)[0]?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const focusable = visibleItems(event.currentTarget);
    const index = focusable.indexOf(document.activeElement as HTMLButtonElement);
    const move = (next: number) => { event.preventDefault(); focusable[(next + focusable.length) % focusable.length]?.focus(); };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(focusable.length - 1);
    else if (event.key === 'Escape') { event.preventDefault(); close(true); }
    else if (event.key === 'Tab') close(false);
  };

  return (
    <div ref={root} className="admin-account">
      <button
        ref={trigger}
        type="button"
        className="admin-control admin-account-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={label}
        onClick={() => (open ? close(true) : setOpen(true))}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); setOpen(true); }
        }}
      >
        <UserRound size={16} aria-hidden="true" />
        {attention && <span className="admin-account-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div ref={menu} id={menuId} role="menu" aria-label={label} className="admin-account-menu" onKeyDown={onMenuKey}>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                tabIndex={-1}
                lang={item.lang}
                data-tone={item.tone}
                data-item={item.key}
                data-separated={item.separated || undefined}
                className="admin-account-item"
                onClick={() => { close(true); item.onSelect(); }}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
