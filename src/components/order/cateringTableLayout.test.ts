import { describe, expect, it } from 'vitest';
import { cateringTableLayout, cateringTablePages, TABLE_PAGE_SIZE, TABLE_TOP } from './cateringTableLayout';

describe('catering table presentation layout', () => {
  it('keeps a centered empty preview and exposed wood on both sides', () => {
    const layout = cateringTableLayout(0);
    expect(layout.positions).toEqual([[0, TABLE_TOP, 0]]);
    expect(layout.width - layout.runnerWidth).toBeCloseTo(.96);
  });

  it('grows the table and centers an incomplete row without overlapping items', () => {
    const single = cateringTableLayout(1);
    const two = cateringTableLayout(2);
    const five = cateringTableLayout(5);
    expect(two.width).toBeGreaterThan(single.width);
    expect(five.depth).toBeGreaterThan(two.depth);
    expect(five.positions[4][0]).toBe(0);
    for (let i = 0; i < five.positions.length; i++) for (let j = i + 1; j < five.positions.length; j++) {
      expect(Math.hypot(five.positions[i][0] - five.positions[j][0],
        five.positions[i][2] - five.positions[j][2])).toBeGreaterThan(3);
    }
  });

  it('preserves every selection in order while bounding visible GPU work', () => {
    const items = Array.from({ length: 19 }, (_, i) => ({ id: String(i), drink: i % 3 === 0 }));
    const pages = cateringTablePages(items);
    expect(pages.flat()).toEqual(items);
    expect(pages.every(page => page.length <= TABLE_PAGE_SIZE)).toBe(true);
    expect(cateringTablePages([])).toEqual([[]]);
  });
});
