import { afterEach, describe, expect, it, vi } from 'vitest';
import { RetryableOrderSubmissionError, submitOrderRequest } from './orderSubmissionRequest';

vi.mock('./api', () => ({ getApiUrl: (path: string) => path }));

const payload = { idempotencyKey: 'booking-key' };
const headers = { Authorization: 'Bearer fixture' };

afterEach(() => vi.unstubAllGlobals());

describe('submitOrderRequest', () => {
  it.each([502, 503, 504])('preserves a booking for manual retry after HTTP %s', async status => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status })));
    await expect(submitOrderRequest(payload, headers)).rejects.toBeInstanceOf(RetryableOrderSubmissionError);
  });

  it('does not treat a validation error as retryable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 400 })));
    const error = await submitOrderRequest(payload, headers).catch((reason: unknown) => reason);
    expect(error).toEqual(new Error('Submission failed with status: 400'));
    expect(error).not.toBeInstanceOf(RetryableOrderSubmissionError);
  });

  it('treats failure while reading a confirmation body as retryable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => { throw new DOMException('Deadline exceeded', 'TimeoutError'); },
    }));
    await expect(submitOrderRequest(payload, headers)).rejects.toBeInstanceOf(RetryableOrderSubmissionError);
  });
});
