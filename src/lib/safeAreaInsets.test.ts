import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const plugin = vi.hoisted(() => ({ getSafeAreaInsets: vi.fn(), addListener: vi.fn() }));
vi.mock('capacitor-plugin-safe-area', () => ({ SafeArea: plugin }));

import { SECOND_READ_MS, watchSafeAreaInsets } from './safeAreaInsets';

const none = { top: 0, bottom: 0, left: 0, right: 0 };
const bars = { top: 48, bottom: 24, left: 0, right: 0 };

describe('watchSafeAreaInsets', () => {
  const remove = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    plugin.getSafeAreaInsets.mockReset();
    plugin.addListener.mockReset().mockResolvedValue({ remove });
    remove.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('applies nothing while the phone has not answered, however long that takes', async () => {
    let answer: (value: unknown) => void = () => undefined;
    plugin.getSafeAreaInsets.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    const apply = vi.fn();
    watchSafeAreaInsets(apply);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(apply).not.toHaveBeenCalled();
    answer({ insets: bars });
    await vi.advanceTimersByTimeAsync(0);
    expect(apply).toHaveBeenCalledWith(bars);
  });

  it('asks again, so an early answer of no insets is corrected', async () => {
    plugin.getSafeAreaInsets.mockResolvedValueOnce({ insets: none }).mockResolvedValue({ insets: bars });
    const apply = vi.fn();
    watchSafeAreaInsets(apply);
    await vi.advanceTimersByTimeAsync(SECOND_READ_MS);
    expect(apply).toHaveBeenLastCalledWith(bars);
  });

  it('stops listening and ignores late answers once stopped', async () => {
    plugin.getSafeAreaInsets.mockResolvedValue({ insets: bars });
    const apply = vi.fn();
    const stop = watchSafeAreaInsets(apply);
    stop();
    await vi.advanceTimersByTimeAsync(SECOND_READ_MS);
    expect(apply).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalled();
  });
});
