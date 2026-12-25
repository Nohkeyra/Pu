import type { MenuItem } from '@/constants/menu';
import type { OrderState } from '@/components/order/OrderForm';
import { SAVED_COMPANIES } from '@/constants/companies';
import { resolvePetronasCompany, resolveVerifiedPetronasCode } from './petronasAutofill';
import { toISODateString } from './dateUtils';
import { mealGuestsFromOrder, syncMealGuests } from './formMealPax';
import { splitPcs, startPcs } from './dishPcs';
import { isEmptyMenuTitle } from '@/services/orderCalculation';

type CatalogItem = MenuItem & { name?: string };
type MenuSelection = Pick<OrderState, 'dishes' | 'customMenu'>;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const normalize = (value: unknown) => text(value).normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('en');
const categories: Record<string, string> = {
  sarapan: 'breakfast', breakfast: 'breakfast', tengahari: 'lunch', 'tengah hari': 'lunch',
  lunch: 'lunch', 'hi tea': 'hi tea', 'hi-tea': 'hi tea', hitea: 'hi tea', hi_tea: 'hi tea',
  // Old orders listed vegetables in their own section; the menu now keeps them with the food.
  minuman: 'drinks', drinks: 'drinks', sayuran: 'legacy', vegetables: 'legacy',
  'lauk utama': 'legacy', 'menu lain': 'custom', 'custom menu': 'custom',
};

function categoryFor(value: unknown): string | undefined {
  const key = normalize(value);
  return Object.prototype.hasOwnProperty.call(categories, key) ? categories[key] : undefined;
}

export function restoreReorderMeals(value: unknown): OrderState['mealTypes'] {
  if (!Array.isArray(value)) return [];
  const result: OrderState['mealTypes'] = [];
  for (const meal of value) {
    const category = categoryFor(meal);
    const mapped = category === 'breakfast' ? 'sarapan' : category === 'lunch' ? 'tengahari' :
      category === 'hi tea' || meal === 'tea_break' ? 'hitea' : null;
    if (mapped && !result.includes(mapped)) result.push(mapped);
  }
  return result;
}

function matchesCategory(item: CatalogItem, category?: string) {
  if (!category) return true;
  // Older orders label main dishes without distinguishing the serving session.
  if (category === 'legacy') return item.category !== 'drinks';
  return item.category === category;
}

/** Restore exact menu names from the persisted section format; never match empty strings
 * or guess a substring. The current catalog provides current IDs and metadata.
 * Keep previously recognized but unavailable items so the existing availability guard
 * can ask the customer to review them. Unknown or ambiguous names remain visible as text.
 */
export function restoreReorderMenu(
  order: Record<string, unknown>, catalog: readonly CatalogItem[], fallback: readonly CatalogItem[] = [],
): MenuSelection {
  const dishes = new Map<string, CatalogItem>();
  const unresolved: string[] = [];
  const explicitCustom: string[] = [];
  const meals = restoreReorderMeals(order.meals);
  const match = (text: string, category?: string) => {
    const { name, pcs } = splitPcs(text);
    const key = normalize(name);
    if (!key) return;
    const find = (items: readonly CatalogItem[]) => {
      const matches = items.filter(item => matchesCategory(item, category) &&
        [item.nameBm, item.nameEn, item.name].some(alias => normalize(alias) === key));
      const unique = [...new Map(matches.map(item => [item.id, item])).values()];
      if (unique.length <= 1 || (category && category !== 'legacy')) return unique;
      const narrowed = unique.filter(item =>
        (item.category === 'breakfast' && meals.includes('sarapan')) ||
        (item.category === 'lunch' && meals.includes('tengahari')) ||
        (item.category === 'hi tea' && meals.includes('hitea')));
      return narrowed.length === 1 ? narrowed : unique;
    };
    const current = find(catalog);
    const candidates = current.length ? current : find(fallback);
    if (candidates.length !== 1) { unresolved.push(text); return; }
    const item = candidates[0];
    dishes.set(item.id, startPcs({ ...item, pcsPerPax: pcs }, item));
  };

  const menu = text(order.menu);
  if (menu && !isEmptyMenuTitle(menu)) {
    let category: string | undefined;
    const sections = menu.split(/\s*\|\s*/);
    for (let i = 0; i < sections.length; i++) {
      const section = sections[i];
      const header = /^([^:]+):\s*(.*)$/s.exec(section);
      const recognized = header ? categoryFor(header[1]) : undefined;
      if (recognized === 'custom') {
        explicitCustom.push([header![2], ...sections.slice(i + 1)].join(' | ').trim());
        break;
      }
      if (recognized) category = recognized;
      const body = recognized ? header![2] : section;
      for (const name of body.split(/\s*,\s*/)) match(name, category);
    }
  } else if (!menu) {
    for (const [items, category] of [[order.dishes, undefined], [order.veggies, 'legacy']] as const) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (typeof item === 'string') match(item, category);
        else if (item && typeof item === 'object') {
          const data = item as Record<string, unknown>;
          const found = [...catalog, ...fallback].find(entry => entry.id === data.id && matchesCategory(entry, category));
          if (found) dishes.set(found.id, startPcs({ ...found, pcsPerPax: data.pcsPerPax }, found));
          else match(text(data.nameBm) || text(data.nameEn) || text(data.name), category);
        }
      }
    }
  }
  if (!explicitCustom.length && text(order.customMenu)) explicitCustom.push(text(order.customMenu));
  const custom = [...explicitCustom, ...unresolved].filter((name) => name && !isEmptyMenuTitle(name));
  return {
    dishes: [...dishes.values()],
    customMenu: [...new Map(custom.map(value => [normalize(value), value])).values()].join(', '),
  };
}

/** Update only the untouched menu seed when the first live catalog arrives.
 * Never overwrite user edits or non-menu fields; later catalog retries do not rehydrate.
 */
export function reconcileReorderMenu(
  previous: OrderState, seed: MenuSelection, restored: MenuSelection,
): OrderState {
  const sameIds = (a: MenuSelection['dishes'], b: MenuSelection['dishes']) =>
    a.length === b.length && a.every((item, index) => item.id === b[index].id && item.pcsPerPax === b[index].pcsPerPax);
  if (!sameIds(previous.dishes, seed.dishes) || previous.customMenu !== seed.customMenu) return previous;
  return { ...previous, ...restored };
}

export function restoreReorderState(order: Record<string, unknown>, catalog: readonly CatalogItem[]): Partial<OrderState> {
  const company = text(order.to);
  const personal = normalize(company) === 'majlis persendirian';
  const known = !personal && Boolean(company && (SAVED_COMPANIES.includes(company) || resolvePetronasCompany(company)));
  const corporate = Boolean(company && !personal);
  const quantity = typeof order.quantity === 'number' || typeof order.quantity === 'string' ? Number(order.quantity) : NaN;
  const guests = Number.isFinite(quantity) && quantity > 0 ? Math.min(5000, Math.max(1, Math.floor(quantity))) : 50;
  const email = text(order.email);
  const time = text(order.time);
  const mealTypes = restoreReorderMeals(order.meals);
  const mealGuests = mealGuestsFromOrder(mealTypes, order.paxByMeal);
  return {
    eventType: corporate ? 'pejabat' : 'lain',
    mealTypes,
    preparationType: order.preparationType === 'meal_box' ? 'meal_box' : 'buffet',
    guests, ...(mealGuests ? { mealGuests: syncMealGuests(mealTypes, mealGuests, guests) } : {}),
    ...restoreReorderMenu(order, catalog),
    name: text(order.name), contact: text(order.contact) || text(order.phone),
    email,
    // A new booking: the old date has passed and the old notes were about that day.
    date: '',
    time: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : '12:00',
    location: text(order.location), locationDetails: text(order.locationDetails), billingAddress: text(order.billingAddress),
    delivery: order.delivery === 'pickup' ? 'pickup' : 'delivery',
    notes: '', companyName: known ? company : corporate ? 'other' : '',
    customCompany: corporate && !known ? company : '',
    companyCode: resolveVerifiedPetronasCode(corporate ? company : '').companyCode,
    department: text(order.department) || text(order.division),
    initials: text(order.initials) || text(order.initialIdentifier), attn: text(order.attn),
  };
}

/** Calendar carries only the chosen date; accept old date-only navigation state too.
 *  A shared /order?date=YYYY-MM-DD link also opens a dated draft (audit M22). */
export function resolveOrderEntry(state: unknown, search = ''): { initialData?: Record<string, unknown>; bookingDate?: string } {
  if (!state || typeof state !== 'object') {
    const queryDate = toISODateString(new URLSearchParams(search).get('date') ?? undefined);
    return queryDate ? { bookingDate: queryDate } : {};
  }
  const input = state as Record<string, unknown>;
  const bookingDate = toISODateString(input.bookingDate);
  if (bookingDate) return { bookingDate };
  const data = input.reorderData;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const record = data as Record<string, unknown>;
  if (Object.keys(record).every(key => key === 'date')) {
    const date = toISODateString(record.date);
    return date ? { bookingDate: date } : {};
  }
  return { initialData: record };
}
