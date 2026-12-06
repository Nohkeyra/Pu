import { describe, expect, it } from 'vitest';
import { LOCATION_DETAILS_MAX_LENGTH, normalizeLocationDetails } from './locationDetails';

describe('normalizeLocationDetails', () => {
  it('keeps ordinary block, floor and room text', () => {
    expect(normalizeLocationDetails('Blok C, Aras 5, Bilik Mesyuarat Cempaka')).toBe('Blok C, Aras 5, Bilik Mesyuarat Cempaka');
  });

  it('collapses whitespace and line breaks into one line', () => {
    expect(normalizeLocationDetails('  Blok C\n\tAras 5   Bilik 3  ')).toBe('Blok C Aras 5 Bilik 3');
  });

  it('returns empty for non-string or blank input', () => {
    for (const value of [undefined, null, 5, {}, ['Aras 5'], '   ']) expect(normalizeLocationDetails(value)).toBe('');
  });

  it('caps the length', () => {
    const result = normalizeLocationDetails('A'.repeat(500));
    expect(result).toHaveLength(LOCATION_DETAILS_MAX_LENGTH);
  });
});
