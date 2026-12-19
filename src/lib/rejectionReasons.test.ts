import { describe, it, expect } from 'vitest';
import { isRejectionReasonCode, rejectionReasonText } from './rejectionReasons';

describe('rejectionReasons', () => {
  it('accepts only the known codes', () => {
    expect(isRejectionReasonCode('full')).toBe(true);
    expect(isRejectionReasonCode('area')).toBe(true);
    expect(isRejectionReasonCode('toString')).toBe(false);
    expect(isRejectionReasonCode('Any free text')).toBe(false);
    expect(isRejectionReasonCode(undefined)).toBe(false);
  });

  it('gives the sentence in the order language, Malay by default', () => {
    expect(rejectionReasonText('full', 'en')).toBe('We are fully booked on that date');
    expect(rejectionReasonText('full', 'bm')).toBe('Slot kami sudah penuh pada tarikh tersebut');
    expect(rejectionReasonText('full', undefined)).toBe('Slot kami sudah penuh pada tarikh tersebut');
    expect(rejectionReasonText('nope', 'en')).toBeUndefined();
  });
});
