import { Router } from 'express';
import { verifyCustomerIdToken } from '../firebaseAdmin.js';
import { createLocalRateLimiter } from '../distributedRateLimit.js';
import { markInboxRead, readInbox } from '../services/customerInbox.js';

/** The customer's in-app inbox. Pu and PakHub both use it: keep the answer's shape stable. */
const router = Router();
const inboxLimiter = createLocalRateLimiter({ limit: 120 });

router.get('/inbox', inboxLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const uid = await verifyCustomerIdToken(req);
    if (!uid) return res.status(401).json({ success: false, error: 'Sign in to read your messages.' });
    return res.json({ success: true, ...(await readInbox(uid, req.query.lang === 'en' ? 'en' : 'bm')) });
  } catch (err) {
    console.error('[Inbox] Read failed:', err);
    return res.status(500).json({ success: false, error: 'Could not load your messages.' });
  }
});

router.post('/inbox/read', inboxLimiter, async (req, res) => {
  try {
    const uid = await verifyCustomerIdToken(req);
    if (!uid) return res.status(401).json({ success: false, error: 'Sign in to read your messages.' });
    await markInboxRead(uid);
    return res.json({ success: true });
  } catch (err) {
    console.error('[Inbox] Mark read failed:', err);
    return res.status(500).json({ success: false, error: 'Could not update your messages.' });
  }
});

export default router;
