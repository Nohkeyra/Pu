import { Router } from 'express';
import { createHash, timingSafeEqual } from 'crypto';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import { FieldValue } from 'firebase-admin/firestore';
import { getFirestore, getAdminApp, verifyFirebaseIdToken, hasAdminCredentials, isFirebaseAdminIdentity, firebaseTokenRevocationId, firebaseSessionRevocationId, grantAdminClaim } from '../firebaseAdmin.js';
import { verifyAdminToken, verifyWidgetRefreshToken, getWidgetParentRevocationId, signAdminJwt, verifyAdminJwt, WIDGET_SESSION_MAX_SECONDS } from '../adminAuth.js';
import { createDistributedRateLimiter } from '../distributedRateLimit.js';
import { deleteCustomerData } from '../services/accountDeletion.js';
import { PAKHUB_APP } from '../emailService.js';

const router = Router();

// Constant-time string comparison preventing timing attacks
export function secureCompare(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

const fcmTokenLimiter = createDistributedRateLimiter({
  prefix: 'fcm_token',
  limit: 20,
  windowMs: 15 * 60 * 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many FCM token registration requests.' },
});

// The shared-password admin login (POST /api/admin/login, ADMIN_PASSWORD) was removed on
// 2026-12-19: it was a second admin identity tied to no person. Admins sign in with their
// own Firebase account; ADMIN_EMAILS decides who is an admin (see firebaseAdmin.ts).

// Admin Verify Token Endpoint. For a Firebase admin it also copies the role onto the
// account as the `admin` custom claim (for Firestore rules); claimsUpdated tells the app
// to fetch a fresh ID token that carries it. No custom tokens are minted any more.
router.get('/admin/verify', verifyAdminToken, async (req, res) => {
  const userPayload = (req as any).adminPayload || (req as any).user;
  let claimsUpdated = false;
  if ((req as any).adminAuthSource === 'firebase' && userPayload?.admin !== true && hasAdminCredentials()) {
    try {
      claimsUpdated = await grantAdminClaim(userPayload.uid);
    } catch (err) {
      // The API still accepts this admin (ADMIN_EMAILS decides); only live Firestore reads wait.
      console.warn('[Admin Auth] Could not copy the admin role to the account:', err);
    }
  }

  return res.json({
    success: true,
    verified: true,
    admin: true,
    user: userPayload,
    ...(claimsUpdated ? { claimsUpdated: true } : {}),
  });
});

// Mint a fresh 24h widget Admin JWT while the caller still presents an
// unrevoked admin session (Admin JWT or Firebase Admin ID token).
router.post('/admin/refresh-widget-token', verifyWidgetRefreshToken, async (req, res) => {
  try {
    const userPayload = (req as any).adminPayload || (req as any).user;
    const adminEmail =
      userPayload?.email ||
      (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || '').split(',')[0].trim();
    const adminUid =
      userPayload?.uid ||
      'admin_' + createHash('sha256').update(adminEmail || 'admin@wawasan.local').digest('hex').slice(0, 12);
    const parentRevocationId = getWidgetParentRevocationId(userPayload);
    if (!parentRevocationId) {
      return res.status(401).json({ success: false, error: 'Unable to verify the parent admin session.' });
    }
    // A widget renews itself, but only for a limited time after the admin last had the
    // app open on the phone. Widget tokens carry the start forward; widget tokens issued
    // before this rule carry no start, so their own issue time starts the period.
    // For a Firebase session the start is the ID token's own issue time, not auth_time:
    // Firebase keeps auth_time from the first sign-in for as long as the phone stays signed
    // in (months), and fingerprint unlock reuses that session, so auth_time would end the
    // widget 30 days after the first sign-in with no way back short of a full sign-out.
    const sessionStartedAt = userPayload?.purpose === 'widget'
      ? Number(userPayload.sessionStartedAt ?? userPayload.iat)
      : Number(userPayload?.iat ?? userPayload?.auth_time);
    if (!Number.isSafeInteger(sessionStartedAt) || sessionStartedAt <= 0 ||
        Math.floor(Date.now() / 1000) - sessionStartedAt > WIDGET_SESSION_MAX_SECONDS) {
      return res.status(401).json({ success: false, error: 'Widget session ended. Open the app to renew it.' });
    }
    const expiresInSeconds = 24 * 60 * 60;
    const token = signAdminJwt(
      {
        uid: adminUid,
        ...(adminEmail ? { email: adminEmail } : {}),
        purpose: 'widget',
        parentRevocationId,
        sessionStartedAt,
      },
      expiresInSeconds
    );

    return res.json({
      success: true,
      token,
      expiresInSeconds,
    });
  } catch (err) {
    console.error('[Admin Auth] Widget token refresh error:', err);
    return res.status(500).json({ success: false, error: 'Unable to refresh widget token.' });
  }
});

// Revoke the presented admin credential, including the Firebase ID tokens used
// by normal admin sign-in. Store only its hash; other devices remain signed in.
// A signed, expired app JWT can still revoke its previously issued widget
// descendants. Repeating logout only rewrites the same revocation record.
router.post('/admin/logout', async (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const payload = token ? verifyAdminJwt(token, { allowExpired: true }) : null;

  // Logout may safely overwrite an existing hash record. Avoid a preliminary
  // Firestore lookup so a read failure cannot be mistaken for an expired token.
  const identity = !payload && token ? await verifyFirebaseIdToken(token, { checkSessionRevocation: false }) : null;
  if (payload?.jti || (identity && isFirebaseAdminIdentity(identity))) {
    try {
      const db = getFirestore();
      // Session records have no TTL: Firebase refresh credentials can outlive an
      // individual ID token. New sign-ins and other auth_time values remain valid.
      const expireAt = new Date(Date.now() + (payload ? 25 * 60 * 60 : 65 * 60) * 1000);
      const sessionKey = identity ? firebaseSessionRevocationId(identity) : null;
      const key = payload ? `jti_${payload.jti}` : sessionKey || firebaseTokenRevocationId(token!);
      await db.collection('admin_revocations').doc(key).set({
        ...(payload ? { jti: payload.jti } : {}),
        uid: payload?.uid || identity!.uid,
        revokedAt: FieldValue.serverTimestamp(),
        ...(!sessionKey ? { expireAt } : { tokenHash: createHash('sha256').update(token!).digest('hex') }),
      });
    } catch (err) {
      console.error('[Admin Logout] Failed to record session revocation:', err);
      return res.status(503).json({
        success: false,
        error: 'Could not revoke this admin session. Please retry logout.',
      });
    }
  }

  return res.json({ success: true, message: 'Log keluar berjaya' });
});

// Sign this admin out on every phone and browser, widgets included: every admin
// token for this account issued before now stops working. The caller signs in again.
router.post('/admin/logout-all', verifyAdminToken, async (req, res) => {
  const payload = (req as any).adminPayload || (req as any).user;
  const uid = typeof payload?.uid === 'string' ? payload.uid : '';
  if (!uid || uid.includes('/')) {
    return res.status(400).json({ success: false, error: 'Unable to identify this admin account.' });
  }
  try {
    const revokedBefore = Math.floor(Date.now() / 1000) * 1000;
    await getFirestore().collection('admin_revocations').doc(`admin_${uid}`).set({
      uid,
      revokedBefore,
      revokedAt: FieldValue.serverTimestamp(),
    });
    if (hasAdminCredentials()) {
      // Firebase admin sessions (the admin's own e-mail/Google account) are only ended by
      // revoking their refresh tokens: the admin_<uid> record above covers server JWTs.
      // If this fails, other phones stay signed in, so report failure instead of success.
      try {
        await getAuth(getAdminApp()).revokeRefreshTokens(uid);
      } catch (err) {
        console.error('[Admin Logout All] Firebase refresh token revocation failed:', err);
        return res.status(503).json({ success: false, error: 'Could not sign out other devices. Please retry.' });
      }
    }
    return res.json({ success: true });
  } catch (err) {
    console.error('[Admin Logout All] Failed to record revocation:', err);
    return res.status(503).json({ success: false, error: 'Could not sign out other devices. Please retry.' });
  }
});

// Admin Subscribe to FCM Topic
router.post('/admin/subscribe-to-topic', verifyAdminToken, async (req, res) => {
  try {
    const { token, topic } = req.body;
    if (!token || typeof token !== 'string' || !topic || typeof topic !== 'string') {
      return res.status(400).json({ success: false, error: 'Valid token and topic strings are required' });
    }
    if (!hasAdminCredentials()) {
      return res.status(503).json({ success: false, error: 'Firebase Admin credentials not configured on server' });
    }

    const app = getAdminApp();
    const messaging = getMessaging(app);
    const response = await messaging.subscribeToTopic([token.trim()], topic.trim());
    console.log("[FCM] Subscribed device token to topic '%s':", topic, response);
    return res.json({ success: true, topic, response });
  } catch (err) {
    console.error('[FCM] Error subscribing token to topic:', err);
    return res.status(500).json({ success: false, error: 'Failed to subscribe device token to topic.' });
  }
});

// Admin Unsubscribe from FCM Topic
router.post('/admin/unsubscribe-from-topic', verifyAdminToken, async (req, res) => {
  try {
    const { token, topic } = req.body;
    if (!token || typeof token !== 'string' || !topic || typeof topic !== 'string') {
      return res.status(400).json({ success: false, error: 'Valid token and topic strings are required' });
    }
    if (!hasAdminCredentials()) {
      return res.status(503).json({ success: false, error: 'Firebase Admin credentials not configured on server' });
    }

    const app = getAdminApp();
    const messaging = getMessaging(app);
    const response = await messaging.unsubscribeFromTopic([token.trim()], topic.trim());
    console.log("[FCM] Unsubscribed device token from topic '%s':", topic, response);
    return res.json({ success: true, topic, response });
  } catch (err) {
    console.error('[FCM] Error unsubscribing token from topic:', err);
    return res.status(500).json({ success: false, error: 'Failed to unsubscribe device token from topic.' });
  }
});

// Admin Send Test Push Notification
router.post('/admin/send-test-push', verifyAdminToken, async (req, res) => {
  try {
    const { target, topic = 'new_orders', token, title, body } = req.body;
    if (!hasAdminCredentials()) {
      return res.status(503).json({ success: false, error: 'Firebase Admin credentials not configured on server' });
    }
    const app = getAdminApp();
    const messaging = getMessaging(app);
    const pushTitle = title || 'Ujian Notifikasi FCM / FCM Test Push';
    const pushBody = body || 'Notifikasi tolak berfungsi dengan cemerlang pada peranti anda!';
    // A test meant for one phone must never fall through to every subscribed phone.
    if (target === 'token' && (typeof token !== 'string' || !token.trim()))
      return res.status(400).json({ success: false, error: 'This phone has no notification token yet.' });

    if (target === 'token') {
      const response = await messaging.send({
        token: token.trim(),
        notification: { title: pushTitle, body: pushBody },
        android: {
          notification: {
            channelId: 'order_status',
            sound: 'default',
            priority: 'high',
          },
        },
        data: {
          type: 'test_notification',
          timestamp: new Date().toISOString(),
        },
      });
      return res.json({ success: true, target: 'token', response });
    } else {
      const targetTopic = (topic || 'new_orders').trim();
      const response = await messaging.send({
        topic: targetTopic,
        notification: { title: pushTitle, body: pushBody },
        android: {
          notification: {
            channelId: 'order_status',
            sound: 'default',
            priority: 'high',
          },
        },
        data: {
          type: 'test_topic_notification',
          topic: targetTopic,
          timestamp: new Date().toISOString(),
        },
      });
      return res.json({ success: true, target: 'topic', topic: targetTopic, response });
    }
  } catch (err) {
    console.error('[FCM] Send test push failed:', err);
    return res.status(500).json({ success: false, error: 'Failed to send test push notification.' });
  }
});

const accountDeletionLimiter = createDistributedRateLimiter({
  prefix: 'account_deletion', limit: 5, windowMs: 15 * 60 * 1000,
});

router.post('/user/delete-account', accountDeletionLimiter, async (req, res) => {
  const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : '';
  const identity = token ? await verifyFirebaseIdToken(token, { allowPendingDeletion: true }) : null;
  if (!identity) return res.status(401).json({ success: false, error: 'Authentication is required.' });
  if (isFirebaseAdminIdentity(identity) || identity.uid === 'admin')
    return res.status(403).json({ success: false, error: 'Administrator accounts are protected.' });
  const age = Math.floor(Date.now() / 1000) - Number(identity.auth_time);
  if (!Number.isFinite(age) || age < -30 || age > 300)
    return res.status(403).json({ success: false, error: 'Recent authentication is required.' });
  try {
    await deleteCustomerData(identity.uid);
    return res.json({ success: true });
  } catch (error) {
    console.error('[Account deletion] Failed; retry the authenticated request.', error);
    return res.status(503).json({ success: false, error: 'Account deletion could not finish. Sign in again and retry.' });
  }
});

// User / Customer FCM Token Sync Endpoint
router.post('/user/fcm-token', fcmTokenLimiter, async (req, res) => {
  try {
    const { fcmToken, orderId, invoiceNo, app } = req.body || {};
    if (typeof fcmToken !== 'string' || !fcmToken.trim() || fcmToken.length > 4096) {
      return res.status(400).json({ success: false, error: 'fcmToken string is required' });
    }
    const cleanToken = fcmToken.trim();
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const identity = token ? await verifyFirebaseIdToken(token) : null;
    if (!identity) return res.status(401).json({ success: false, error: 'Authentication is required' });
    const uid = identity.uid;
    if ((orderId !== undefined && (typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(orderId))) ||
        (invoiceNo !== undefined && (typeof invoiceNo !== 'string' || !invoiceNo.trim() || invoiceNo.length > 100))) {
      return res.status(400).json({ success: false, error: 'Invalid order reference' });
    }
    const db = getFirestore();
    // Check ownership and write against one snapshot. Legacy orders without a UID
    // require the verified email from Firebase, never an address in the body.
    const result = await db.runTransaction(async tx => {
      const order = orderId
        ? await tx.get(db.collection('orders').doc(orderId))
        : invoiceNo
          ? (await tx.get(db.collection('orders').where('invoiceNo', '==', invoiceNo.trim()).limit(1))).docs[0]
          : null;
      if ((orderId || invoiceNo) && !order?.exists) return 404;
      if (order) {
        const data = order.data() || {};
        const owner = data.userId || data.uid;
        const email = typeof (data.email || data.customerEmail) === 'string' ? (data.email || data.customerEmail).trim().toLowerCase() : '';
        const ownsOrder = owner ? owner === uid : Boolean(identity.email_verified && identity.email && email && identity.email.trim().toLowerCase() === email);
        if (!ownsOrder || data.deletedByAdmin) return 403;
        tx.update(order.ref, { fcmToken: cleanToken, updatedAt: FieldValue.serverTimestamp() });
      }
      // The account keeps one device. PakHub names itself, because it draws its own order
      // notifications; a token from any other app clears the name again.
      tx.set(db.collection('users').doc(uid), {
        fcmToken: cleanToken,
        fcmApp: app === PAKHUB_APP ? PAKHUB_APP : null,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      return 200;
    });
    return res.status(result).json(result === 200 ? { success: true, ...(app === PAKHUB_APP ? { app: PAKHUB_APP } : {}) } : { success: false, error: result === 404 ? 'Order not found' : 'Not authorized for this order' });
  } catch (err) {
    console.error('[FCM] Save user token failed:', err);
    console.error('[authRoutes] /user/fcm-token:', err);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

export default router;
