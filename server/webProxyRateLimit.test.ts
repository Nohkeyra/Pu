import express from 'express';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { markTrustedWebProxy, rateLimitKeyGenerator, WEB_PROXY_SECRET_HEADER } from './distributedRateLimit';
import { accountOrIpRateLimitKey } from './accountRateLimitKey';
import { signAdminJwt } from './adminAuth';

const SECRET = 'a'.repeat(64);
let server: Server | undefined;

async function probe(headers: Record<string, string>, trustProxy: number | false = 1) {
  const app = express();
  app.set('trust proxy', trustProxy);
  app.use(markTrustedWebProxy);
  app.get('/probe', async (req, res) => {
    res.json({
      key: rateLimitKeyGenerator(req),
      accountKey: await accountOrIpRateLimitKey(req),
      secretHeaderLeft: req.headers[WEB_PROXY_SECRET_HEADER] !== undefined,
    });
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server!.once('listening', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Missing server address');
  const response = await fetch(`http://127.0.0.1:${addr.port}/probe`, { headers });
  return response.json() as Promise<{ key: string; accountKey: string; secretHeaderLeft: boolean }>;
}

describe('web proxy rate-limit keys', () => {
  afterEach(async () => {
    vi.unstubAllEnvs();
    if (server) {
      const closing = server;
      server = undefined;
      await new Promise<void>(resolve => closing.close(() => resolve()));
    }
  });

  const viaProxy = { 'X-Forwarded-For': '198.51.100.7, 203.0.113.99' };

  it('uses the visitor address only when the shared secret matches', async () => {
    vi.stubEnv('WEB_PROXY_SECRET', SECRET);
    const trusted = await probe({ ...viaProxy, [WEB_PROXY_SECRET_HEADER]: SECRET });
    expect(trusted.key).toBe('198.51.100.7');
    expect(trusted.secretHeaderLeft).toBe(false);
  });

  it('keeps the proxy address when the secret is wrong or missing', async () => {
    vi.stubEnv('WEB_PROXY_SECRET', SECRET);
    const wrong = await probe({ ...viaProxy, [WEB_PROXY_SECRET_HEADER]: 'b'.repeat(64) });
    expect(wrong.key).toBe('203.0.113.99');
    expect(wrong.secretHeaderLeft).toBe(false);
    await new Promise<void>(resolve => server!.close(() => resolve()));
    server = undefined;
    expect((await probe(viaProxy)).key).toBe('203.0.113.99');
  });

  it('trusts nothing extra when WEB_PROXY_SECRET is unset or too short', async () => {
    vi.stubEnv('WEB_PROXY_SECRET', '');
    expect((await probe({ ...viaProxy, [WEB_PROXY_SECRET_HEADER]: '$WEB_PROXY_SECRET' })).key).toBe('203.0.113.99');
    await new Promise<void>(resolve => server!.close(() => resolve()));
    server = undefined;
    vi.stubEnv('WEB_PROXY_SECRET', 'short');
    expect((await probe({ ...viaProxy, [WEB_PROXY_SECRET_HEADER]: 'short' })).key).toBe('203.0.113.99');
  });

  it('ignores the secret on a listener that trusts no proxy', async () => {
    vi.stubEnv('WEB_PROXY_SECRET', SECRET);
    expect((await probe({ ...viaProxy, [WEB_PROXY_SECRET_HEADER]: SECRET }, false)).key).toBe('127.0.0.1');
  });

  it('gives a signed-in admin their own bucket and falls back to the address otherwise', async () => {
    const token = signAdminJwt({ uid: 'admin-uid', admin: true, role: 'admin' });
    expect((await probe({ ...viaProxy, Authorization: `Bearer ${token}` })).accountKey).toBe('account:admin-uid');
    await new Promise<void>(resolve => server!.close(() => resolve()));
    server = undefined;
    expect((await probe({ ...viaProxy, Authorization: 'Bearer not-a-token' })).accountKey).toBe('203.0.113.99');
  });
});
