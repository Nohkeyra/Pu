import { describe, expect, it } from 'vitest';
import { checkReadiness } from './readiness.js';
describe('readiness', () => {
  it('only succeeds when the probe succeeds', async () => {
    expect(await checkReadiness(async () => true)).toBe(true);
    expect(await checkReadiness(async () => { throw new Error('private connection information'); })).toBe(false);
    expect(await checkReadiness(() => new Promise(() => {}), 5)).toBe(false);
  });
});
