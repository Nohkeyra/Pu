import type { Order } from '@/types';
import { getApiUrl } from './api';
import { safeJsonStringify } from './utils';

interface OrderSubmissionResult {
  id: string;
  invoiceNo?: string;
  prices?: Order['prices'];
  totalAmount?: number;
}

export class RetryableOrderSubmissionError extends Error {
  constructor(readonly cause: unknown) {
    super('The booking confirmation could not be received.');
  }
}

const TRANSIENT_GATEWAY_STATUSES = new Set([502, 503, 504]);

export async function submitOrderRequest(
  payload: Record<string, unknown>,
  headers: Record<string, string>,
): Promise<OrderSubmissionResult> {
  const url = getApiUrl('/api/orders');
  const body = safeJsonStringify(payload);
  try {
    // Keep the deadline active until the confirmation body has been read.
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(30_000),
    });
    if (TRANSIENT_GATEWAY_STATUSES.has(response.status)) {
      throw new RetryableOrderSubmissionError(response.status);
    }
    if (!response.ok) throw new Error(`Submission failed with status: ${response.status}`);
    const result = await response.json();
    if (typeof result?.id !== 'string' || !result.id) throw new Error('Missing booking confirmation.');
    return result;
  } catch (error) {
    if (error instanceof TypeError || (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name))) {
      throw new RetryableOrderSubmissionError(error);
    }
    throw error;
  }
}
