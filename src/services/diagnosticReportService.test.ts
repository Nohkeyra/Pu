import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const user = vi.hoisted(() => ({ current: { uid: 'u1', getIdToken: async () => 'token' } as null | { uid: string; getIdToken: () => Promise<string> } }));
vi.mock('@/firebaseConfig', () => ({ auth: { get currentUser() { return user.current; } } }));
vi.mock('firebase/auth', () => ({ onAuthStateChanged: vi.fn(() => () => {}) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true } }));
vi.mock('@capacitor/device', () => ({ Device: { getInfo: async () => ({ manufacturer: 'Google', model: 'Pixel 7', osVersion: '16' }) } }));

import { buildReport, flushPendingReports, submitReport } from './diagnosticReportService';

const answer = (status: number) => new Response('{}', { status });
const fetchMock = vi.fn<typeof fetch>();
const sentIds = () => fetchMock.mock.calls.map(call => JSON.parse(String(call[1]?.body)).reportId);
const waiting = () => JSON.parse(localStorage.getItem('wawasan_diag_pending') || '[]');
const make = () => buildReport([{ id: 'network', status: 'pass', error: '' }]);

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => { kept.set(key, value); },
    removeItem: (key: string) => { kept.delete(key); },
  });
  user.current = { uid: 'u1', getIdToken: async () => 'token' };
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('sending a self-test report', () => {
  it('describes the phone and the app and nothing about the person', async () => {
    const report = await make();
    expect(Object.keys(report).sort()).toEqual(['app', 'checks', 'model', 'os', 'platform', 'reportId', 'takenAt', 'version']);
    expect(report).toMatchObject({ app: 'pu', model: 'Google Pixel 7', os: 'Android 16' });
  });

  it('tries again with the same id and forgets it once delivered', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(answer(503)).mockResolvedValueOnce(answer(201));
    expect(await submitReport('u1', await make(), [0, 0])).toBe('delivered');
    expect(new Set(sentIds()).size).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(waiting()).toHaveLength(0);
  });

  it('keeps an undelivered report for later, for the same account only', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const report = await make();
    expect(await submitReport('u1', report, [0])).toBe('pending');
    expect(waiting()).toHaveLength(1);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(answer(200));
    user.current = { uid: 'u2', getIdToken: async () => 'other' };
    expect(await flushPendingReports()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    user.current = { uid: 'u1', getIdToken: async () => 'token' };
    expect(await flushPendingReports()).toBe('delivered');
    expect(sentIds()).toEqual([report.reportId]);
    expect(waiting()).toHaveLength(0);
  });

  it('gives up a report the server will never take', async () => {
    fetchMock.mockResolvedValue(answer(400));
    expect(await submitReport('u1', await make(), [0, 0])).toBe('rejected');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(waiting()).toHaveLength(0);
  });

  it('sends once when two callers ask at the same time', async () => {
    fetchMock.mockImplementation(async () => answer(201));
    const report = await make();
    const [first, second] = await Promise.all([submitReport('u1', report, []), flushPendingReports()]);
    expect([first, second]).toEqual(['delivered', 'delivered']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
