import { describe, expect, it } from 'vitest';
import { largestMealGuests, parseDraftMealGuests, submittedGuests, syncMealGuests } from './formMealPax';

describe('form pax per meal', () => {
  it('submits paxByMeal keyed like meals and quantity as the largest', () => {
    expect(submittedGuests(['sarapan', 'tengahari', 'hitea'], { sarapan: 5, tengahari: 10, hitea: 8 }, 10))
      .toEqual({ quantity: 10, paxByMeal: { breakfast: 5, lunch: 10, hi_tea: 8 } });
  });
  it('submits only quantity when the mode is off, one meal, or every meal is the same', () => {
    expect(submittedGuests(['sarapan', 'tengahari'], undefined, 40)).toEqual({ quantity: 40 });
    expect(submittedGuests(['sarapan'], { sarapan: 5 }, 40)).toEqual({ quantity: 40 });
    expect(submittedGuests(['sarapan', 'tengahari'], { sarapan: 30, tengahari: 30 }, 12)).toEqual({ quantity: 30 });
  });
  it('keeps one whole pax per selected meal and fills a new meal with the fallback', () => {
    expect(syncMealGuests(['tengahari', 'hitea'], { sarapan: 5, tengahari: 0, hitea: 9.7 }, 20))
      .toEqual({ tengahari: 1, hitea: 9 });
    expect(syncMealGuests(['sarapan', 'hitea'], { sarapan: 9000 }, 25)).toEqual({ sarapan: 5000, hitea: 25 });
    expect(largestMealGuests(['sarapan', 'hitea'], { sarapan: 3 }, 25)).toBe(25);
  });
  it('restores only valid draft values', () => {
    expect(parseDraftMealGuests({ sarapan: 5, hitea: 'x', other: 3 })).toEqual({ sarapan: 5 });
    expect(parseDraftMealGuests([1])).toBeUndefined();
  });
});
