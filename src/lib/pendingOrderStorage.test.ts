import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { updateProtectedQueue } from './pendingOrderStorage';

const fixture = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
  getLegacy: vi.fn(),
  removeLegacy: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android', isPluginAvailable: () => true },
  registerPlugin: () => ({ read: fixture.read, write: fixture.write }),
}));
vi.mock('@capacitor/preferences', () => ({
  Preferences: { get: fixture.getLegacy, remove: fixture.removeLegacy },
}));

const legacyValue = '[{"idempotencyKey":"legacy","orderPayload":{"userId":"owner"}}]';
const initialize = vi.fn((copies: Array<string | null>) => copies[0] ?? '[]');
const readOnly = (current: string) => ({ result: current });

beforeEach(() => {
  vi.resetAllMocks();
  initialize.mockImplementation(copies => copies[0] ?? '[]');
  fixture.read.mockResolvedValue({ value: null });
  fixture.write.mockResolvedValue(undefined);
  fixture.getLegacy.mockResolvedValue({ value: null });
  fixture.removeLegacy.mockResolvedValue(undefined);
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => legacyValue), removeItem: vi.fn() });
});

afterEach(() => vi.unstubAllGlobals());

it('keeps both legacy sources when Android encrypted storage cannot commit', async () => {
  fixture.write.mockRejectedValueOnce(new Error('Disk unavailable'));
  await expect(updateProtectedQueue(initialize, readOnly)).rejects.toThrow('Disk unavailable');
  expect(localStorage.removeItem).not.toHaveBeenCalled();
  expect(fixture.removeLegacy).not.toHaveBeenCalled();
});

it('removes plaintext sources after the Android encrypted store has persisted the migration', async () => {
  await expect(updateProtectedQueue(initialize, readOnly)).resolves.toEqual(legacyValue);
  expect(fixture.write).toHaveBeenCalledWith({ value: legacyValue });
  expect(fixture.write.mock.invocationCallOrder[0]).toBeLessThan(fixture.removeLegacy.mock.invocationCallOrder[0]);
  expect(localStorage.removeItem).toHaveBeenCalledWith('wawasan_pending_orders');
});

it('does not resurrect a removed booking from a stale plaintext copy', async () => {
  fixture.read.mockResolvedValue({ value: '[]' });
  await expect(updateProtectedQueue(initialize, readOnly)).resolves.toEqual('[]');
  expect(initialize).not.toHaveBeenCalled();
  expect(fixture.write).not.toHaveBeenCalled();
});
