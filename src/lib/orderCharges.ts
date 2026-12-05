/** Charges are recorded separately from per-pax prices. Historical orders with
 * no charge fields retain zero charges; new buffet orders default to 10%. */
export const DEFAULT_BUFFET_SERVICE_RATE = 10;
export interface OrderChargeFields {
  deliveryCharge?: number;
  serviceChargeRate?: number;
  serviceChargeAmount?: number;
}
export function initialOrderCharges(preparationType: unknown): OrderChargeFields {
  return { deliveryCharge: 0, serviceChargeRate: preparationType === 'buffet' ? DEFAULT_BUFFET_SERVICE_RATE : 0, serviceChargeAmount: 0 };
}
export const validCharge = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000 && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
export const validServiceRate = (value: unknown): value is number => validCharge(value) && value <= 100;
export function isSelfPickup(delivery: unknown): boolean {
  if (typeof delivery === 'string') return ['pickup', 'self_pickup', 'self-pickup'].includes(delivery.toLowerCase());
  if (delivery && typeof delivery === 'object') {
    const record = delivery as Record<string, unknown>;
    return ['method', 'type', 'mode', 'deliveryType'].some(key => typeof record[key] === 'string' && isSelfPickup(record[key]));
  }
  return false;
}
export function calculateOrderCharges(foodSubtotal: number, fields: OrderChargeFields & { preparationType?: unknown; delivery?: unknown }) {
  if (!Number.isFinite(foodSubtotal) || foodSubtotal < 0) throw new Error('Invalid food subtotal');
  const deliveryCharge = fields.deliveryCharge ?? 0;
  const serviceChargeRate = fields.serviceChargeRate ?? 0;
  if (!validCharge(deliveryCharge) || !validServiceRate(serviceChargeRate)) throw new Error('Invalid delivery charge or service charge rate');
  if (isSelfPickup(fields.delivery) && deliveryCharge !== 0) throw new Error('Self-pickup has no delivery charge');
  if (fields.preparationType !== 'buffet' && serviceChargeRate !== 0) throw new Error('Service charge applies to buffet orders only');
  const foodCents = Math.round(foodSubtotal * 100);
  const serviceCents = Math.round(foodCents * Math.round(serviceChargeRate * 100) / 10000);
  return { foodSubtotal: foodCents / 100, deliveryCharge, serviceChargeRate, serviceChargeAmount: serviceCents / 100, totalAmount: (foodCents + Math.round(deliveryCharge * 100) + serviceCents) / 100 };
}
export function orderFoodSubtotal(prices: Record<string, number>, quantity: number): number {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Invalid quantity');
  return Object.values(prices).reduce((sum, price) => {
    if (!validCharge(price) || price <= 0) throw new Error('Invalid unit price');
    return sum + Math.round(price * 100) * quantity;
  }, 0) / 100;
}

/** Authoritative pricing for new billing operations; never used to rewrite issued records. */
/**
 * The number of people an order serves. `quantity` is the field the order
 * form and server always write; older records may carry only `guests` or
 * `pax`. Returns null when none holds a positive whole number.
 */
export function orderGuestCount(order: { quantity?: unknown; guests?: unknown; pax?: unknown }): number | null {
  for (const value of [order.quantity, order.guests, order.pax]) {
    const count = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
    if (Number.isSafeInteger(count) && count > 0) return count;
  }
  return null;
}

export interface OrderPricingInput extends OrderChargeFields {
  quantity?: unknown;
  guests?: unknown;
  pax?: unknown;
  meals?: unknown;
  prices?: unknown;
  totalAmount?: unknown;
  preparationType?: unknown;
  delivery?: unknown;
}

export function calculateOrderPricing(order: OrderPricingInput, submittedPrices: unknown) {
  const rawQuantity = order.quantity ?? order.guests ?? order.pax;
  const quantity = typeof rawQuantity === 'number' || typeof rawQuantity === 'string'
    ? Number(rawQuantity) : NaN;
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Invalid quantity');
  const meals = Array.isArray(order.meals) ? order.meals : order.meals ? [order.meals] : [];
  if (meals.some(meal => typeof meal !== 'string' || !meal.trim()) || new Set(meals).size !== meals.length)
    throw new Error('Order has invalid or duplicate meal types');
  // Legacy records without explicit sessions may use a single default price.
  // A default must not stand in for missing prices on a known multi-session order.
  const expected: string[] = meals.length ? meals : ['default'];
  if (!submittedPrices || typeof submittedPrices !== 'object' || Array.isArray(submittedPrices))
    throw new Error('A valid price is required for every meal in the order');
  const entries = Object.entries(submittedPrices);
  if (entries.some(([key, price]) => !key.trim() || !validCharge(price) || price <= 0))
    throw new Error('Each meal must have a valid positive MYR price in whole cents.');
  const used = new Set<string>();
  const normalized = expected.map(meal => {
    const alias = meal.replace('_', '');
    const matched = entries.filter(([key]) => key === meal || key === alias);
    if (matched.length !== 1 || used.has(matched[0][0]))
      throw new Error('A valid price is required for every meal in the order');
    used.add(matched[0][0]);
    return [meal, matched[0][1]] as const;
  });
  if (used.size !== entries.length)
    throw new Error('Prices must match the meals in the order');
  const finalPrices = Object.fromEntries(normalized) as Record<string, number>;
  const charges = calculateOrderCharges(orderFoodSubtotal(finalPrices, quantity), order);
  if (!Number.isSafeInteger(Math.round(charges.totalAmount * 100)) ||
      charges.totalAmount <= 0 || charges.totalAmount > 100000000)
    throw new Error('Could not compute a valid total');
  return { quantity, finalPrices, ...charges };
}

/** Verify persisted pricing before any new consolidated issuance. */
export function verifyRecordedOrderPricing(order: OrderPricingInput) {
  const result = calculateOrderPricing(order, order.prices);
  const total = order.totalAmount;
  if (typeof total !== 'number' || !Number.isFinite(total) ||
      Math.abs(total * 100 - Math.round(total * 100)) >= 0.000001 ||
      Math.round(total * 100) !== Math.round(result.totalAmount * 100))
    throw new Error('Invoice total does not match the meal prices and charges');
  if (order.serviceChargeAmount !== undefined &&
      (!validCharge(order.serviceChargeAmount) ||
        Math.round(order.serviceChargeAmount * 100) !== Math.round(result.serviceChargeAmount * 100)))
    throw new Error('Recorded service charge does not match the meal prices and charges');
  return result;
}
