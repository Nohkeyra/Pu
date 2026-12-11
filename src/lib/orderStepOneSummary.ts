import { minimumServingQuantity } from '@/lib/bookingPolicy';

export type StepOneEventType = 'pejabat' | 'lain' | '';
export type StepOneMeal = 'sarapan' | 'tengahari' | 'hitea';
export type StepOnePreparation = 'buffet' | 'meal_box';

export interface StepOneSelection {
  eventType: StepOneEventType;
  mealTypes: StepOneMeal[];
  preparationType: StepOnePreparation;
  guests: number;
}

export type Translate = (en: string, bm: string) => string;

export interface StepOneSummary {
  /** Choices already made, in the order the screen asks for them. */
  parts: string[];
  /** The next thing the customer still has to do, or null when Step 1 is complete. */
  hint: string | null;
  complete: boolean;
}

const MEAL_ORDER: StepOneMeal[] = ['sarapan', 'tengahari', 'hitea'];

function mealLabel(meal: StepOneMeal, t: Translate): string {
  if (meal === 'sarapan') return t('Breakfast', 'Sarapan');
  if (meal === 'tengahari') return t('Lunch', 'Tengah Hari');
  return 'Hi-Tea';
}

/**
 * Builds the one-line summary shown above Step 1's pinned Next button.
 * Before anything is chosen it reads as guidance for a first-time customer;
 * as choices are made it becomes a recap, ending with the next missing piece.
 */
export function summarizeStepOne(selection: StepOneSelection, t: Translate): StepOneSummary {
  const parts: string[] = [];
  if (selection.eventType === 'pejabat') parts.push(t('Office Feast', 'Jamuan Pejabat'));
  if (selection.eventType === 'lain') parts.push(t('Private Event', 'Majlis Katering'));

  const meals = MEAL_ORDER.filter((meal) => selection.mealTypes.includes(meal));
  if (meals.length > 0) parts.push(meals.map((meal) => mealLabel(meal, t)).join(' + '));

  const minimum = minimumServingQuantity(selection.preparationType);
  const guestsValid = Number.isFinite(selection.guests) && selection.guests >= minimum;
  if (selection.guests > 0) parts.push(`${selection.guests} pax`);
  parts.push(selection.preparationType === 'buffet' ? t('Buffet', 'Bufet') : t('Pre-Pack Box', 'Set Box'));

  let hint: string | null = null;
  if (!selection.eventType) {
    hint = t('Start by choosing the event type', 'Mula dengan pilih jenis majlis');
  } else if (meals.length === 0) {
    hint = t('Choose at least one meal', 'Pilih sekurang-kurangnya satu sajian');
  } else if (!guestsValid) {
    hint = selection.preparationType === 'buffet'
      ? t('Buffet needs at least 20 pax', 'Bufet perlukan sekurang-kurangnya 20 pax')
      : t('Enter the number of pax', 'Masukkan bilangan pax');
  }

  // With nothing chosen yet the defaults (pax, serving style) are noise, so only the guidance shows.
  if (!selection.eventType && meals.length === 0) return { parts: [], hint, complete: false };
  return { parts, hint, complete: hint === null };
}
