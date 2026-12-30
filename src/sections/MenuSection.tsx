import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronDown, Coffee, Flame, Search, Sparkles, UtensilsCrossed, X } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { MENU_ITEMS, type FeaturedMenuItem, type MenuItem } from '@/constants/menu';
import { fetchWithCache, getApiUrl } from '@/lib/api';
import { featuredMenuPrice } from '@/lib/featuredMenuPrice';
import ResponsiveImage from '@/components/ui/ResponsiveImage';
import { triggerLightImpact } from '@/lib/haptics';
import { cardTilt } from '@/hooks/ui/useLandingMotion';

const MenuCard = React.memo(
  ({ item, bm, featured, price, onOrder }: { item: FeaturedMenuItem; bm: boolean; featured: boolean; price: number; onOrder: () => void }) => (
    <article className={featured ? 'landing-menu-card is-featured' : 'landing-menu-card'} {...cardTilt}>
      <div className="landing-menu-photo">
        <ResponsiveImage
          src={item.image || ''}
          alt={bm ? item.nameBm : item.nameEn}
          aspectRatio="4/3"
          width={featured ? 900 : 600}
          height={featured ? 675 : 450}
          sizes={featured ? '(max-width: 767px) 100vw, 66vw' : '(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw'}
          containerClassName="w-full h-full"
        />
        {item.tags?.includes('signature') && (
          <span className="landing-menu-badge">
            <Sparkles size={12} aria-hidden="true" />
            {bm ? 'Pilihan Wawasan' : 'Wawasan favourite'}
          </span>
        )}
      </div>
      <div className="landing-menu-overlay">
        <div className="landing-menu-body">
          <h3>{bm ? item.nameBm : item.nameEn}</h3>
          <p>{bm ? item.descBm : item.descEn}</p>
        </div>
        <div className="landing-menu-footer">
          <span>
            <small>{bm ? 'Harga bermula' : 'Starting from'}</small>
            <strong>RM {price.toFixed(2)}</strong>
          </span>
          <button
            type="button"
            onClick={onOrder}
            aria-label={bm ? `Tempah katering: ${item.nameBm}` : `Order catering: ${item.nameEn}`}
          >
            <span>{bm ? 'Tempah' : 'Order'}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  )
);

/** Dishes on show before "See all", so the landing page stays short (owner, 2026-12-30). */
const FIRST_DISHES = 4;

export default function MenuSection() {
  const { t, language } = useLanguage();
  const bm = language === 'bm';
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const [showAll, setShowAll] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  // "Starting from" follows the live catering menu (audit M10); the defaults show until it loads.
  const [liveMenu, setLiveMenu] = useState<MenuItem[] | null>(null);
  useEffect(() => {
    let active = true;
    fetchWithCache<{ menuItems?: MenuItem[] }>(getApiUrl('/api/menu'), undefined, 120000)
      .then((data) => { if (active && Array.isArray(data?.menuItems)) setLiveMenu(data.menuItems); })
      .catch(() => { /* keep the default catering prices */ });
    return () => { active = false; };
  }, []);
  const clearSearch = () => {
    setSearchQuery('');
    searchInput.current?.focus();
  };
  const categories = [
    { id: 'all', label: bm ? 'Semua sajian' : 'All dishes', icon: UtensilsCrossed },
    { id: 'food', label: bm ? 'Makanan' : 'Foods', icon: Flame },
    { id: 'drinks', label: bm ? 'Minuman' : 'Drinks', icon: Coffee },
  ];
  const items = useMemo(
    () =>
      MENU_ITEMS.filter((item) => {
        const categoryMatches =
          activeCategory === 'all' ||
          (activeCategory === 'food' && item.category !== 'drinks') ||
          (activeCategory === 'drinks' && item.category === 'drinks');
        const query = searchQuery.trim().toLowerCase();
        return (
          categoryMatches &&
          (!query ||
            [item.nameEn, item.nameBm, item.descEn, item.descBm].some((value) =>
              value.toLowerCase().includes(query)
            ))
        );
      }),
    [activeCategory, searchQuery]
  );
  // A search shows every match; the short list is only for browsing.
  const searching = Boolean(searchQuery.trim());
  const canCollapse = !searching && items.length > FIRST_DISHES;
  const collapsed = canCollapse && !showAll;
  const shown = collapsed ? items.slice(0, FIRST_DISHES) : items;
  const toggleAll = () => {
    void triggerLightImpact();
    setShowAll(!showAll);
    // Folding the list moves everything up, so the button is brought back into view.
    if (showAll) requestAnimationFrame(() => moreButton.current?.scrollIntoView?.({ block: 'center' }));
  };
  const order = () => {
    void triggerLightImpact();
    navigate('/order');
  };

  return (
    <section id="menu" className="landing-menu-section" tabIndex={-1} aria-labelledby="landing-menu-title">
      <div className="content-container">
        <div className="landing-section-heading">
          <div>
            <p className="landing-eyebrow">{bm ? 'DIPILIH UNTUK ANDA' : 'PICKED FOR YOU'}</p>
            <h2 id="landing-menu-title" className="landing-section-title">{t('menu_title')}</h2>
            <p className="landing-section-lede">{t('menu_subtitle')}</p>
          </div>
        </div>
        <div className="landing-menu-toolbar">
          <div
            className="landing-menu-categories"
            role="group"
            aria-label={bm ? 'Kategori menu' : 'Menu categories'}
          >
            {categories.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={activeCategory === id}
                onClick={() => {
                  void triggerLightImpact();
                  setActiveCategory(id);
                  setShowAll(false);
                }}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <div className="landing-menu-search">
            <label htmlFor="landing-menu-search" className="sr-only">
              {bm ? 'Cari sajian' : 'Search dishes'}
            </label>
            <Search size={17} aria-hidden="true" />
            <input
              id="landing-menu-search"
              ref={searchInput}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={bm ? 'Cari sajian kegemaran…' : 'Find your favourite…'}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label={bm ? 'Kosongkan carian' : 'Clear search'}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <p className="landing-menu-count" role="status">
          {bm ? `${items.length} pilihan sajian` : `${items.length} dishes to explore`}
        </p>
        {items.length ? (
          <div id="landing-menu-grid" className={collapsed ? 'landing-menu-grid is-short' : 'landing-menu-grid'}>
            {shown.map((item, index) => (
              <MenuCard
                key={item.id}
                item={item}
                bm={bm}
                price={featuredMenuPrice(item, liveMenu)}
                featured={index === 0 && items.length >= 3 && !searching && (activeCategory === 'all' || collapsed)}
                onOrder={order}
              />
            ))}
          </div>
        ) : (
          <div className="landing-menu-empty">
            <Search size={26} aria-hidden="true" />
            <h3>{bm ? 'Sajian tidak ditemui' : 'No dishes found'}</h3>
            <p>
              {bm
                ? 'Cuba nama lain atau lihat semula semua sajian.'
                : 'Try a different name or explore all dishes again.'}
            </p>
            <button
              type="button"
              onClick={() => {
                clearSearch();
                setActiveCategory('all');
              }}
            >
              {bm ? 'Lihat semua sajian' : 'Show all dishes'}
            </button>
          </div>
        )}
        {canCollapse && (
          <button
            ref={moreButton}
            type="button"
            className="landing-menu-more"
            aria-expanded={showAll}
            aria-controls="landing-menu-grid"
            onClick={toggleAll}
          >
            {showAll ? t('menu_show_less') : `${t('menu_show_all')} (${items.length})`}
            <ChevronDown size={18} aria-hidden="true" />
          </button>
        )}
        <div className="landing-order-callout">
          <div>
            <p className="landing-eyebrow">{bm ? 'UNTUK MAJLIS ANDA' : 'FOR YOUR GATHERING'}</p>
            <h3>
              {bm
                ? 'Anda rancang majlis. Kami sediakan sajian.'
                : 'You plan the occasion. We bring the flavour.'}
            </h3>
            <p>
              {bm
                ? 'Teroka menu dan mulakan tempahan katering. Log masuk serta sahkan e-mel sebelum menghantar permohonan.'
                : 'Explore the menu and start your catering order. Sign in and verify your email to send your request.'}
            </p>
          </div>
          <Link to="/order" className="landing-button landing-button-primary">
            {bm ? 'Mulakan tempahan' : 'Start your order'}
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
