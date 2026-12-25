import { isRestrictedBookingDay, minimumServingQuantity, MIN_RESTRICTED_DAY_PAX } from '../../src/lib/bookingPolicy.js';
import { HOLIDAY_COVERAGE_END } from '../../src/constants/malaysiaHolidays.js';
import { getBookingNoticeError, toISODateString, toMalaysiaDateTime } from '../../src/lib/dateUtils.js';
import { isPcs, MAX_PCS, MIN_PCS } from '../../src/lib/dishPcs.js';
import { largestMealPax, normalizePaxByMeal } from '../../src/lib/orderCharges.js';

export interface ValidationError {
  field: string;
  message: string;
}

// The accepted meal keys match the application's billing/PDF sessions, including
// historical explicit aliases and the legacy single-meal default.
const SUPPORTED_MEALS = new Set(['breakfast', 'lunch', 'hi_tea', 'tea_break', 'hi_tea_break', 'dinner', 'default']);

export function getSubmittedMeals(body: { meals?: unknown; mealType?: unknown }): string[] | null {
  const meals = body.meals !== undefined
    ? body.meals
    : body.mealType !== undefined ? [body.mealType] : ['default'];
  if (!Array.isArray(meals) || !meals.length || meals.some(meal => typeof meal !== 'string' || !SUPPORTED_MEALS.has(meal))) return null;
  if (new Set(meals).size !== meals.length || (meals.includes('default') && meals.length > 1)) return null;
  return meals;
}

export function validateOrderPayload(body: any, now = Date.now()): { valid: boolean; errors: ValidationError[] } {
  const errors: ValidationError[] = [];

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, errors: [{ field: 'root', message: 'Request body is required' }] };
  }

  const name = body.name || body.customerName;
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    errors.push({ field: 'name', message: 'Customer name is required' });
  } else if (name.length > 200) {
    errors.push({ field: 'name', message: 'Customer name exceeds maximum length (200 characters)' });
  }

  const contact = body.contact || body.contactNumber || body.phone;
  const email = body.email || body.customerEmail;
  if ((!contact || typeof contact !== 'string' || contact.trim().length === 0) &&
      (!email || typeof email !== 'string' || email.trim().length === 0)) {
    errors.push({ field: 'contact', message: 'At least one contact method (contact phone or email) is required' });
  }

  if (contact && typeof contact === 'string' && contact.length > 50) {
    errors.push({ field: 'contact', message: 'Contact number exceeds maximum length (50 characters)' });
  }

  if (email && typeof email === 'string' && email.length > 150) {
    errors.push({ field: 'email', message: 'Email exceeds maximum length (150 characters)' });
  }

  // Date.parse alone can normalize impossible dates; reuse the strict app date utility.
  const dateVal = body.eventDate ?? body.date ?? body.dateTime;
  if ((typeof dateVal !== 'string' && !(dateVal instanceof Date)) || !toISODateString(dateVal)) {
    errors.push({ field: 'date', message: 'Valid date is required' });
  }
  const eventTime = body.time ?? body.eventTime;
  if (eventTime !== undefined && !toMalaysiaDateTime(dateVal, eventTime)) {
    errors.push({ field: 'time', message: 'Valid event time (HH:mm) is required' });
  }

  if (!getSubmittedMeals(body)) errors.push({ field: 'meals', message: 'Select valid, distinct meal types' });

  // Pax represent people: reject fractions, non-finite values and object coercion.
  const rawQuantity = body.quantity ?? body.guests ?? body.pax;
  const qty = (typeof rawQuantity === 'string' || typeof rawQuantity === 'number') ? Number(rawQuantity) : NaN;
  if (!Number.isSafeInteger(qty) || qty <= 0) {
    errors.push({ field: 'quantity', message: 'Quantity / pax must be a positive whole number' });
  } else if (qty > 10000) {
    errors.push({ field: 'quantity', message: 'Quantity / pax exceeds maximum allowable value (10000)' });
  }

  // Pax per meal: every ordered meal, whole numbers, and quantity is the largest
  // of them, so the booking rules below apply to the largest meal (owner, 2026-12-17).
  const meals = getSubmittedMeals(body);
  if (body.paxByMeal !== undefined && meals) {
    const paxByMeal = normalizePaxByMeal(body.paxByMeal, meals);
    if (paxByMeal === null) {
      errors.push({ field: 'paxByMeal', message: body.lang === 'bm'
        ? 'Pax setiap hidangan mesti nombor bulat 1 hingga 10000 untuk setiap hidangan yang dipilih.'
        : 'Pax per meal must be a whole number from 1 to 10000 for every selected meal.' });
    } else if (paxByMeal && largestMealPax(paxByMeal) !== qty) {
      errors.push({ field: 'paxByMeal', message: body.lang === 'bm'
        ? 'Bilangan pax pesanan mesti sama dengan pax terbesar antara hidangan.'
        : 'The order quantity must equal the largest pax of its meals.' });
    }
  }

  // Pieces per person of a dish counted by the piece. Older apps send none.
  if (Array.isArray(body.dishes) && body.dishes.some((dish: any) => dish?.pcsPerPax !== undefined && !isPcs(dish.pcsPerPax))) {
    errors.push({ field: 'dishes', message: body.lang === 'bm'
      ? `Bilangan pcs per pax mesti nombor bulat ${MIN_PCS} hingga ${MAX_PCS}.`
      : `Pieces per pax must be a whole number from ${MIN_PCS} to ${MAX_PCS}.` });
  }

  if (Number.isSafeInteger(qty) && qty > 0 && qty <= 10000) {
    if (qty < minimumServingQuantity(body.preparationType === 'buffet' ? 'buffet' : 'meal_box')) errors.push({ field: 'quantity', message: body.lang === 'bm' ? 'Minimum tempahan bufet ialah 20 pax.' : 'Minimum buffet order is 20 pax.' });
    if (isRestrictedBookingDay(dateVal) && qty < MIN_RESTRICTED_DAY_PAX) errors.push({ field: 'quantity', message: body.lang === 'bm' ? 'Tempahan hujung minggu dan cuti umum Putrajaya memerlukan minimum 60 pax.' : 'Weekend and Putrajaya public holiday orders require at least 60 pax.' });
  }
  const isoDate = toISODateString(dateVal);
  if (isoDate && isoDate > HOLIDAY_COVERAGE_END) {
    errors.push({ field: 'date', message: body.lang === 'bm'
      ? `Tempahan dalam talian dibuka sehingga ${HOLIDAY_COVERAGE_END}. Untuk tarikh selepas itu, sila hubungi kami melalui WhatsApp.`
      : `Online booking is open until ${HOLIDAY_COVERAGE_END}. For later dates, please contact us on WhatsApp.` });
  }
  if (Number.isSafeInteger(qty) && qty > 0 && qty <= 10000 && !errors.some(e => e.field === 'date' || e.field === 'time')) {
    const issue = getBookingNoticeError(dateVal, eventTime ?? '12:00', qty, now);
    if (issue === 'invalid') errors.push({ field: 'time', message: 'Valid event date and time are required' });
    if (issue === 'past') errors.push({ field: 'time', message: body.lang === 'bm' ? 'Masa majlis tidak boleh telah berlalu.' : 'Event time cannot be in the past.' });
    if (issue === 'notice') errors.push({ field: 'time', message: body.lang === 'bm' ? 'Tempahan 30 pack dan ke atas memerlukan sekurang-kurangnya 12 jam notis awal.' : 'Orders of 30 packs or more require at least 12 hours’ advance notice.' });
  }

  if (body.notes && typeof body.notes === 'string' && body.notes.length > 5000) {
    errors.push({ field: 'notes', message: 'Notes exceeds maximum length (5000 characters)' });
  }

  if (body.location && typeof body.location === 'string' && body.location.length > 500) {
    errors.push({ field: 'location', message: 'Location exceeds maximum length (500 characters)' });
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

import { VALID_STATUS_TRANSITIONS } from '../../src/lib/orderStatus.js';
export { VALID_STATUS_TRANSITIONS };

export function isValidStatusTransition(currentStatus: string, newStatus: string): boolean {
  const normCurrent = (currentStatus || '').toLowerCase().trim();
  const normNew = (newStatus || '').toLowerCase().trim();

  // Check if both statuses are recognized in the state machine
  if (!Object.prototype.hasOwnProperty.call(VALID_STATUS_TRANSITIONS, normCurrent)) {
    return false;
  }
  if (!Object.prototype.hasOwnProperty.call(VALID_STATUS_TRANSITIONS, normNew)) {
    return false;
  }

  if (normCurrent === normNew) {
    return true;
  }

  const allowed = VALID_STATUS_TRANSITIONS[normCurrent];
  return allowed ? allowed.includes(normNew) : false;
}
