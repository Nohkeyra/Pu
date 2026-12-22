import { DEFAULT_MENU_ITEMS, type FeaturedMenuItem, type MenuItem } from '@/constants/menu';

/**
 * The landing page's "Starting from" price is the catering price of the live menu item
 * the card shows (audit M10, Noh chose catering prices). Before the menu loads, or if it
 * cannot be read, it falls back to the same item in the default catering menu.
 */
export function featuredMenuPrice(item: FeaturedMenuItem, liveMenu: readonly MenuItem[] | null | undefined): number {
  const live = liveMenu?.find((entry) => entry.id === item.menuId);
  if (live && typeof live.price === 'number' && Number.isFinite(live.price) && live.price > 0) return live.price;
  const fallback = DEFAULT_MENU_ITEMS.find((entry) => entry.id === item.menuId);
  return fallback?.price ?? item.price;
}
