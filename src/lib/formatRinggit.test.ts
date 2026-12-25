import { expect, it } from 'vitest';
import { formatRinggit } from './utils';

it('writes ringgit with two decimals and a thousands separator', () => {
  expect(formatRinggit(930)).toBe('RM 930.00');
  expect(formatRinggit(100000.5)).toBe('RM 100,000.50');
});
