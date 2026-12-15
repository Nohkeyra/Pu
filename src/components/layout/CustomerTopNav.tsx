import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, Moon, Sun } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { triggerLightImpact } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { prefetchCustomerRoute, useCustomerNavigation } from '@/hooks/ui/useCustomerNavigation';

/**
 * Web-only primary navigation for customer pages. Wide screens show the links inline in
 * the header; narrower screens collapse them behind one menu button. The APK never renders
 * this: it keeps BottomNavigation as its only primary navigation.
 */
export function CustomerTopNavLinks() {
  const { t } = useLanguage();
  const { items, currentId } = useCustomerNavigation();
  return (
    <nav id="customer-top-navigation" aria-label={t('nav_main_label')} className="customer-top-nav">
      {items.map(item => (
        <Link
          key={item.id}
          to={item.path}
          aria-current={currentId === item.id ? 'page' : undefined}
          className="customer-top-nav-link"
          onMouseEnter={() => prefetchCustomerRoute(item.path)}
          onFocus={() => prefetchCustomerRoute(item.path)}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export function CustomerNavMenu() {
  const { t, language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();
  const { items, currentId } = useCustomerNavigation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button" variant="ghost" size="icon"
          className="customer-header-icon customer-nav-menu-button"
          aria-label={t('nav_menu_open')}
          onClick={() => { void triggerLightImpact(); }}
        >
          <Menu aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="customer-nav-sheet">
        <DialogHeader className="customer-nav-sheet-header">
          <DialogTitle>{t('nav_menu_title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('nav_menu_description')}</DialogDescription>
        </DialogHeader>
        <nav aria-label={t('nav_main_label')} className="customer-nav-sheet-links">
          {items.map(({ id, icon: Icon, label, path }) => (
            <Link
              key={id}
              to={path}
              aria-current={currentId === id ? 'page' : undefined}
              className="customer-nav-sheet-link"
              onTouchStart={() => prefetchCustomerRoute(path)}
              onClick={() => setOpen(false)}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="customer-nav-sheet-prefs">
          <div className="customer-nav-sheet-pref">
            <span className="customer-nav-sheet-pref-label" id="customer-nav-language">{t('nav_language')}</span>
            <div role="group" aria-labelledby="customer-nav-language" className="customer-nav-segments">
              {(['bm', 'en'] as const).map(code => (
                <button
                  key={code} type="button"
                  aria-pressed={language === code}
                  className={cn('customer-nav-segment', language === code && 'is-active')}
                  onClick={() => { void triggerLightImpact(); setLanguage(code); }}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="customer-nav-sheet-pref">
            <span className="customer-nav-sheet-pref-label" id="customer-nav-theme">{t('nav_theme')}</span>
            <div role="group" aria-labelledby="customer-nav-theme" className="customer-nav-segments">
              {(['light', 'dark'] as const).map(value => {
                const Icon = value === 'light' ? Sun : Moon;
                return (
                  <button
                    key={value} type="button"
                    aria-pressed={theme === value}
                    className={cn('customer-nav-segment', theme === value && 'is-active')}
                    onClick={() => { void triggerLightImpact(); setTheme(value); }}
                  >
                    <Icon aria-hidden="true" />
                    <span>{t(value === 'light' ? 'nav_theme_light' : 'nav_theme_dark')}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
