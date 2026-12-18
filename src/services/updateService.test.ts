import { afterEach, describe, it, expect, vi } from 'vitest';
import { getDoc } from 'firebase/firestore';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { Capacitor } from '@capacitor/core';
import { compareVersions, downloadAndApplyCapgoOta, fetchLatestAppVersion, hasVerifiableOtaBundle, isUpdateRequired, NO_PUBLISHED_RELEASE, type AppVersionConfig } from './updateService';

vi.mock('@/firebaseConfig', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), onSnapshot: vi.fn(), getDoc: vi.fn() }));
vi.mock('@capgo/capacitor-updater', () => ({ CapacitorUpdater: { download: vi.fn(), set: vi.fn() } }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// F-TEST (audit 2026-08-11): compareVersions/isUpdateRequired decide whether
// the app force-updates a customer or silently offers an optional update.
// A wrong result here either traps a customer in an update loop (isForce
// wrongly true) or lets them run an unsupported version silently (isForce
// wrongly false) — high real-world cost if it regresses, and both functions
// are pure (no Firebase/Capacitor calls), so they're cheap and safe to
// cover directly.

describe('compareVersions', () => {
  it('returns 1 when v1 is newer', () => {
    expect(compareVersions('1.2.5', '1.2.4')).toBe(1);
  });

  it('returns -1 when v1 is older', () => {
    expect(compareVersions('1.2.4', '1.2.5')).toBe(-1);
  });

  it('returns 0 when versions are equal', () => {
    expect(compareVersions('1.2.5', '1.2.5')).toBe(0);
  });

  it('handles a "v" prefix the same as without it', () => {
    expect(compareVersions('v1.3.0', '1.2.9')).toBe(1);
  });

  it('coerces a two-part version (e.g. "1.2") by treating it as 1.2.0', () => {
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1.2', '1.1.9')).toBe(1);
  });

  it('falls back to 0.0.0 for a completely invalid version string, rather than throwing', () => {
    expect(() => compareVersions('not-a-version', 'also-not-a-version')).not.toThrow();
    expect(compareVersions('not-a-version', 'also-not-a-version')).toBe(0);
  });

  it('treats an invalid version as older than any valid version', () => {
    expect(compareVersions('not-a-version', '1.0.0')).toBe(-1);
  });
});

describe('isUpdateRequired', () => {
  const baseConfig: AppVersionConfig = {
    latestVersion: '1.3.0',
    minVersion: '1.2.0',
    buildNumber: 130,
    apkUrl: 'https://example.com/app.apk',
    releaseNotes: [],
    forceUpdate: false,
    updatedAt: new Date().toISOString(),
  };

  it('does not announce or force an update when the published release registry is unavailable', () => {
    expect(isUpdateRequired(NO_PUBLISHED_RELEASE, '1.2.0', 120)).toEqual({ hasUpdate: false, isForce: false });
  });

  it('flags an optional update when latestVersion is newer than current, but current still meets minVersion', () => {
    const result = isUpdateRequired(baseConfig, '1.2.5');
    expect(result.hasUpdate).toBe(true);
    expect(result.isForce).toBe(false);
  });

  it('does not flag an update when current already matches latestVersion', () => {
    const result = isUpdateRequired(baseConfig, '1.3.0');
    expect(result.hasUpdate).toBe(false);
    expect(result.isForce).toBe(false);
  });

  it('does not flag an update or force update when current already matches latestVersion, even if forceUpdate flag is true', () => {
    const forcedConfig: AppVersionConfig = { ...baseConfig, forceUpdate: true };
    const result = isUpdateRequired(forcedConfig, '1.3.0', 130);
    expect(result.hasUpdate).toBe(false);
    expect(result.isForce).toBe(false);
  });

  it('flags an update when versions match but remote buildNumber is higher', () => {
    const result = isUpdateRequired(baseConfig, '1.3.0', 125);
    expect(result.hasUpdate).toBe(true);
    expect(result.isForce).toBe(false);
  });

  it('does not flag an update when versions match and local buildNumber is newer than remote', () => {
    const result = isUpdateRequired(baseConfig, '1.3.0', 135);
    expect(result.hasUpdate).toBe(false);
    expect(result.isForce).toBe(false);
  });

  it('forces an update when current version is below minVersion, even if forceUpdate flag is false', () => {
    const result = isUpdateRequired(baseConfig, '1.1.0');
    expect(result.hasUpdate).toBe(true);
    expect(result.isForce).toBe(true);
  });

  it('forces an update when forceUpdate flag is explicitly true, even if current meets minVersion', () => {
    const forcedConfig: AppVersionConfig = { ...baseConfig, forceUpdate: true };
    const result = isUpdateRequired(forcedConfig, '1.2.9');
    expect(result.isForce).toBe(true);
  });

  it('does not flag hasUpdate when current is already newer than latestVersion (e.g. a beta ahead of remote config)', () => {
    const result = isUpdateRequired(baseConfig, '1.4.0');
    expect(result.hasUpdate).toBe(false);
  });
});


describe('fetchLatestAppVersion', () => {
  it('uses a verified published release from the API when Firestore stalls', async () => {
    vi.useFakeTimers();
    vi.mocked(getDoc).mockImplementation(() => new Promise(() => {}));
    const published = { latestVersion: '2.0.0', apkUrl: 'https://example.test/app.apk' };
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify(published)));
    vi.stubGlobal('fetch', request);

    const result = fetchLatestAppVersion();
    expect(request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(result).resolves.toMatchObject(published);
    expect(request).toHaveBeenCalledWith(expect.stringContaining('/api/app-version'), {
      signal: expect.any(AbortSignal), cache: 'no-store',
    });
  });

  it('ends the version check when the API never responds', async () => {
    vi.useFakeTimers();
    vi.mocked(getDoc).mockRejectedValueOnce(new Error('Firestore unavailable'));
    const controller = new AbortController();
    const deadline = vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    const request = vi.fn((_url, options: RequestInit) => new Promise<Response>((_, reject) => {
      options.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
    }));
    vi.stubGlobal('fetch', request);

    const result = fetchLatestAppVersion();
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(result).resolves.toBe(NO_PUBLISHED_RELEASE);
    expect(deadline).toHaveBeenCalledWith(8_000);
    expect(controller.signal.aborted).toBe(true);
  });
});

describe('Capgo OTA checksum', () => {
  const sha = 'a'.repeat(64);
  const url = 'https://github.com/Nohkeyra/Pu/releases/download/v1.3.418/bundle.zip';

  it('offers OTA only when the server recorded a SHA-256 for the bundle', () => {
    expect(hasVerifiableOtaBundle({ bundleUrl: url, bundleSha256: sha })).toBe(true);
    expect(hasVerifiableOtaBundle({ bundleUrl: url })).toBe(false);
    expect(hasVerifiableOtaBundle({ bundleUrl: url, bundleSha256: 'ABC' })).toBe(false);
    expect(hasVerifiableOtaBundle({ bundleUrl: '', bundleSha256: sha })).toBe(false);
  });

  it('passes the checksum to Capgo and refuses a bundle without one', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.mocked(CapacitorUpdater.download).mockResolvedValue({ id: 'b1' } as never);
    vi.mocked(CapacitorUpdater.set).mockResolvedValue(undefined as never);
    expect(await downloadAndApplyCapgoOta(url, '1.3.418', '')).toBe(false);
    expect(CapacitorUpdater.download).not.toHaveBeenCalled();
    expect(await downloadAndApplyCapgoOta(url, '1.3.418', sha)).toBe(true);
    expect(CapacitorUpdater.download).toHaveBeenCalledWith({ url, version: '1.3.418', checksum: sha });
  });
});
