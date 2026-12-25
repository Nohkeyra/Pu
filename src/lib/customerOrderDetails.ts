import { hasIssuedInvoice } from './invoiceBatch';
import { mealGuestCount, orderGuestCount, validCharge } from './orderCharges';

/**
 * What the customer's booking card and "Lihat butiran" show about an order.
 * Display only: it reads the stored order and never works out a price of its own.
 */

/** Meal keys, plus the groups that belong to no single meal. Labels: `order_details_menu_<key>`. */
export type MenuGroupKey = 'breakfast' | 'lunch' | 'hi_tea' | 'main' | 'drinks' | 'custom';

export interface MenuGroup {
  key: MenuGroupKey;
  items: string[];
  /** Only when the meals serve different numbers of people. */
  pax: number | null;
}

const MEAL_KEY: Record<string, MenuGroupKey> = {
  breakfast: 'breakfast', lunch: 'lunch',
  hi_tea: 'hi_tea', hi_tea_break: 'hi_tea', tea_break: 'hi_tea',
};

/** Labels as the order form writes them into the stored `menu` text (OrderForm, menuByMeal). */
const TEXT_LABEL = /^(sarapan|tengah? ?hari|hi[ -]?tea|minuman|lauk utama|menu lain)\s*:\s*/i;
const LABEL_KEY: Record<string, MenuGroupKey> = {
  sarapan: 'breakfast', tengahari: 'lunch', tengahhari: 'lunch', hitea: 'hi_tea', minuman: 'drinks', laukutama: 'main', menulain: 'custom',
};

/** One menu text as its dishes: separators inside brackets, as in "Nasi Lemak (sambal, telur)", do not split. */
export function splitMenuItems(menu: string): string[] {
  const items: string[] = [];
  let depth = 0, current = '';
  const push = () => { const item = current.replace(/\s+/g, ' ').trim(); if (item) items.push(item); current = ''; };
  for (const ch of String(menu ?? '')) {
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;
    if (depth === 0 && (ch === ',' || ch === ';' || ch === '\n' || ch === '|')) { push(); continue; }
    current += ch;
  }
  push();
  return items;
}

type MenuOrder = {
  menu?: unknown; menuByMeal?: unknown; dishes?: unknown; meals?: unknown;
  paxByMeal?: unknown; quantity?: unknown; guests?: unknown; pax?: unknown;
};

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const storedMeals = (order: MenuOrder): string[] => {
  const meals = Array.isArray(order.meals) ? order.meals : [order.meals];
  return meals.filter((meal): meal is string => typeof meal === 'string' && meal.trim() !== '');
};

/** The meals of an order as menu keys; an unknown meal name is left out. */
export function orderMealKeys(order: MenuOrder): MenuGroupKey[] {
  return [...new Set(storedMeals(order).map((meal) => MEAL_KEY[meal]).filter(Boolean))];
}

/** The stored menu, grouped by meal, drinks and the customer's own request. No dish is ever dropped. */
export function orderMenuGroups(order: MenuOrder): MenuGroup[] {
  const groups = new Map<MenuGroupKey, string[]>();
  const add = (key: MenuGroupKey, items: string[]) => {
    if (items.length) groups.set(key, [...(groups.get(key) ?? []), ...items]);
  };
  const read = (menu: string, fallback: MenuGroupKey) => {
    // The customer's own words come last and stay as written, whatever signs they hold.
    const own = /(?:^|\|)\s*menu lain\s*:\s*([\s\S]+)$/i.exec(menu);
    for (const part of (own ? menu.slice(0, own.index) : menu).split('|')) {
      const label = TEXT_LABEL.exec(part.trim());
      const key = label ? LABEL_KEY[label[1].toLowerCase().replace(/[ -]/g, '')] : fallback;
      add(key, splitMenuItems(label ? part.trim().slice(label[0].length) : part));
    }
    if (own) add('custom', [own[1].trim()]);
  };

  const meals = storedMeals(order);
  const byMeal = order.menuByMeal && typeof order.menuByMeal === 'object' && !Array.isArray(order.menuByMeal)
    ? order.menuByMeal as Record<string, unknown> : {};
  const mealKeys = orderMealKeys(order);
  const single = mealKeys.length === 1 ? mealKeys[0] : 'main';
  if (meals.some((meal) => text(byMeal[meal]))) {
    for (const meal of meals) read(text(byMeal[meal]), MEAL_KEY[meal] ?? 'main');
  } else if (text(order.menu)) {
    read(text(order.menu), single);
  } else if (Array.isArray(order.dishes)) {
    add(single, order.dishes.map(text).filter(Boolean));
  }

  const people = new Set(meals.map((meal) => mealGuestCount(order, meal)));
  const paxOf = (key: MenuGroupKey) => {
    const meal = people.size > 1 ? meals.find((name) => MEAL_KEY[name] === key) : undefined;
    return meal ? mealGuestCount(order, meal) : null;
  };
  return (['breakfast', 'lunch', 'hi_tea', 'main', 'drinks', 'custom'] as const)
    .flatMap((key) => (groups.has(key) ? [{ key, items: groups.get(key)!, pax: paxOf(key) }] : []));
}

/** The dishes in one line for a card, without the section labels. */
export function orderMenuLine(order: MenuOrder): string {
  const dishes = Array.isArray(order.dishes) ? order.dishes.map(text).filter(Boolean) : [];
  return (dishes.length ? dishes : orderMenuGroups(order).flatMap((group) => group.items)).join(', ');
}

export interface PriceLine {
  kind: 'meal' | 'delivery' | 'service';
  /** Meal key of a meal line, or null when the order names no known meal. */
  meal: MenuGroupKey | null;
  pax: number | null;
  unit: number | null;
  amount: number;
}

type PricedOrder = Parameters<typeof hasIssuedInvoice>[0] & MenuOrder & {
  prices?: unknown; deliveryCharge?: unknown; serviceChargeAmount?: unknown;
};

const sen = (value: number) => Math.round(value * 100);

/**
 * The stored total of an issued invoice, with its lines. Null before an invoice exists: a price
 * is told to the customer by the invoice, never earlier. The lines are left out when they do not
 * add up to the stored total to the sen, so the screen can never argue with the invoice.
 */
export function orderPrice(order: PricedOrder): { lines: PriceLine[]; total: number } | null {
  if (!hasIssuedInvoice(order)) return null;
  const total = order.totalAmount;
  if (!validCharge(total) || total <= 0) return null;
  const prices = order.prices && typeof order.prices === 'object' && !Array.isArray(order.prices)
    ? Object.entries(order.prices as Record<string, unknown>) : [];
  const lines: PriceLine[] = [];
  for (const [meal, unit] of prices) {
    const pax = mealGuestCount(order, meal) ?? orderGuestCount(order);
    if (!validCharge(unit) || pax === null) return { lines: [], total };
    lines.push({ kind: 'meal', meal: MEAL_KEY[meal] ?? null, pax, unit, amount: sen(unit) * pax / 100 });
  }
  for (const [kind, amount] of [['delivery', order.deliveryCharge], ['service', order.serviceChargeAmount]] as const) {
    if (validCharge(amount) && amount > 0) lines.push({ kind, meal: null, pax: null, unit: null, amount });
  }
  const sum = lines.reduce((cents, line) => cents + sen(line.amount), 0);
  return { lines: sum === sen(total) ? lines : [], total };
}
