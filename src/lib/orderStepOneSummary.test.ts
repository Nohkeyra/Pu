import { describe, expect, it } from 'vitest';
import { summarizeStepOne } from './orderStepOneSummary';

const bm = (_en: string, ms: string) => ms;
const en = (english: string) => english;

describe('summarizeStepOne', () => {
  it('shows only guidance before anything is chosen', () => {
    const s = summarizeStepOne({ eventType: '', mealTypes: [], preparationType: 'buffet', guests: 20 }, bm);
    expect(s.parts).toEqual([]);
    expect(s.hint).toBe('Mula dengan pilih jenis majlis');
    expect(s.complete).toBe(false);
  });

  it('recaps choices and names the next missing piece', () => {
    const s = summarizeStepOne({ eventType: 'pejabat', mealTypes: [], preparationType: 'buffet', guests: 30 }, bm);
    expect(s.parts).toEqual(['Jamuan Pejabat', '30 pax', 'Bufet']);
    expect(s.hint).toBe('Pilih sekurang-kurangnya satu sajian');
  });

  it('lists meals in screen order regardless of tap order', () => {
    const s = summarizeStepOne({ eventType: 'lain', mealTypes: ['hitea', 'sarapan'], preparationType: 'meal_box', guests: 5 }, en);
    expect(s.parts).toEqual(['Private Event', 'Breakfast + Hi-Tea', '5 pax', 'Pre-Pack Box']);
    expect(s.complete).toBe(true);
    expect(s.hint).toBeNull();
  });

  it('flags a buffet below the 20 pax minimum', () => {
    const s = summarizeStepOne({ eventType: 'pejabat', mealTypes: ['tengahari'], preparationType: 'buffet', guests: 12 }, bm);
    expect(s.hint).toBe('Bufet perlukan sekurang-kurangnya 20 pax');
    expect(s.complete).toBe(false);
  });

  it('asks for pax when the count is empty', () => {
    const s = summarizeStepOne({ eventType: 'pejabat', mealTypes: ['tengahari'], preparationType: 'meal_box', guests: 0 }, en);
    expect(s.parts).toEqual(['Office Feast', 'Lunch', 'Pre-Pack Box']);
    expect(s.hint).toBe('Enter the number of pax');
  });
});
