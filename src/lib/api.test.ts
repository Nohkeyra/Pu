import { afterEach, describe, expect, it, vi } from 'vitest';

const { getAppEnvironment } = vi.hoisted(() => ({ getAppEnvironment: vi.fn() }));
vi.mock('./platform', () => ({ getAppEnvironment }));

import { getApiUrl } from './api';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('getApiUrl', () => {
  it('keeps the Vercel API request on the same origin', () => {
    getAppEnvironment.mockReturnValue('webapp');
    vi.stubGlobal('window', { location: { origin: 'https://wawasanhub.vercel.app' } });
    expect(getApiUrl('/api/orders')).toBe('/api/orders');
  });

  it('uses the configured backend on Firebase Hosting', () => {
    getAppEnvironment.mockReturnValue('webapp');
    vi.stubGlobal('window', { location: { origin: 'https://restoran-wawasan.web.app' } });
    vi.stubEnv('VITE_API_URL', 'https://api.example.org/');
    expect(getApiUrl('/api/orders')).toBe('https://api.example.org/api/orders');
  });

  it('uses the configured HTTPS origin for the native app', () => {
    getAppEnvironment.mockReturnValue('android_apk');
    vi.stubEnv('VITE_API_URL_ANDROID', ' https://api.example.org/ ');
    expect(getApiUrl('/api/orders')).toBe('https://api.example.org/api/orders');
  });

  it('rejects non-HTTPS Android origins', () => {
    getAppEnvironment.mockReturnValue('android_apk');
    vi.stubEnv('VITE_API_URL_ANDROID', 'http://api.example.org');
    expect(() => getApiUrl('/api/orders')).toThrow('HTTPS origin');
  });
});
