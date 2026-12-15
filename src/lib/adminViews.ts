// Single source for the admin workspace views selected by the `?view=` URL parameter.
export const ADMIN_VIEWS = ['today', 'orders', 'schedule', 'more', 'menu', 'payment-advice'] as const;

export type AdminView = (typeof ADMIN_VIEWS)[number];

/** Pages opened from the More destination (More stays highlighted and shows "Back to More"). */
const MORE_SUBPAGES: ReadonlySet<AdminView> = new Set<AdminView>(['menu', 'payment-advice']);

export function parseAdminView(value: string | null): AdminView {
  return (ADMIN_VIEWS as readonly string[]).includes(value ?? '') ? value as AdminView : 'today';
}

export function isAdminMoreSubpage(view: AdminView): boolean {
  return MORE_SUBPAGES.has(view);
}

/** Bottom/side navigation destination that is marked current for a view. */
export function adminNavigationDestination(view: AdminView): Exclude<AdminView, 'menu' | 'payment-advice'> {
  return isAdminMoreSubpage(view) ? 'more' : view as Exclude<AdminView, 'menu' | 'payment-advice'>;
}

/** LanguageContext key for the page title of a view. */
export function adminViewTitleKey(view: AdminView): string {
  return `admin_${view.replace(/-/g, '_')}`;
}
