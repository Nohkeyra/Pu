import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true } }));
vi.mock('@/lib/api', () => ({ getApiUrl: (path: string) => path }));

import { reportClientError } from './clientErrorService';

const fetchMock = vi.fn<typeof fetch>(async () => new Response('{}'));
const screenSent = () => JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body)).screen;

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('telling the server about an error', () => {
  // The app's pages live behind the #, so the path of the address is "/" on every one of them.
  it.each([
    ['#/admin', '/admin'],
    ['#/profile?booking=abc123', '/profile'],
    ['', '/'],
  ])('names the screen of %s without what follows it', async (hash, screen) => {
    vi.stubGlobal('window', { location: { hash, pathname: '/' } });
    await reportClientError(new Error(`broken on ${hash}`));
    expect(screenSent()).toBe(screen);
  });
});
