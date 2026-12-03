import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkReadiness, createCachedReadinessCheck } from './readiness.js';

describe('readiness', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('only succeeds when the probe succeeds', async () => {
    expect(await checkReadiness(async () => true)).toBe(true);
    expect(await checkReadiness(async () => { throw new Error('private connection information'); })).toBe(false);
    expect(await checkReadiness(() => new Promise(() => {}), 5)).toBe(false);
  });

  it('caches readiness results within TTL and coalesces concurrent probes', async () => {
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    let resolveProbe!: (val: boolean) => void;
    const probe = vi
      .fn()
      .mockImplementationOnce(() => new Promise<boolean>((resolve) => { resolveProbe = resolve; }))
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce(true);

    const check = createCachedReadinessCheck(probe, { ttlMs: 15_000, failureTtlMs: 5_000 });

    // Burst of 5 concurrent callers shares 1 underlying probe
    const burst = Promise.all([check(), check(), check(), check(), check()]);
    expect(probe).toHaveBeenCalledTimes(1);
    resolveProbe(true);
    expect(await burst).toEqual([true, true, true, true, true]);

    // Cached hit within 15s TTL does not probe again
    now += 10_000;
    expect(await check()).toBe(true);
    expect(probe).toHaveBeenCalledTimes(1);

    // After 15s TTL expires, re-probes and caches failure for 5s
    now += 6_000;
    expect(await check()).toBe(false);
    expect(probe).toHaveBeenCalledTimes(2);
    now += 3_000;
    expect(await check()).toBe(false);
    expect(probe).toHaveBeenCalledTimes(2);

    // After failure TTL expires, recovers cleanly
    now += 3_000;
    expect(await check()).toBe(true);
    expect(probe).toHaveBeenCalledTimes(3);
  });
});
