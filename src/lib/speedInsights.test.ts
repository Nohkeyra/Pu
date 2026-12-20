import { describe, expect, it } from 'vitest';
import { shouldLoadSpeedInsights } from './speedInsights';

describe('Vercel Speed Insights', () => {
  it('loads only on a web build made by Vercel', () => {
    expect(shouldLoadSpeedInsights({ isNative: false, builtOnVercel: 'true' })).toBe(true);
  });

  it('stays off on Render, local builds and the APK', () => {
    expect(shouldLoadSpeedInsights({ isNative: false, builtOnVercel: '' })).toBe(false);
    expect(shouldLoadSpeedInsights({ isNative: false, builtOnVercel: undefined })).toBe(false);
    expect(shouldLoadSpeedInsights({ isNative: true, builtOnVercel: 'true' })).toBe(false);
  });
});
