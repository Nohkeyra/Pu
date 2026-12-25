/**
 * Pax per meal in the order form (owner decision 2026-12-17). The customer may
 * give each selected meal its own pax; the order's quantity is then the
 * largest, and the booking rules use that largest number.
 */
export type FormMealId = 'sarapan' | 'tengahari' | 'hitea';
export type FormMealGuests = Partial<Record<FormMealId, number>>;

/** Order-form meal to the meal key the server and invoices use. */
export const FORM_MEAL_KEY: Record<FormMealId, string> = {
  sarapan: 'breakfast',
  tengahari: 'lunch',
  hitea: 'hi_tea',
};

export const FORM_MAX_GUESTS = 5000;

const clampGuests = (value: number) => Math.min(FORM_MAX_GUESTS, Math.max(1, Math.floor(value)));

/** True when the form should collect a pax for each meal. */
export function usesMealGuests(mealTypes: readonly FormMealId[], mealGuests: FormMealGuests | undefined): boolean {
  return mealTypes.length > 1 && mealGuests !== undefined;
}

/**
 * Keep one pax for every selected meal: drop meals no longer selected and give
 * a newly selected meal the fallback pax. Values are whole numbers 1..5000.
 */
export function syncMealGuests(
  mealTypes: readonly FormMealId[],
  mealGuests: FormMealGuests,
  fallback: number,
): FormMealGuests {
  const result: FormMealGuests = {};
  for (const meal of mealTypes) {
    const value = mealGuests[meal];
    result[meal] = clampGuests(typeof value === 'number' && Number.isFinite(value) ? value : fallback);
  }
  return result;
}

/** The largest pax of the selected meals (the order quantity). */
export function largestMealGuests(mealTypes: readonly FormMealId[], mealGuests: FormMealGuests, fallback: number): number {
  const synced = syncMealGuests(mealTypes, mealGuests, fallback);
  return Math.max(...mealTypes.map(meal => synced[meal] ?? fallback));
}

/**
 * What the form submits: `quantity` and, when the meals differ, `paxByMeal`
 * keyed like the submitted `meals`.
 */
export function submittedGuests(
  mealTypes: readonly FormMealId[],
  mealGuests: FormMealGuests | undefined,
  guests: number,
): { quantity: number; paxByMeal?: Record<string, number> } {
  if (!mealGuests || !usesMealGuests(mealTypes, mealGuests)) return { quantity: guests };
  const synced = syncMealGuests(mealTypes, mealGuests, guests);
  const values = mealTypes.map(meal => synced[meal] as number);
  const quantity = Math.max(...values);
  if (new Set(values).size < 2) return { quantity };
  return {
    quantity,
    paxByMeal: Object.fromEntries(mealTypes.map(meal => [FORM_MEAL_KEY[meal], synced[meal] as number])),
  };
}

/** Restore a saved draft value; anything unexpected is dropped. */
export function parseDraftMealGuests(value: unknown): FormMealGuests | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result: FormMealGuests = {};
  for (const meal of Object.keys(FORM_MEAL_KEY) as FormMealId[]) {
    const pax = (value as Record<string, unknown>)[meal];
    if (typeof pax === 'number' && Number.isFinite(pax)) result[meal] = clampGuests(pax);
  }
  return result;
}

/** The pax per meal of an earlier order (`paxByMeal`, keyed like its `meals`), for ordering it again. */
export function mealGuestsFromOrder(mealTypes: readonly FormMealId[], paxByMeal: unknown): FormMealGuests | undefined {
  if (!paxByMeal || typeof paxByMeal !== 'object' || mealTypes.length < 2) return undefined;
  const entries = mealTypes.map((meal) => [meal, (paxByMeal as Record<string, unknown>)[FORM_MEAL_KEY[meal]]]);
  const guests = parseDraftMealGuests(Object.fromEntries(entries));
  return guests && Object.keys(guests).length > 0 ? guests : undefined;
}
