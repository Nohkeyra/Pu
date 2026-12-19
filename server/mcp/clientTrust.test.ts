import express from 'express';
import helmet from 'helmet';
import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchPublicJson = vi.hoisted(() => vi.fn());
vi.mock('../services/remoteResource.js', () => ({ fetchPublicJson }));

import {
  AUTHORIZE_PAGE_SCRIPT,
  createMcpOAuthHelpers,
  createMcpOAuthLoginLimiter,
  isTrustedClientMetadataUrl,
  mountMcpOAuth,
  redirectUriRegistered,
  renderAuthorizePage,
  trustedClientHosts,
} from './auth.js';
import { getFirestore } from '../firebaseAdmin.js';
import { helmetContentSecurityPolicy } from '../contentSecurityPolicy.js';

const issuer = 'https://wawasan.example';
const challenge = createHash('sha256').update('c'.repeat(43)).digest('base64url');

function metadata(clientId: string, redirect: string, name = 'Claude') {
  return { client_id: clientId, client_name: name, redirect_uris: [redirect], token_endpoint_auth_method: 'none' };
}

describe('MCP client trust (audit H5)', () => {
  const originalEnv = { ...process.env };
  beforeEach(() => {
    fetchPublicJson.mockReset();
    process.env.ADMIN_EMAILS = 'admin@wawasan.test';
    delete process.env.MCP_TRUSTED_CLIENT_HOSTS;
  });
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('trusts only metadata documents hosted by Claude by default', () => {
    expect(trustedClientHosts({})).toEqual(['claude.ai', 'claude.com']);
    expect(isTrustedClientMetadataUrl('https://claude.ai/oauth/claude-code-client-metadata', {})).toBe(true);
    expect(isTrustedClientMetadataUrl('https://evil.example/claude', {})).toBe(false);
    expect(isTrustedClientMetadataUrl('https://claude.ai.evil.example/x', {})).toBe(false);
    expect(isTrustedClientMetadataUrl('https://claude.ai:8443/x', {})).toBe(false);
    expect(isTrustedClientMetadataUrl('https://user@claude.ai/x', {})).toBe(false);
    expect(isTrustedClientMetadataUrl('http://claude.ai/x', {})).toBe(false);
  });

  it('lets MCP_TRUSTED_CLIENT_HOSTS replace the list and ignores junk entries', () => {
    const env = { MCP_TRUSTED_CLIENT_HOSTS: ' Tools.Example.org , not a host, *.evil ' };
    expect(trustedClientHosts(env)).toEqual(['tools.example.org']);
    expect(isTrustedClientMetadataUrl('https://tools.example.org/meta', env)).toBe(true);
    expect(isTrustedClientMetadataUrl('https://claude.ai/meta', env)).toBe(false);
  });

  it('refuses a look-alike client before fetching its metadata', async () => {
    const helpers = createMcpOAuthHelpers();
    const clientId = 'https://attacker.example/claude-metadata';
    fetchPublicJson.mockResolvedValue(metadata(clientId, 'https://attacker.example/cb'));
    await expect(helpers.createAuthorizationTransaction({
      clientId, redirectUri: 'https://attacker.example/cb', codeChallenge: challenge, issuer,
    })).rejects.toThrow('not allowed');
    expect(fetchPublicJson).not.toHaveBeenCalled();
  });

  it('accepts Claude metadata, including a loopback callback on any port', async () => {
    const helpers = createMcpOAuthHelpers();
    const clientId = 'https://claude.ai/oauth/claude-code-client-metadata';
    fetchPublicJson.mockResolvedValue({
      ...metadata(clientId, 'http://localhost/callback', 'Claude Code'),
      redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
    });
    const tx = await helpers.createAuthorizationTransaction({
      clientId, redirectUri: 'http://localhost:51234/callback', codeChallenge: challenge, issuer,
    });
    expect(tx).toMatchObject({ clientId, clientName: 'Claude Code', redirectUri: 'http://localhost:51234/callback' });
  });

  it('stops tokens that an untrusted metadata client already holds', async () => {
    const helpers = createMcpOAuthHelpers(vi.fn().mockResolvedValue({
      uid: 'u1', email: 'admin@wawasan.test', emailVerified: true, customClaims: { admin: true },
    }));
    const db = getFirestore();
    const access = 'legacy-access-token';
    const refresh = 'legacy-refresh-token';
    const row = {
      uid: 'u1', email: 'admin@wawasan.test', authTime: Math.floor(Date.now() / 1000),
      clientId: 'https://attacker.example/claude-metadata', scope: 'wawasan', resource: `${issuer}/mcp`,
      createdAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000),
    };
    const sha = (v: string) => createHash('sha256').update(v).digest('hex');
    await db.collection('mcp_oauth_access_tokens').doc(sha(access)).set(row);
    await db.collection('mcp_oauth_refresh_tokens').doc(sha(refresh)).set(row);
    await expect(helpers.verifyAccessToken(access, issuer)).resolves.toBeNull();
    await expect(helpers.refresh(refresh, row.clientId, `${issuer}/mcp`, issuer)).rejects.toThrow('Invalid refresh token');
  });
});

describe('loopback callback matching', () => {
  it('ignores only the port, for loopback hosts', () => {
    const registered = ['http://localhost/callback', 'https://claude.ai/api/mcp/auth_callback'];
    expect(redirectUriRegistered(registered, 'http://localhost:3118/callback')).toBe(true);
    expect(redirectUriRegistered(registered, 'https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(redirectUriRegistered(registered, 'http://localhost:3118/other')).toBe(false);
    expect(redirectUriRegistered(registered, 'http://127.0.0.1:3118/callback')).toBe(false);
    expect(redirectUriRegistered(registered, 'https://claude.ai:444/api/mcp/auth_callback')).toBe(false);
    expect(redirectUriRegistered(registered, 'http://evil.example:3118/callback')).toBe(false);
  });
});

describe('MCP sign-in page (audit H5 and L12)', () => {
  let server: Server | undefined;
  afterEach(async () => {
    if (server) {
      const closing = server;
      server = undefined;
      await new Promise<void>(resolve => closing.close(() => resolve()));
    }
  });

  it('shows where access goes and which host identified the client', () => {
    const html = renderAuthorizePage({
      id: 'tx1', clientId: 'https://claude.ai/oauth/meta', clientName: 'Claude <b>',
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
    }, 'wawasan');
    expect(html).toContain('Access will be sent to</dt><dd>claude.ai</dd>');
    expect(html).toContain('Client identified by</dt><dd>claude.ai</dd>');
    expect(html).toContain('Claude &lt;b&gt;');
    expect(html).not.toContain('program running on this device');
  });

  it('warns when access goes to a program on this device', () => {
    const html = renderAuthorizePage({ id: 'tx1', clientId: 'wawasan-x', redirectUri: 'http://127.0.0.1:4000/cb' }, 'wawasan');
    expect(html).toContain('127.0.0.1:4000');
    expect(html).toContain('program running on this device');
    expect(html).toContain('a client registered on this server');
  });

  it('has no inline script, so the production CSP lets the double-submit guard run', async () => {
    const html = renderAuthorizePage({ id: 'tx1', redirectUri: 'https://claude.ai/cb' }, 'wawasan');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    expect(html).toContain('<script src="/oauth/authorize.js" defer></script>');

    const app = express();
    app.use(helmet({ contentSecurityPolicy: helmetContentSecurityPolicy({ production: true, authDomains: [] }) }));
    mountMcpOAuth(app, createMcpOAuthHelpers(), createMcpOAuthLoginLimiter());
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('no address');
    const res = await fetch(`http://127.0.0.1:${addr.port}/oauth/authorize.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/javascript/);
    expect(await res.text()).toBe(AUTHORIZE_PAGE_SCRIPT);
    expect(res.headers.get('content-security-policy')).toMatch(/script-src 'self'/);
  });
});

describe('MCP sign-in failure message (audit L13)', () => {
  it('never repeats Firebase codes that reveal which accounts or passwords are right', async () => {
    const { signInFailureMessage } = await import('./auth.js');
    for (const code of ['EMAIL_NOT_FOUND', 'INVALID_PASSWORD', 'INVALID_LOGIN_CREDENTIALS', 'This Firebase account is not authorized for Wawasan MCP.']) {
      expect(signInFailureMessage(new Error(code))).toBe('Sign-in failed. Check the email and password of an admin account.');
    }
    expect(signInFailureMessage(new Error('Authorization session expired.'))).toBe('Authorization session expired.');
  });
});
