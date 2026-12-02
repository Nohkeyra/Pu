import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockNativeShare = vi.hoisted(() => vi.fn());
const mockIsNative = vi.hoisted(() => vi.fn(() => false));
const mockSafeCopy = vi.hoisted(() => vi.fn(async () => true));

vi.mock('@capacitor/share', () => ({
  Share: {
    share: mockNativeShare,
  },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: mockIsNative,
  },
}));

vi.mock('@/lib/utils', () => ({
  safeCopyToClipboard: mockSafeCopy,
}));

import { buildOrderFormUrl, buildShareableUrl, ORDER_FORM_URL, PROD_ORIGIN, shareOrderForm } from './share';

describe('share utility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsNative.mockReturnValue(false);
    mockSafeCopy.mockResolvedValue(true);
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
      writable: true,
    });
  });

  it('builds production URLs pointing to the live origin', () => {
    expect(buildOrderFormUrl()).toBe(ORDER_FORM_URL);
    expect(buildOrderFormUrl()).toBe(`${PROD_ORIGIN}/#/order`);
    expect(buildShareableUrl('#/order')).toBe(`${PROD_ORIGIN}/#/order`);
  });

  it('uses Capacitor native Share sheet on mobile APK and avoids duplicate URLs', async () => {
    mockIsNative.mockReturnValue(true);
    mockNativeShare.mockResolvedValue({ activityType: 'whatsapp' });

    const outcome = await shareOrderForm({
      title: 'Restoran Wawasan',
      message: `Order here: ${ORDER_FORM_URL}`,
      dialogTitle: 'Share order form',
    });

    expect(outcome).toBe('shared');
    expect(mockNativeShare).toHaveBeenCalledWith({
      title: 'Restoran Wawasan',
      text: 'Order here:',
      url: ORDER_FORM_URL,
      dialogTitle: 'Share order form',
    });
    expect(mockSafeCopy).not.toHaveBeenCalled();
  });

  it('returns cancelled without clipboard fallback when native Share is dismissed', async () => {
    mockIsNative.mockReturnValue(true);
    mockNativeShare.mockRejectedValue(new Error('Share canceled'));

    const outcome = await shareOrderForm({ message: 'Tempah katering:' });
    expect(outcome).toBe('cancelled');
    expect(mockSafeCopy).not.toHaveBeenCalled();
  });

  it('uses Web Share API on supported browsers', async () => {
    const webShare = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis, 'navigator', {
      value: { share: webShare },
      configurable: true,
      writable: true,
    });

    const outcome = await shareOrderForm({
      title: 'Order Catering',
      message: 'Click to order:',
    });

    expect(outcome).toBe('shared');
    expect(webShare).toHaveBeenCalledWith({
      title: 'Order Catering',
      text: 'Click to order:',
      url: ORDER_FORM_URL,
    });
  });

  it('falls back to copying custom message + link on desktop browsers without Web Share', async () => {
    const outcome = await shareOrderForm({
      message: 'Tempah katering di sini:',
    });

    expect(outcome).toBe('copied');
    expect(mockSafeCopy).toHaveBeenCalledWith(`Tempah katering di sini:\n${ORDER_FORM_URL}`);
  });
});
