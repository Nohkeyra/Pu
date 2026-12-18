import type express from "express";
import { createHmac, timingSafeEqual, randomBytes } from "crypto";
import { hasAdminCredentials, getFirestore, firebaseSessionRevocationId, isFirebaseAdminIdentity, verifyFirebaseIdToken } from "./firebaseAdmin.js";
import { createDistributedRateLimiter } from "./distributedRateLimit.js";

export interface AdminJwtPayload {
  uid: string;
  email?: string;
  admin: boolean;
  role: string;
  iat: number;
  exp: number;
  jti: string;
  purpose?: "widget";
  parentRevocationId?: string;
  /** Widget tokens only: when the admin sign-in behind this widget chain happened (seconds). */
  sessionStartedAt?: number;
}

const ADMIN_JWT_LIFETIME_SECONDS = 24 * 60 * 60;
/** A widget keeps renewing its own token for at most this long after the admin last signed in. */
export const WIDGET_SESSION_MAX_SECONDS = 30 * 24 * 60 * 60;
const ADMIN_JWT_CLOCK_SKEW_SECONDS = 30;

const EPHEMERAL_DEV_JWT_SECRET = randomBytes(32).toString("hex");
let warnedMissingSecretInProduction = false;

export function getJwtSecret(): string {
  const configured = process.env.ADMIN_JWT_SECRET || process.env.JWT_SECRET;
  if (configured && configured.trim()) {
    return configured.trim();
  }

  if (process.env.NODE_ENV === "production") {
    if (!warnedMissingSecretInProduction) {
      warnedMissingSecretInProduction = true;
      console.error(
        "[Admin Auth] FATAL: ADMIN_JWT_SECRET (or JWT_SECRET) is not set in production. " +
        "All admin authentication will fail until this is configured."
      );
    }
    throw new Error(
      "[Admin Auth] ADMIN_JWT_SECRET (or JWT_SECRET) must be set in production. " +
      "Refusing to sign or verify admin tokens with an unconfigured secret."
    );
  }

  return EPHEMERAL_DEV_JWT_SECRET;
}

export function signAdminJwt(payload: Partial<AdminJwtPayload>, expiresInSeconds = ADMIN_JWT_LIFETIME_SECONDS): string {
  const secret = getJwtSecret();
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: AdminJwtPayload = {
    uid: payload.uid || "admin-root",
    email: payload.email || (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || "").split(",")[0].trim() || undefined,
    admin: true,
    role: "admin",
    iat: now,
    exp: now + expiresInSeconds,
    jti: randomBytes(16).toString("hex"),
    ...payload,
  };

  const b64Header = Buffer.from(JSON.stringify(header)).toString("base64url");
  const b64Payload = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(`${b64Header}.${b64Payload}`)
    .digest("base64url");

  return `${b64Header}.${b64Payload}.${signature}`;
}

export function verifyAdminJwt(token: string, { allowExpired = false } = {}): AdminJwtPayload | null {
  try {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [b64Header, b64Payload, signature] = parts;
    const secret = getJwtSecret();
    const expectedSig = createHmac("sha256", secret)
      .update(`${b64Header}.${b64Payload}`)
      .digest("base64url");

    const sigBuf = Buffer.from(signature);
    const expectedSigBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedSigBuf.length || !timingSafeEqual(sigBuf, expectedSigBuf)) {
      return null;
    }

    const header = JSON.parse(Buffer.from(b64Header, "base64url").toString("utf8"));
    if (header?.alg !== "HS256" || header.typ !== "JWT") return null;

    const payloadJson = Buffer.from(b64Payload, "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson) as AdminJwtPayload;
    const now = Math.floor(Date.now() / 1000);

    if (!payload || payload.admin !== true || payload.role !== "admin" ||
        (payload.purpose !== undefined && payload.purpose !== "widget") ||
        (payload.purpose === "widget" &&
          (typeof payload.parentRevocationId !== "string" ||
            !/^(jti_[a-f0-9]{32}|firebase_session_[^/]+_[0-9]+)$/.test(payload.parentRevocationId))) ||
        typeof payload.uid !== "string" || !payload.uid || payload.uid.includes("/") ||
        typeof payload.jti !== "string" || !/^[a-f0-9]{32}$/.test(payload.jti) ||
        !Number.isSafeInteger(payload.iat) || payload.iat <= 0 ||
        payload.iat > now + ADMIN_JWT_CLOCK_SKEW_SECONDS ||
        !Number.isSafeInteger(payload.exp) || (!allowExpired && payload.exp <= now) ||
        payload.exp <= payload.iat || payload.exp - payload.iat > ADMIN_JWT_LIFETIME_SECONDS ||
        (payload.sessionStartedAt !== undefined &&
          (!Number.isSafeInteger(payload.sessionStartedAt) || payload.sessionStartedAt <= 0 ||
            payload.sessionStartedAt > payload.iat + ADMIN_JWT_CLOCK_SKEW_SECONDS))) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// Async JWT verification with Firestore revocation & blacklist check
export async function verifyAdminJwtWithRevocation(token: string, allowWidget = false): Promise<AdminJwtPayload | null> {
  const payload = verifyAdminJwt(token);
  if (!payload || (payload.purpose === "widget" && !allowWidget)) return null;

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }

  const allowed = (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (!allowed.includes(email)) {
    return null;
  }

  try {
    const db = getFirestore();
    const revocations = db.collection('admin_revocations');
    const refs = [revocations.doc(`jti_${payload.jti}`), revocations.doc(`admin_${payload.uid}`)];
    if (payload.parentRevocationId) refs.push(revocations.doc(payload.parentRevocationId));
    const [jtiSnap, adminRevokeSnap, parentSnap] = await db.getAll(...refs);
    if (jtiSnap.exists || parentSnap?.exists) return null;

    if (adminRevokeSnap.exists) {
      const data = adminRevokeSnap.data();
      const revokedBefore = data?.revokedBefore?.toMillis ? data.revokedBefore.toMillis() : (data?.revokedBefore ? Number(data.revokedBefore) : 0);
      if (revokedBefore && payload.iat * 1000 < revokedBefore) {
        return null;
      }
    }
  } catch (err) {
    // Always fail-closed on revocation DB error in every environment
    console.error('[Admin Auth] Revocation check failed securely (fail-closed):', err);
    return null;
  }

  return payload;
}

export const adminLoginLimiter = createDistributedRateLimiter({
  prefix: "admin_login",
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many login attempts. Please try again later." },
  skipSuccessfulRequests: true,
});

export function verifyAdminToken(req: express.Request, res: express.Response, next: express.NextFunction) {
  return verifyAdminRequest(req, res, next, false);
}

export function verifyWidgetRefreshToken(req: express.Request, res: express.Response, next: express.NextFunction) {
  return verifyAdminRequest(req, res, next, true);
}

export function getWidgetParentRevocationId(identity: { uid: string; auth_time?: number; jti?: string; parentRevocationId?: string }) {
  return identity.parentRevocationId ?? (identity.jti ? `jti_${identity.jti}` : firebaseSessionRevocationId(identity));
}

async function verifyAdminRequest(req: express.Request, res: express.Response, next: express.NextFunction, allowWidget: boolean) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
  
  if (!token) {
    return res.status(401).json({ error: "Unauthorized: Missing session token" });
  }

  // 1. Verify via server-signed Admin JWT with revocation & jti checks
  const jwtPayload = await verifyAdminJwtWithRevocation(token, allowWidget);
  if (jwtPayload && jwtPayload.admin === true) {
    (req as any).user = jwtPayload;
    (req as any).adminPayload = jwtPayload;
    return next();
  }

  // 2. Verify via Firebase ID token if Firebase Admin credentials are configured
  if (hasAdminCredentials()) {
    try {
      const decodedToken = await verifyFirebaseIdToken(token);
      if (!decodedToken) return res.status(401).json({ error: 'Unauthorized: Invalid or revoked Firebase session' });
      
      if (!isFirebaseAdminIdentity(decodedToken)) {
        return res.status(401).json({ error: "Unauthorized: Token is not an admin token" });
      }

      (req as any).user = decodedToken;
      (req as any).adminPayload = decodedToken;
      return next();
    } catch (err) {
      console.warn('[Admin Auth] Firebase verifyIdToken failed:', err);
    }
  }

  return res.status(401).json({ error: "Unauthorized: Invalid or expired admin session token" });
}


