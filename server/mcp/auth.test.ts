import express from 'express';
import helmet from 'helmet';
import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMcpOAuthHelpers,
  createMcpOAuthLoginLimiter,
  mountMcpOAuth,
} from './auth.js';
import { getFirestore } from '../firebaseAdmin.js';

describe('MCP OAuth login rate limiting & transaction single-use security', () => {
  const originalEnv = { ...process.env };
  let server: Server | undefined;

  afterEach(async () => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    if (server) {
      const closing = server;
      server = undefined;
      await new Promise<void>((resolve) => closing.close(() => resolve()));
    }
  });

  async function startOAuthServer(overrides: {
    firebasePasswordLogin?: ReturnType<typeof vi.fn>;
    verifyAdminIdToken?: ReturnType<typeof vi.fn>;
    prefix?: string;
    withHelmet?: boolean;
  } = {}) {
    process.env.MCP_OAUTH_ISSUER = 'https://wawasan.example';
    process.env.ADMIN_EMAILS = 'admin@wawasan.test';
    const helpers = createMcpOAuthHelpers();
    const firebasePasswordLogin =
      overrides.firebasePasswordLogin ??
      vi.fn().mockRejectedValue(new Error('INVALID_LOGIN_CREDENTIALS'));
    const verifyAdminIdToken =
      overrides.verifyAdminIdToken ??
      vi.fn().mockResolvedValue({
        uid: 'admin_uid_1',
        email: 'admin@wawasan.test',
        email_verified: true,
        auth_time: Math.floor(Date.now() / 1000),
      });

    const patchedHelpers = {
      ...helpers,
      firebasePasswordLogin: firebasePasswordLogin as typeof helpers.firebasePasswordLogin,
      verifyAdminIdToken: verifyAdminIdToken as typeof helpers.verifyAdminIdToken,
    };

    const limiter = createMcpOAuthLoginLimiter();
    // Isolate rate-limit counter namespace per test server.
    const app = express();
    app.set('trust proxy', 1);
    if (overrides.withHelmet) app.use(helmet());
    app.use(express.urlencoded({ extended: false }));
    mountMcpOAuth(app, patchedHelpers, limiter);

    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server!.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Missing server address');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const verifier = 'a'.repeat(43);
    const client = await patchedHelpers.registerClient(
      { redirect_uris: ['https://example.org/callback'] },
      'https://wawasan.example',
    );

    // PKCE S256 code_challenge (RFC 7636) — not a password hash.
    const codeChallenge = createHash('sha256').update(verifier).digest('base64url');
    const newTransaction = async () =>
      patchedHelpers.createAuthorizationTransaction({
        clientId: client.client_id,
        redirectUri: 'https://example.org/callback',
        codeChallenge,
        issuer: 'https://wawasan.example',
      });

    return {
      baseUrl,
      client,
      codeChallenge,
      helpers: patchedHelpers,
      firebasePasswordLogin,
      verifyAdminIdToken,
      newTransaction,
    };
  }

  it('rejects invalid or unknown transaction tokens before calling Firebase password login', async () => {
    const { baseUrl, firebasePasswordLogin } = await startOAuthServer();
    const res = await fetch(`${baseUrl}/oauth/authorize/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Forwarded-For': '198.51.100.10',
      },
      body: new URLSearchParams({
        email: 'admin@wawasan.test',
        password: 'wrong-password',
        tx: 'nonexistent-transaction-token',
      }),
    });

    expect(res.status).toBe(401);
    expect(firebasePasswordLogin).not.toHaveBeenCalled();
  });

  it('consumes an OAuth transaction on first failed attempt so it cannot be replayed', async () => {
    const { baseUrl, firebasePasswordLogin, newTransaction } = await startOAuthServer();
    const tx = await newTransaction();

    const first = await fetch(`${baseUrl}/oauth/authorize/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Forwarded-For': '198.51.100.11',
      },
      body: new URLSearchParams({
        email: 'admin@wawasan.test',
        password: 'wrong-password',
        tx: tx.id,
      }),
    });
    expect(first.status).toBe(401);
    expect(firebasePasswordLogin).toHaveBeenCalledTimes(1);

    const replay = await fetch(`${baseUrl}/oauth/authorize/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Forwarded-For': '198.51.100.12',
      },
      body: new URLSearchParams({
        email: 'admin@wawasan.test',
        password: 'wrong-password',
        tx: tx.id,
      }),
    });
    expect(replay.status).toBe(401);
    expect(await replay.text()).toContain('expired');
    expect(firebasePasswordLogin).toHaveBeenCalledTimes(1);
  });

  it('enforces distributed per-IP rate limiting on failed /oauth/authorize/login attempts', async () => {
    const { baseUrl, firebasePasswordLogin, newTransaction } = await startOAuthServer();
    await getFirestore().collection('rate_limits').where('prefix', '==', 'mcp_oauth_login').get()
      .then(async (snap) => Promise.all(snap.docs.map((d) => d.ref.delete())));

    const attackerIp = '198.51.100.77';
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const tx = await newTransaction();
      const res = await fetch(`${baseUrl}/oauth/authorize/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-Forwarded-For': attackerIp,
        },
        body: new URLSearchParams({
          email: 'admin@wawasan.test',
          password: 'wrong-password',
          tx: tx.id,
        }),
      });
      expect(res.status).toBe(401);
    }

    const callsBeforeLimit = firebasePasswordLogin.mock.calls.length;
    const txBlocked = await newTransaction();
    const blocked = await fetch(`${baseUrl}/oauth/authorize/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Forwarded-For': attackerIp,
      },
      body: new URLSearchParams({
        email: 'admin@wawasan.test',
        password: 'wrong-password',
        tx: txBlocked.id,
      }),
    });
    expect(blocked.status).toBe(429);
    expect(firebasePasswordLogin).toHaveBeenCalledTimes(callsBeforeLimit);

    // Separate client IP is unaffected
    const otherTx = await newTransaction();
    const otherIpRes = await fetch(`${baseUrl}/oauth/authorize/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Forwarded-For': '198.51.100.88',
      },
      body: new URLSearchParams({
        email: 'admin@wawasan.test',
        password: 'wrong-password',
        tx: otherTx.id,
      }),
    });
    expect(otherIpRes.status).toBe(401);
  });

  it('revokes MCP access when an account with stale admin:true claim is removed from ADMIN_EMAILS', async () => {
    process.env.ADMIN_EMAILS = 'admin@wawasan.test';
    const authTime = Math.floor(Date.now() / 1000);
    const getFirebaseUser = vi.fn().mockResolvedValue({
      uid: 'u_stale',
      email: 'admin@wawasan.test',
      emailVerified: true,
      customClaims: { admin: true },
    });
    const helpers = createMcpOAuthHelpers(getFirebaseUser);
    const issuer = 'https://wawasan.example';
    const redirect = 'https://example.org/callback';
    const verifier = 'b'.repeat(43);
    const client = await helpers.registerClient({ redirect_uris: [redirect] }, issuer);
    const tx = await helpers.createAuthorizationTransaction({
      clientId: client.client_id,
      redirectUri: redirect,
      codeChallenge: createHash('sha256').update(verifier).digest('base64url'),
      issuer,
    });
    const auth = await helpers.completeAuthorization(tx.id, 'admin@wawasan.test', 'u_stale', authTime);
    const token = await helpers.exchangeCode(auth.code, client.client_id, redirect, verifier, `${issuer}/mcp`, issuer);

    expect(await helpers.verifyAccessToken(token.access_token, issuer)).toMatchObject({ uid: 'u_stale' });

    // Remove admin@wawasan.test from ADMIN_EMAILS even though customClaims.admin is still true
    process.env.ADMIN_EMAILS = 'other-owner@wawasan.test';
    await expect(helpers.verifyAccessToken(token.access_token, issuer)).resolves.toBeNull();
    await expect(
      helpers.refresh(token.refresh_token, client.client_id, `${issuer}/mcp`, issuer),
    ).rejects.toThrow('no longer authorized');
  });
  it('lets the sign-in form redirect to the registered OAuth callback despite helmet form-action', async () => {
    // Regression: helmet's default `form-action 'self'` made browsers block the
    // post-login 302 to the MCP client callback, so a second submit failed with
    // "Authorization session expired".
    const { baseUrl, client, codeChallenge } = await startOAuthServer({ withHelmet: true });
    const query = new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: 'https://example.org/callback',
      response_type: 'code',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state: 'abc',
    });
    const res = await fetch(`${baseUrl}/oauth/authorize?${query}`);
    expect(res.status).toBe(200);
    const csp = res.headers.get('content-security-policy') || '';
    const formActions = csp.split(';').filter(d => d.trim().startsWith('form-action'));
    expect(formActions).toEqual(["form-action 'self' https://example.org"]);
    // Other helmet directives stay intact.
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src-attr 'none'");
  });
});
