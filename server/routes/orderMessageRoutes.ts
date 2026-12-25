import { Router, type Response } from 'express';
import { verifyAdminToken } from '../adminAuth.js';
import { accountOrIpRateLimitKey } from '../accountRateLimitKey.js';
import { createDistributedRateLimiter, createLocalRateLimiter } from '../distributedRateLimit.js';
import { OrderMessageError, readOrderMessages, sendOrderMessage } from '../services/orderMessages.js';
import { isValidOrderMessage, ORDER_MESSAGE_MAX_LENGTH } from '../../src/lib/orderMessages.js';

/**
 * An admin's messages to the customer of one order. Pu and PakHub both use it: keep the shape stable.
 * The recipient comes from the order, never from the request, and no message is ever logged.
 */
const router = Router();
const ORDER_ID = /^[A-Za-z0-9_-]{1,100}$/;
const KEY = /^[A-Za-z0-9_-]{5,50}$/;

const readLimiter = createLocalRateLimiter({ limit: 120, keyGenerator: accountOrIpRateLimitKey });
const sendLimiter = createDistributedRateLimiter({
  prefix: 'order_message',
  limit: 30,
  keyGenerator: accountOrIpRateLimitKey,
  message: { success: false, code: 'TOO_MANY_MESSAGES', error: 'Too many messages. Please try again later.' },
});

function fail(res: Response, error: unknown) {
  if (error instanceof OrderMessageError) {
    return res.status(error.status).json({ success: false, code: error.code, error: error.code });
  }
  console.error('[Order message] Failed:', (error as { code?: unknown })?.code ?? (error as Error)?.name);
  return res.status(500).json({ success: false, error: 'Internal server error' });
}

router.get('/admin/orders/:id/messages', verifyAdminToken, readLimiter, async (req, res) => {
  const orderId = req.params.id;
  if (typeof orderId !== 'string' || !ORDER_ID.test(orderId)) return res.status(400).json({ success: false, error: 'A valid order is required.' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    return res.json({ success: true, ...(await readOrderMessages(orderId)) });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/admin/orders/:id/messages', verifyAdminToken, sendLimiter, async (req, res) => {
  const orderId = req.params.id;
  const { text, idempotencyKey: key } = req.body || {};
  if (typeof orderId !== 'string' || !ORDER_ID.test(orderId)) return res.status(400).json({ success: false, error: 'A valid order is required.' });
  if (!isValidOrderMessage(text)) {
    return res.status(400).json({ success: false, code: 'INVALID_MESSAGE', error: `A message of 1 to ${ORDER_MESSAGE_MAX_LENGTH} characters is required.` });
  }
  if (typeof key !== 'string' || !KEY.test(key)) return res.status(400).json({ success: false, error: 'A valid idempotency key is required.' });
  try {
    const sentBy = (req as typeof req & { user?: { uid?: string } }).user?.uid || 'admin';
    return res.json({ success: true, message: await sendOrderMessage({ orderId, text, key, sentBy }) });
  } catch (error) {
    return fail(res, error);
  }
});

export default router;
