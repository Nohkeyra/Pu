/**
 * Short reasons the owner can pick when rejecting an order from the widget.
 * Only the code is stored on the order; the customer reads the sentence in
 * their own language in the status email. Shared by the server and its tests.
 */
export const REJECTION_REASONS = {
  full: {
    bm: 'Slot kami sudah penuh pada tarikh tersebut',
    en: 'We are fully booked on that date',
  },
  date: {
    bm: 'Kami tidak dapat memenuhi tarikh atau masa yang dipilih',
    en: 'We cannot meet the chosen date or time',
  },
  pax: {
    bm: 'Kami tidak dapat menyediakan untuk bilangan pax tersebut',
    en: 'We cannot cater for that number of guests',
  },
  area: {
    bm: 'Lokasi berada di luar kawasan penghantaran kami',
    en: 'The location is outside our delivery area',
  },
} as const;

export type RejectionReasonCode = keyof typeof REJECTION_REASONS;

export const REJECTION_REASON_CODES = Object.keys(REJECTION_REASONS) as RejectionReasonCode[];

export function isRejectionReasonCode(value: unknown): value is RejectionReasonCode {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(REJECTION_REASONS, value);
}

/** The sentence for the customer, in Malay unless the order is in English. */
export function rejectionReasonText(code: unknown, lang?: unknown): string | undefined {
  if (!isRejectionReasonCode(code)) return undefined;
  return REJECTION_REASONS[code][lang === 'en' ? 'en' : 'bm'];
}
