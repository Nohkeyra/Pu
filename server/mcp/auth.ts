import type { NextFunction, Request, Response } from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import {
  firebaseSessionRevocationId, getAdminApp, getFirestore, isFirebaseAdminIdentity,
  verifyFirebaseIdToken,
} from '../firebaseAdmin.js';
import { createDistributedRateLimiter } from '../distributedRateLimit.js';
import { fetchPublicJson } from '../services/remoteResource.js';

// One vendor-neutral scope for this private admin connector. The OAuth login
// itself is restricted to Firebase admin accounts, so a token represents an
// authenticated Wawasan administrator rather than an arbitrary API client.
export const MCP_SCOPE = 'wawasan';
export const MCP_ACCESS_TOKEN_TTL_SECONDS = 3600;
export const MCP_REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;
const OAUTH_TRANSACTION_TTL_MS = 10 * 60_000;
const OAUTH_CODE_TTL_MS = 5 * 60_000;

class McpSessionUnavailableError extends Error {}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

function normalizeIssuer(value: string): string {
  return value.replace(/\/$/, '');
}

/**
 * Hosts allowed to identify an MCP client with a Client ID Metadata Document.
 * Without this list anyone could publish metadata naming itself "Claude", send the
 * owner a real Wawasan sign-in link, and receive the admin's authorization code at
 * its own callback (audit H5). claude.ai hosts the metadata for Claude's apps and
 * Claude Code. MCP_TRUSTED_CLIENT_HOSTS (comma-separated host names) replaces the list.
 */
export const DEFAULT_TRUSTED_CLIENT_HOSTS = ['claude.ai', 'claude.com'] as const;
const HOST_NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

export function trustedClientHosts(env: Record<string, string | undefined> = process.env): string[] {
  const configured = (env.MCP_TRUSTED_CLIENT_HOSTS || '')
    .split(',')
    .map(host => host.trim().toLowerCase())
    .filter(host => HOST_NAME.test(host));
  return configured.length ? [...new Set(configured)] : [...DEFAULT_TRUSTED_CLIENT_HOSTS];
}

/** A metadata-document client_id must be a plain https URL on a trusted host. */
export function isTrustedClientMetadataUrl(clientId: string, env: Record<string, string | undefined> = process.env): boolean {
  try {
    const url = new URL(clientId);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    return trustedClientHosts(env).includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Clients this server may still serve: registered ones, and metadata documents on a trusted host. */
function isClientStillAllowed(clientId: unknown): boolean {
  if (typeof clientId !== 'string' || !clientId) return false;
  if (clientId.startsWith('https://')) return isTrustedClientMetadataUrl(clientId);
  return true;
}

function loopbackHost(url: URL): string | null {
  if (url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' ? host : null;
}

/** True when the requested callback is one the client registered. Loopback
 *  callbacks match on any port (RFC 8252 7.3): Claude Code registers
 *  http://localhost/callback and listens on a different port each session. */
export function redirectUriRegistered(registered: readonly string[], requested: string): boolean {
  if (registered.includes(requested)) return true;
  let want: URL;
  try { want = new URL(requested); } catch { return false; }
  const wantHost = loopbackHost(want);
  if (!wantHost) return false;
  return registered.some(uri => {
    try {
      const have = new URL(uri);
      return loopbackHost(have) === wantHost && have.pathname === want.pathname && have.search === want.search;
    } catch {
      return false;
    }
  });
}

function safeRedirectUri(value: string): boolean {
  try {
    const u = new URL(value);
    if (u.username || u.password) return false;
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:') {
      const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      // OAuth native/CLI clients may legitimately use loopback callbacks.
      return host === 'localhost' || host === '127.0.0.1' || host === '::1';
    }
    return false;
  } catch {
    return false;
  }
}

// The sign-in form POSTs to this server, which then 302-redirects to the MCP
// client's registered callback (e.g. https://claude.ai/...). Browsers enforce
// CSP form-action on that redirect, so the global `form-action 'self'` set by
// helmet silently blocks the callback and leaves the user on the form; a second
// submit then hits the already-consumed transaction ("Authorization session
// expired"). Allow only this transaction's validated redirect origin.
export function allowOAuthCallbackFormAction(res: Response, redirectUri: string): void {
  const current = res.getHeader('Content-Security-Policy');
  if (typeof current !== 'string' || !current.trim()) return;
  const origin = new URL(redirectUri).origin;
  const directives = current
    .split(';')
    .map(directive => directive.trim())
    .filter(directive => directive && !/^form-action(\s|$)/i.test(directive));
  directives.push(`form-action 'self' ${origin}`);
  res.setHeader('Content-Security-Policy', directives.join(';'));
}

function isAllowedScope(scope: string): boolean {
  const requested = scope.split(/\s+/).filter(Boolean);
  return requested.length > 0 && requested.every(value => value === MCP_SCOPE);
}

function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function getMcpIssuer(req: Request): string {
  const configured = process.env.MCP_OAUTH_ISSUER?.trim();
  if (configured) return normalizeIssuer(configured);

  const peer = req.socket.remoteAddress;
  const trustProxy = req.app.get('trust proxy fn') as (address: string, hop: number) => boolean;
  const forwardedHost = peer && trustProxy(peer, 0) ? req.get('x-forwarded-host') : undefined;
  const host = (forwardedHost || req.get('host') || '').split(',')[0].trim();
  if (!host) throw new Error('MCP OAuth issuer cannot be determined. Set MCP_OAUTH_ISSUER.');
  return normalizeIssuer(`${req.protocol}://${host}`);
}

export function protectedResourceMetadata(issuer: string) {
  const normalized = normalizeIssuer(issuer);
  return {
    resource: `${normalized}/mcp`,
    authorization_servers: [normalized],
    scopes_supported: [MCP_SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Wawasan MCP',
  };
}

export function authorizationServerMetadata(issuer: string) {
  const normalized = normalizeIssuer(issuer);
  return {
    issuer: normalized,
    authorization_endpoint: `${normalized}/oauth/authorize`,
    token_endpoint: `${normalized}/oauth/token`,
    revocation_endpoint: `${normalized}/oauth/revoke`,
    registration_endpoint: `${normalized}/oauth/register`,
    scopes_supported: [MCP_SCOPE],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    // Preferred by MCP 2026-07-28; DCR remains available as a compatibility fallback.
    client_id_metadata_document_supported: true,
  };
}

async function verifyAdminIdToken(idToken: string) {
  const decoded = await verifyFirebaseIdToken(idToken);
  if (!decoded) throw new Error('Invalid or revoked Firebase session.');
  if (isFirebaseAdminIdentity(decoded)) return decoded;
  throw new Error('This Firebase account is not authorized for Wawasan MCP.');
}

async function firebasePasswordLogin(email: string, password: string): Promise<string> {
  const apiKey = (process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();
  if (!apiKey) throw new Error('FIREBASE_API_KEY is not configured on the server.');

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );

  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof (body.error as Record<string, unknown> | undefined)?.message === 'string'
      ? String((body.error as Record<string, unknown>).message)
      : 'Firebase sign-in failed.');
  }

  const idToken = String(body.idToken || '');
  if (!idToken) throw new Error('Firebase sign-in did not return an ID token.');
  return idToken;
}

type ClientMetadata = {
  client_id: string;
  client_name?: string;
  redirect_uris: string[];
  grant_types?: string[];
  response_types?: string[];
  token_endpoint_auth_method?: string;
};

function parseClientMetadata(value: unknown): ClientMetadata {
  if (!value || typeof value !== 'object') throw new Error('Invalid OAuth client metadata.');
  const raw = value as Record<string, unknown>;
  if (typeof raw.client_id !== 'string' || !raw.client_id) throw new Error('OAuth client metadata is missing client_id.');
  if (!Array.isArray(raw.redirect_uris) || raw.redirect_uris.some(item => typeof item !== 'string')) {
    throw new Error('OAuth client metadata is missing redirect_uris.');
  }
  const redirectUris = raw.redirect_uris as string[];
  if (redirectUris.length === 0 || redirectUris.some(uri => !safeRedirectUri(uri))) {
    throw new Error('OAuth client metadata contains an invalid redirect URI.');
  }

  return {
    client_id: raw.client_id,
    client_name: typeof raw.client_name === 'string' ? raw.client_name.slice(0, 200) : undefined,
    redirect_uris: redirectUris,
    grant_types: Array.isArray(raw.grant_types) ? raw.grant_types.filter((x): x is string => typeof x === 'string') : undefined,
    response_types: Array.isArray(raw.response_types) ? raw.response_types.filter((x): x is string => typeof x === 'string') : undefined,
    token_endpoint_auth_method: typeof raw.token_endpoint_auth_method === 'string' ? raw.token_endpoint_auth_method : undefined,
  };
}

async function fetchClientMetadata(clientId: string): Promise<ClientMetadata> {
  const metadata = parseClientMetadata(await fetchPublicJson(clientId));
  if (metadata.client_id !== clientId) throw new Error('OAuth client metadata client_id does not match the requested client_id.');
  if (metadata.grant_types && !metadata.grant_types.includes('authorization_code')) throw new Error('OAuth client does not support authorization_code.');
  if (metadata.response_types && !metadata.response_types.includes('code')) throw new Error('OAuth client does not support response_type=code.');
  if (metadata.token_endpoint_auth_method && metadata.token_endpoint_auth_method !== 'none') throw new Error('OAuth client must use public-client token authentication.');
  return metadata;
}

function htmlEscape(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char);
}

function describeScope(scope: string): string {
  return scope === MCP_SCOPE
    ? 'read and manage access to your Wawasan data'
    : 'access to your Wawasan data';
}

export function createMcpOAuthHelpers(
  getFirebaseUser = (uid: string) => getAuth(getAdminApp()).getUser(uid),
) {
  const getDb = () => getFirestore();
  const now = () => Date.now();

  async function isActiveAdminSession(
    data: Record<string, unknown>,
    wasRevoked: (ref: FirebaseFirestore.DocumentReference) => Promise<boolean>,
  ): Promise<boolean> {
    const { uid, authTime } = data;
    if (typeof uid !== 'string' || !uid || typeof authTime !== 'number') return false;
    const sessionId = firebaseSessionRevocationId({ uid, auth_time: authTime });
    if (!sessionId) return false;
    const revocation = getDb().collection('admin_revocations').doc(sessionId);
    if (await wasRevoked(revocation)) return false;

    let user;
    try {
      user = await getFirebaseUser(uid);
    } catch (error) {
      if ((error as { code?: string })?.code === 'auth/user-not-found') return false;
      throw new McpSessionUnavailableError('Unable to verify admin session.');
    }
    if (!user || user.disabled || !isFirebaseAdminIdentity({
      admin: user.customClaims?.admin === true,
      email: user.email,
      email_verified: user.emailVerified,
    })) return false;

    const validAfter = user.tokensValidAfterTime ? Date.parse(user.tokensValidAfterTime) : 0;
    return Number.isFinite(validAfter) && authTime * 1000 >= validAfter;
  }

  async function resolveClient(clientId: string): Promise<ClientMetadata> {
    if (clientId.startsWith('https://')) {
      if (!isTrustedClientMetadataUrl(clientId)) {
        throw new Error('This MCP client is not allowed to connect to Wawasan.');
      }
      return fetchClientMetadata(clientId);
    }

    const snap = await getDb().collection('mcp_oauth_clients').doc(sha256(clientId)).get();
    if (!snap.exists) throw new Error('Unknown OAuth client.');
    const client = snap.data() as Record<string, unknown>;
    const redirectUris = Array.isArray(client.redirectUris)
      ? client.redirectUris.filter((value): value is string => typeof value === 'string')
      : [String(client.redirectUri || '')];
    return {
      client_id: clientId,
      client_name: typeof client.clientName === 'string' ? client.clientName : 'MCP client',
      redirect_uris: redirectUris,
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  async function validateClient(clientId: string, redirectUri: string): Promise<ClientMetadata> {
    if (!safeRedirectUri(redirectUri)) throw new Error('Invalid redirect_uri.');
    const metadata = await resolveClient(clientId);
    if (!redirectUriRegistered(metadata.redirect_uris, redirectUri)) throw new Error('redirect_uri is not registered for this client.');
    return metadata;
  }

  async function createAuthorizationTransaction(params: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    state?: string;
    scope?: string;
    resource?: string;
    issuer: string;
  }) {
    const scope = params.scope?.trim() || MCP_SCOPE;
    const expectedResource = `${normalizeIssuer(params.issuer)}/mcp`;
    if (!/^[A-Za-z0-9_-]{43}$/.test(params.codeChallenge)) throw new Error('A valid PKCE S256 code_challenge is required.');
    if (!isAllowedScope(scope)) throw new Error('Unsupported scope.');
    if (params.resource && normalizeIssuer(params.resource) !== expectedResource) throw new Error('Invalid resource.');
    const client = await validateClient(params.clientId, params.redirectUri);

    const id = randomToken();
    await getDb().collection('mcp_oauth_transactions').doc(sha256(id)).set({
      clientId: params.clientId,
      clientName: client.client_name || 'MCP client',
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      scope,
      state: params.state || '',
      resource: expectedResource,
      createdAt: new Date(),
      expiresAt: new Date(now() + OAUTH_TRANSACTION_TTL_MS),
    });
    return { id, clientId: params.clientId, clientName: client.client_name || 'MCP client', scope, redirectUri: params.redirectUri };
  }

  async function consumeAuthorizationTransaction(id: string) {
    if (!id || typeof id !== 'string' || id.length > 512) {
      throw new Error('Authorization session expired.');
    }
    const db = getDb();
    const ref = db.collection('mcp_oauth_transactions').doc(sha256(id));
    return db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error('Authorization session expired.');
      const data = snap.data()!;
      const expiresAt = data.expiresAt?.toMillis?.() ?? new Date(data.expiresAt).getTime();
      if (!Number.isFinite(expiresAt) || expiresAt <= now()) throw new Error('Authorization session expired.');
      tx.delete(ref);
      return {
        clientId: String(data.clientId),
        redirectUri: String(data.redirectUri),
        codeChallenge: String(data.codeChallenge),
        scope: String(data.scope || MCP_SCOPE),
        resource: String(data.resource),
        state: String(data.state || ''),
      };
    });
  }

  async function issueAuthorizationCode(
    data: { clientId: string; redirectUri: string; codeChallenge: string; scope: string; resource: string; state: string },
    email: string,
    uid: string,
    authTime: number,
  ) {
    if (!firebaseSessionRevocationId({ uid, auth_time: authTime })) throw new Error('Invalid admin session.');
    const db = getDb();
    const code = randomToken();
    await db.collection('mcp_oauth_codes').doc(sha256(code)).set({
      clientId: data.clientId, redirectUri: data.redirectUri, codeChallenge: data.codeChallenge,
      scope: data.scope || MCP_SCOPE, resource: data.resource, uid, email, authTime,
      createdAt: new Date(), expiresAt: new Date(now() + OAUTH_CODE_TTL_MS),
    });
    return { code, redirectUri: data.redirectUri, state: data.state };
  }

  async function completeAuthorization(id: string, email: string, uid: string, authTime: number) {
    if (!firebaseSessionRevocationId({ uid, auth_time: authTime })) throw new Error('Invalid admin session.');
    const db = getDb();
    const ref = db.collection('mcp_oauth_transactions').doc(sha256(id));
    const code = randomToken();
    return db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error('Authorization session expired.');
      const data = snap.data()!;
      const expiresAt = data.expiresAt?.toMillis?.() ?? new Date(data.expiresAt).getTime();
      if (!Number.isFinite(expiresAt) || expiresAt <= now()) throw new Error('Authorization session expired.');
      tx.delete(ref);
      tx.set(db.collection('mcp_oauth_codes').doc(sha256(code)), {
        clientId: data.clientId, redirectUri: data.redirectUri, codeChallenge: data.codeChallenge,
        scope: data.scope || MCP_SCOPE, resource: data.resource, uid, email, authTime,
        createdAt: new Date(), expiresAt: new Date(now() + OAUTH_CODE_TTL_MS),
      });
      return { code, redirectUri: String(data.redirectUri), state: String(data.state || '') };
    });
  }

  // These writes participate in consumption of the original code/refresh token.
  // A failed commit leaves the original usable and publishes no partial token pair.
  function issueTokens(tx: FirebaseFirestore.Transaction, data: Record<string, any>) {
    const db = getDb();
    const accessToken = randomToken(), refreshToken = randomToken();
    const base = { uid: data.uid, email: data.email, authTime: data.authTime, clientId: data.clientId,
      scope: data.scope || MCP_SCOPE, resource: data.resource, createdAt: new Date() };
    tx.set(db.collection('mcp_oauth_access_tokens').doc(sha256(accessToken)), {
      ...base, expiresAt: new Date(now() + MCP_ACCESS_TOKEN_TTL_SECONDS * 1000),
    });
    tx.set(db.collection('mcp_oauth_refresh_tokens').doc(sha256(refreshToken)), {
      ...base, expiresAt: new Date(now() + MCP_REFRESH_TOKEN_TTL_SECONDS * 1000),
    });
    return { access_token: accessToken, token_type: 'Bearer', expires_in: MCP_ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken, scope: base.scope };
  }

  async function exchangeCode(code: string, clientId: string, redirectUri: string, verifier: string, resource: string, issuer: string) {
    await validateClient(clientId, redirectUri);
    const expectedResource = `${normalizeIssuer(issuer)}/mcp`;
    if (normalizeIssuer(resource) !== expectedResource) throw new Error('Invalid resource.');
    const db = getDb();
    const ref = db.collection('mcp_oauth_codes').doc(sha256(code));
    return db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error('Invalid authorization code.');
      const data = snap.data()!;
      const expiresAt = data.expiresAt?.toMillis?.() ?? new Date(data.expiresAt).getTime();
      if (!Number.isFinite(expiresAt) || expiresAt <= now()) throw new Error('Authorization code expired.');
      if (data.clientId !== clientId || data.redirectUri !== redirectUri) throw new Error('OAuth client or redirect_uri mismatch.');
      const expected = createHash('sha256').update(verifier).digest('base64url');
      if (!constantTimeEqual(expected, data.codeChallenge)) throw new Error('PKCE verification failed.');
      if (data.resource !== expectedResource) throw new Error('Invalid resource.');
      if (!await isActiveAdminSession(data, async revocation => (await tx.get(revocation)).exists)) {
        throw new Error('Admin session is no longer authorized.');
      }
      tx.delete(ref);
      return issueTokens(tx, data);
    });
  }

  async function refresh(refreshToken: string, clientId: string, resource: string, issuer: string) {
    const expectedResource = `${normalizeIssuer(issuer)}/mcp`;
    if (normalizeIssuer(resource) !== expectedResource) throw new Error('Invalid resource.');
    const db = getDb();
    const ref = db.collection('mcp_oauth_refresh_tokens').doc(sha256(refreshToken));
    return db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error('Invalid refresh token.');
      const data = snap.data()!;
      const expiresAt = data.expiresAt?.toMillis?.() ?? new Date(data.expiresAt).getTime();
      if (!Number.isFinite(expiresAt) || expiresAt <= now() || data.clientId !== clientId || data.resource !== expectedResource ||
          !isClientStillAllowed(data.clientId)) {
        throw new Error('Invalid refresh token.');
      }
      if (!await isActiveAdminSession(data, async revocation => (await tx.get(revocation)).exists)) {
        throw new Error('Admin session is no longer authorized.');
      }
      tx.delete(ref);
      return issueTokens(tx, data);
    });
  }

  async function verifyAccessToken(token: string, issuer: string) {
    const snap = await getDb().collection('mcp_oauth_access_tokens').doc(sha256(token)).get();
    if (!snap.exists) return null;

    const data = snap.data() as Record<string, any>;
    const expiresAt = data.expiresAt?.toMillis?.() ?? new Date(data.expiresAt).getTime();
    const expectedResource = `${normalizeIssuer(issuer)}/mcp`;
    if (!Number.isFinite(expiresAt) || expiresAt < now()) return null;
    if (data.resource !== expectedResource) return null;
    if (!isAllowedScope(String(data.scope || ''))) return null;
    // Tokens issued to a metadata client before the trusted-host list stop working.
    if (!isClientStillAllowed(data.clientId)) return null;
    if (!await isActiveAdminSession(data, async revocation => (await revocation.get()).exists)) return null;
    return data;
  }

  async function revoke(token: string) {
    const db = getDb();
    const hash = sha256(token);
    await db.collection('mcp_oauth_access_tokens').doc(hash).delete().catch(() => undefined);
    await db.collection('mcp_oauth_refresh_tokens').doc(hash).delete().catch(() => undefined);
  }

  async function registerClient(body: unknown, issuer: string) {
    if (!body || typeof body !== 'object') throw new Error('Invalid client registration request.');
    const raw = body as Record<string, unknown>;
    const redirectUris = Array.isArray(raw.redirect_uris) ? raw.redirect_uris : [];
    if (redirectUris.length < 1 || redirectUris.length > 10 || redirectUris.some(uri => typeof uri !== 'string' || !safeRedirectUri(uri))) {
      throw new Error('Client registration requires one to ten valid HTTPS or loopback redirect URIs.');
    }

    const clientId = `wawasan-${randomToken()}`;
    await getDb().collection('mcp_oauth_clients').doc(sha256(clientId)).set({
      clientId,
      clientName: typeof raw.client_name === 'string' ? raw.client_name.slice(0, 200) : 'MCP client',
      redirectUri: redirectUris[0],
      redirectUris,
      issuer: normalizeIssuer(issuer),
      createdAt: new Date(),
    });

    return {
      client_id: clientId,
      client_name: typeof raw.client_name === 'string' ? raw.client_name : 'MCP client',
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      client_secret_expires_at: 0,
    };
  }

  return { createAuthorizationTransaction, consumeAuthorizationTransaction, issueAuthorizationCode, completeAuthorization, exchangeCode, refresh, verifyAccessToken, revoke, registerClient, firebasePasswordLogin, verifyAdminIdToken };
}

/** What the sign-in page may say about a failure: only messages this server wrote. */
export function signInFailureMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : '';
  if (message === 'Authorization session expired.') return message;
  return 'Sign-in failed. Check the email and password of an admin account.';
}

/** The host a client is identified by: its metadata URL's host, or "registered client". */
function describeClientSource(clientId: string): string {
  if (!clientId.startsWith('https://')) return 'a client registered on this server';
  try { return new URL(clientId).hostname; } catch { return 'unknown'; }
}

/** Where the authorization code goes after sign-in. The spec asks the consent
 *  screen to show it, because that is who receives access. */
function describeRedirect(redirectUri: string): { host: string; loopback: boolean } {
  const url = new URL(redirectUri);
  return { host: url.host, loopback: loopbackHost(url) !== null };
}

// The sign-in page's only script, served from this server so the strict
// production CSP (script-src 'self', no inline script) lets it run (audit L12).
export const AUTHORIZE_PAGE_SCRIPT =
  "document.querySelector('form').addEventListener('submit',function(e){var b=e.target.querySelector('button');" +
  "if(b.disabled){e.preventDefault();return;}b.disabled=true;b.textContent='Signing in\\u2026';});";

export function renderAuthorizePage(
  tx: { id: string; clientId?: string; clientName?: string; redirectUri: string },
  scope: string,
): string {
  const clientName = tx.clientName || 'MCP client';
  const redirect = describeRedirect(tx.redirectUri);
  const source = describeClientSource(tx.clientId || '');
  const loopbackWarning = redirect.loopback
    ? '<p class="warn">Access goes to a program running on this device. Continue only if you just started the connection from Claude Code or another tool you trust on this device.</p>'
    : '';
  return `<!doctype html>
<html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Wawasan MCP sign in</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:440px;margin:0 auto;padding:32px 20px;background:#f7f7f5;color:#1d1d1b}main{background:#fff;border:1px solid #ddd;border-radius:16px;padding:24px;box-shadow:0 8px 30px rgba(0,0,0,.06)}h1{font-size:22px;margin:0 0 8px}p{line-height:1.5;color:#555}dl{margin:12px 0;padding:12px;background:#f7f7f5;border-radius:10px;font-size:14px}dt{font-weight:600;color:#1d1d1b}dd{margin:0 0 8px;word-break:break-all}.warn{color:#8a4b00;background:#fff4e0;border-radius:10px;padding:10px}label{display:block;font-size:14px;font-weight:600;margin:14px 0 6px}input,button{width:100%;padding:12px;border-radius:10px;box-sizing:border-box;font:inherit}input{border:1px solid #bbb}button{margin-top:18px;border:0;background:#1d1d1b;color:#fff;font-weight:700;cursor:pointer}small{color:#777}</style></head>
<body><main><h1>Sign in to Wawasan</h1><p><strong>${htmlEscape(clientName)}</strong> is requesting ${htmlEscape(describeScope(scope))}.</p>
<dl><dt>Access will be sent to</dt><dd>${htmlEscape(redirect.host)}</dd><dt>Client identified by</dt><dd>${htmlEscape(source)}</dd></dl>
${loopbackWarning}<p>If you did not just add Wawasan as a connector yourself, close this page.</p>
<form method="post" action="/oauth/authorize/login"><input type="hidden" name="tx" value="${htmlEscape(tx.id)}"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required><button type="submit">Sign in and authorize</button></form>
<script src="/oauth/authorize.js" defer></script>
<p><small>Your password is sent over HTTPS to Firebase Authentication and is not stored by Wawasan.</small></p></main></body></html>`;
}

export function createMcpOAuthLoginLimiter() {
  return createDistributedRateLimiter({
    prefix: 'mcp_oauth_login',
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (_req, res) => {
      res.status(429).type('html').send(
        '<h2>Too many sign-in attempts</h2><p>Please wait before trying again.</p>',
      );
    },
  });
}

export function mountMcpOAuth(
  app: import('express').Express,
  helpers = createMcpOAuthHelpers(),
  loginLimiter = createMcpOAuthLoginLimiter(),
): void {

  const protectedResourceHandler = (req: Request, res: Response) => {
    try {
      res.json(protectedResourceMetadata(getMcpIssuer(req)));
    } catch (err) {
      res.status(400).json({ error: 'invalid_request', error_description: err instanceof Error ? err.message : 'Unable to determine OAuth issuer.' });
    }
  };
  app.get('/.well-known/oauth-protected-resource', protectedResourceHandler);
  app.get('/.well-known/oauth-protected-resource/mcp', protectedResourceHandler);

  app.get('/.well-known/oauth-authorization-server', (req, res) => {
    try {
      res.json(authorizationServerMetadata(getMcpIssuer(req)));
    } catch (err) {
      res.status(400).json({ error: 'invalid_request', error_description: err instanceof Error ? err.message : 'Unable to determine OAuth issuer.' });
    }
  });

  app.get('/oauth/authorize.js', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('application/javascript').send(AUTHORIZE_PAGE_SCRIPT);
  });

  app.get('/oauth/authorize', async (req, res) => {
    try {
      const issuer = getMcpIssuer(req);
      const clientId = String(req.query.client_id || '');
      const redirectUri = String(req.query.redirect_uri || '');
      const responseType = String(req.query.response_type || '');
      const codeChallenge = String(req.query.code_challenge || '');
      const method = String(req.query.code_challenge_method || '');
      const scope = String(req.query.scope || MCP_SCOPE);
      const state = String(req.query.state || '');
      const resource = String(req.query.resource || `${issuer}/mcp`);

      if (responseType !== 'code' || method !== 'S256') return res.status(400).send('OAuth requires response_type=code and PKCE S256.');

      const tx = await helpers.createAuthorizationTransaction({ clientId, redirectUri, codeChallenge, state, scope, resource, issuer });
      allowOAuthCallbackFormAction(res, tx.redirectUri);
      return res.type('html').send(renderAuthorizePage(tx, scope));
    } catch (err) {
      return res.status(400).send(htmlEscape(err instanceof Error ? err.message : 'OAuth authorization request failed.'));
    }
  });

  app.post('/oauth/authorize/login', loginLimiter, async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim();
      const password = String(req.body?.password || '');
      const tx = String(req.body?.tx || '');
      if (!email || !password || !tx || email.length > 254 || tx.length > 512) {
        return res.status(400).send('Missing login information.');
      }

      // Consume the single-use authorization transaction before verifying credentials
      // so failed or replayed submissions cannot reuse one transaction or probe Firebase.
      const consumedTx = await helpers.consumeAuthorizationTransaction(tx);
      const idToken = await helpers.firebasePasswordLogin(email, password);
      const decoded = await helpers.verifyAdminIdToken(idToken);
      if (typeof decoded.auth_time !== 'number') throw new Error('Invalid admin session.');
      const completed = await helpers.issueAuthorizationCode(consumedTx, decoded.email || email, decoded.uid, decoded.auth_time);
      const url = new URL(completed.redirectUri);
      url.searchParams.set('code', completed.code);
      if (completed.state) url.searchParams.set('state', completed.state);
      url.searchParams.set('iss', getMcpIssuer(req));
      return res.redirect(url.toString());
    } catch (err) {
      // Firebase's own codes (EMAIL_NOT_FOUND, INVALID_PASSWORD, ...) would tell a
      // stranger which emails have accounts and when a password is right (audit L13).
      const message = signInFailureMessage(err);
      return res.status(401).type('html').send(`<h2>Wawasan sign-in failed</h2><p>${htmlEscape(message)}</p><p>Return to your MCP client and start the connection again (each sign-in link can be used once and expires after 10 minutes).</p>`);
    }
  });

  app.post('/oauth/token', async (req, res) => {
    try {
      const issuer = getMcpIssuer(req);
      const grantType = String(req.body?.grant_type || '');
      const clientId = String(req.body?.client_id || '');
      const resource = String(req.body?.resource || '');
      if (!clientId) return res.status(400).json({ error: 'invalid_request', error_description: 'client_id is required.' });

      if (grantType === 'authorization_code') {
        const token = await helpers.exchangeCode(String(req.body?.code || ''), clientId, String(req.body?.redirect_uri || ''), String(req.body?.code_verifier || ''), resource, issuer);
        return res.json(token);
      }
      if (grantType === 'refresh_token') {
        const token = await helpers.refresh(String(req.body?.refresh_token || ''), clientId, resource, issuer);
        return res.json(token);
      }
      return res.status(400).json({ error: 'unsupported_grant_type' });
    } catch (err) {
      if (err instanceof McpSessionUnavailableError) {
        return res.status(503).json({ error: 'temporarily_unavailable', error_description: err.message });
      }
      return res.status(400).json({ error: 'invalid_grant', error_description: err instanceof Error ? err.message : 'Invalid OAuth request.' });
    }
  });

  // S-9 fix: require a static registration-access token so unauthenticated callers
  // cannot trigger unbounded Firestore writes.  Set MCP_REGISTRATION_TOKEN in the
  // environment; if it is absent the endpoint is disabled in production.
  app.post('/oauth/register', async (req, res) => {
    const envToken = process.env.MCP_REGISTRATION_TOKEN?.trim();
    if (!envToken) {
      if (process.env.NODE_ENV === 'production') {
        return res.status(503).json({ error: 'registration_not_supported', error_description: 'Dynamic client registration is not enabled on this server.' });
      }
      // Non-production: allow without a token (dev convenience), but log a warning.
      console.warn('[MCP /oauth/register] MCP_REGISTRATION_TOKEN is not set — endpoint is open (non-prod only).');
    } else {
      const authHeader = req.headers.authorization || '';
      const supplied = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const envBuf = Buffer.from(envToken);
      const suppliedBuf = Buffer.from(supplied);
      const valid = envBuf.length === suppliedBuf.length && timingSafeEqual(envBuf, suppliedBuf);
      if (!valid) {
        return res.status(401).json({ error: 'unauthorized_client', error_description: 'Valid registration access token required.' });
      }
    }

    try {
      const registration = await helpers.registerClient(req.body, getMcpIssuer(req));
      return res.status(201).json(registration);
    } catch (err) {
      return res.status(400).json({ error: 'invalid_client_metadata', error_description: err instanceof Error ? err.message : 'Invalid client registration request.' });
    }
  });

  app.post('/oauth/revoke', async (req, res) => {
    await helpers.revoke(String(req.body?.token || ''));
    return res.status(200).end();
  });
}

export async function mcpBearerAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = (req.header('authorization') || '').trim();
  let supplied = '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    supplied = authHeader.slice(7).trim();
  }
  let issuer: string;
  try {
    issuer = getMcpIssuer(req);
  } catch (err) {
    res.status(400).json({ error: 'invalid_request', error_description: err instanceof Error ? err.message : 'Unable to determine OAuth issuer.' });
    return;
  }
  const metadataUrl = `${issuer}/.well-known/oauth-protected-resource/mcp`;

  if (!supplied) {
    res.setHeader('WWW-Authenticate', `Bearer realm="Wawasan MCP", resource_metadata="${metadataUrl}", scope="${MCP_SCOPE}"`);
    res.status(401).json({ error: 'invalid_token', error_description: 'Bearer token required.' });
    return;
  }

  let data;
  try {
    data = await createMcpOAuthHelpers().verifyAccessToken(supplied, issuer);
  } catch {
    res.status(503).json({ error: 'temporarily_unavailable', error_description: 'Unable to verify admin session.' });
    return;
  }
  if (!data) {
    res.setHeader('WWW-Authenticate', `Bearer realm="Wawasan MCP", resource_metadata="${metadataUrl}", scope="${MCP_SCOPE}", error="invalid_token"`);
    res.status(401).json({ error: 'invalid_token', error_description: 'The access token is invalid or expired.' });
    return;
  }

  const expiresAt = data.expiresAt?.toMillis?.() ?? new Date(data.expiresAt).getTime();
  (req as any).mcpUser = data;
  (req as any).auth = {
    token: supplied,
    clientId: String(data.clientId || ''),
    scopes: String(data.scope || '').split(/\s+/).filter(Boolean),
    expiresAt: Math.floor(expiresAt / 1000),
  };
  next();
}

