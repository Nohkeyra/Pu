import { withPcs } from './dishPcs.js';

/**
 * Per-meal menu text for invoices (owner decision 2026-12-17, option A).
 *
 * Built by the server when an order is created, from the categories of the
 * dishes the order form sends. Each ordered meal gets its own dishes; drinks,
 * the customer's own "Menu Lain" text and any dish whose category matches no
 * ordered meal go on the first meal, so no dish is ever dropped. One-meal
 * orders get nothing: they keep the single `menu` text exactly as before.
 */
export const MENU_BY_MEAL_KEYS = ['breakfast', 'lunch', 'hi_tea', 'hi_tea_break', 'tea_break'] as const;
export type MenuByMealKey = (typeof MENU_BY_MEAL_KEYS)[number];

const MAX_MEAL_MENU = 500;
const MAX_DISHES = 200;
const MAX_DISH_NAME = 200;

/** Dish category (src/constants/menu.ts) to the meals it belongs to, in preference order. */
const CATEGORY_MEALS: Record<string, MenuByMealKey[]> = {
  breakfast: ['breakfast'],
  lunch: ['lunch'],
  'hi tea': ['hi_tea', 'hi_tea_break', 'tea_break'],
};

/** Section labels, as the order form writes them into the single `menu` text. */
const SECTION_LABEL: Record<string, string> = {
  breakfast: 'Sarapan',
  lunch: 'Tengahari',
  'hi tea': 'Hi Tea',
  drinks: 'Minuman',
};

function dishName(dish: unknown): string {
  if (typeof dish === 'string') return dish.trim().slice(0, MAX_DISH_NAME);
  if (!dish || typeof dish !== 'object') return '';
  const { nameBm, nameEn, pcsPerPax } = dish as { nameBm?: unknown; nameEn?: unknown; pcsPerPax?: unknown };
  // The single `menu` text uses the Malay name; keep the invoice consistent with it.
  const name = typeof nameBm === 'string' && nameBm.trim() ? nameBm : typeof nameEn === 'string' ? nameEn : '';
  return withPcs(name.trim().slice(0, MAX_DISH_NAME), pcsPerPax);
}

function dishCategory(dish: unknown): string {
  if (!dish || typeof dish !== 'object') return '';
  const { category } = dish as { category?: unknown };
  return typeof category === 'string' ? category.trim().toLowerCase() : '';
}

export function buildMenuByMeal(input: {
  meals: readonly string[];
  dishes?: unknown;
  customMenu?: unknown;
}): Partial<Record<MenuByMealKey, string>> | undefined {
  const meals = input.meals.filter((meal): meal is MenuByMealKey =>
    (MENU_BY_MEAL_KEYS as readonly string[]).includes(meal));
  // One-meal orders, and orders with a meal outside the known keys, keep the single menu.
  if (meals.length < 2 || meals.length !== input.meals.length) return undefined;
  const dishes = Array.isArray(input.dishes) ? input.dishes.slice(0, MAX_DISHES) : [];

  const own = new Map<MenuByMealKey, string[]>();
  // Extra sections for the first meal, in the order the form writes them.
  const extra = new Map<string, string[]>();
  let categorised = false;
  for (const dish of dishes) {
    const name = dishName(dish);
    if (!name) continue;
    const category = dishCategory(dish);
    const meal = (CATEGORY_MEALS[category] || []).find(key => meals.includes(key));
    if (meal) {
      categorised = true;
      own.set(meal, [...(own.get(meal) || []), name]);
    } else {
      const label = SECTION_LABEL[category] || 'Lauk Utama';
      extra.set(label, [...(extra.get(label) || []), name]);
    }
  }
  // Without any dish that belongs to a meal (set box, own menu only), the first
  // meal already prints the whole menu; nothing per meal to store.
  if (!categorised) return undefined;

  const customMenu = typeof input.customMenu === 'string' ? input.customMenu.trim() : '';
  const result: Partial<Record<MenuByMealKey, string>> = {};
  meals.forEach((meal, index) => {
    const parts: string[] = [];
    const names = own.get(meal);
    if (names?.length) parts.push(names.join(', '));
    if (index === 0) {
      for (const label of ['Sarapan', 'Tengahari', 'Hi Tea', 'Lauk Utama', 'Minuman']) {
        const names = extra.get(label);
        if (names?.length) parts.push(`${label}: ${names.join(', ')}`);
      }
      if (customMenu) parts.push(`Menu Lain: ${customMenu}`);
    }
    const text = parts.join(' | ').slice(0, MAX_MEAL_MENU);
    if (text) result[meal] = text;
  });
  return result;
}
