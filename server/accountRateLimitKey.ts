import type { Request } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { verifyAdminJwt } from './adminAuth.js';
import { getAdminApp, hasAdminCredentials } from './firebaseAdmin.js';
import { rateLimitKeyGenerator } from './distributedRateLimit.js';

/**
 * Signed-in callers get their own bucket, so staff sharing one Wi-Fi address
 * don't use up each other's limit. Only a token whose signature checks out
 * counts; anything else falls back to the caller's address. The route's own
 * auth still decides access: this only picks the rate-limit bucket.
 */
export async function accountOrIpRateLimitKey(req: Request): Promise<string> {
  const authHeader = req.headers?.authorization;
  const token = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token) {
    const adminSession = verifyAdminJwt(token);
    if (adminSession) return `account:${adminSession.uid}`;
    if (hasAdminCredentials()) {
      try {
        const decoded = await getAuth(getAdminApp()).verifyIdToken(token);
        return `account:${decoded.uid}`;
      } catch {
        // Invalid or expired token: limit by address like any anonymous caller.
      }
    }
  }
  return rateLimitKeyGenerator(req);
}
