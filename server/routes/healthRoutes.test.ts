import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';
import diagnosticRoutes from './diagnosticRoutes.js';
import { signAdminJwt } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import { queueTrouble, runHealthCheck, sampleInvoicePdf, type HealthResult } from '../services/healthChecks.js';
import { watchHealth } from '../services/healthWatch.js';
import { listClientErrors, resetClientErrorBudget, scrubErrorText } from '../services/clientErrors.js';

describe('System health', () => {
  let server: Server;
  let baseUrl = '';
  let token = '';
  const originalEnv = { ...process.env };
  const auth = () => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

  beforeEach(async () => {
    process.env = { ...originalEnv, ADMIN_JWT_SECRET: 'health-test-secret', ADMIN_EMAILS: 'admin@wawasan.test', SMTP_USER: '', SMTP_PASS: '' };
    token = signAdminJwt({ uid: 'health_admin', admin: true });
    resetClientErrorBudget();
    const app = express();
    app.use(express.json());
    app.use('/api', diagnosticRoutes);
    server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  it('answers one named pass or fail for each check, for the admin only', async () => {
    expect((await fetch(`${baseUrl}/api/diagnostics/health`)).status).toBe(401);
    const res = await fetch(`${baseUrl}/api/diagnostics/health`, { headers: auth() });
    expect(res.status).toBe(200);
    const { checks } = await res.json() as { checks: HealthResult[] };
    expect(checks.map(check => check.id)).toEqual(['database', 'email', 'calendar', 'notifications', 'alerts', 'pdf', 'menu', 'queues', 'errors']);
    for (const check of checks) {
      expect(check.name.bm).toBeTruthy();
      expect(Boolean(check.help)).toBe(!check.ok);
    }
    expect(checks.find(check => check.id === 'email')?.ok).toBe(false);
  });

  it('draws the real invoice from a made-up order', async () => {
    expect((await sampleInvoicePdf()).subarray(0, 5).toString()).toBe('%PDF-');
    expect((await runHealthCheck('pdf')).ok).toBe(true);
  });

  it('counts a job that nobody moves, and forgets a failure older than a week', async () => {
    const db = getFirestore();
    const now = Date.now();
    const before = await queueTrouble(now);
    const stuck = db.collection('booking_outbox').doc('health-stuck');
    const old = db.collection('booking_outbox').doc('health-old');
    await stuck.set({ status: 'pending', createdAt: new Date(now - 3_600_000).toISOString() });
    await old.set({ status: 'failed', createdAt: new Date(now - 30 * 86_400_000).toISOString() });
    expect(await queueTrouble(now)).toEqual({ failed: before.failed, stuck: before.stuck + 1 });
    await stuck.delete();
    await old.delete();
  });

  it('keeps one line per kind of app error and strips what names a person', async () => {
    expect(scrubErrorText('mail a.b@example.com call 012-345 6789 at https://x.test/p?token=abc', 300))
      .toBe('mail *** call *** at https://x.test/p');
    const report = { app: 'pakhub', version: '1.0.0', device: 'Pixel 7', screen: 'Calendar', message: 'Boom for a@b.co', stack: 'at x' };
    const post = () => fetch(`${baseUrl}/api/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report) });
    expect((await post()).status).toBe(202);
    expect((await post()).status).toBe(202);
    const mine = (await listClientErrors()).filter(item => item.screen === 'Calendar');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ count: 2, message: 'Boom for ***' });
    expect((await runHealthCheck('errors')).ok).toBe(false);
    const listed = await fetch(`${baseUrl}/api/diagnostics/client-errors`, { headers: auth() });
    expect((await listed.json()).errors.length).toBeGreaterThan(0);
    expect((await fetch(`${baseUrl}/api/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"app":"other"}' })).status).toBe(400);
  });

  it('tells a new fault once, after a second look', async () => {
    await getFirestore().collection('meta').doc('health_watch').delete();
    const broken: HealthResult = { id: 'email', ok: false, name: { en: 'Email', bm: 'E-mel' }, help: { en: 'x', bm: 'x' } };
    const run = vi.fn(async () => [broken]);
    const again = vi.fn(async () => broken);
    const alert = vi.fn(async () => true);
    const wait = async () => {};
    expect(await watchHealth(run, again, alert, wait)).toEqual(['email']);
    expect(await watchHealth(run, again, alert, wait)).toEqual(['email']);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(again).toHaveBeenCalledTimes(1);
    // Cleared, then back: that is a new fault.
    expect(await watchHealth(async () => [], again, alert, wait)).toEqual([]);
    await watchHealth(run, again, alert, wait);
    expect(alert).toHaveBeenCalledTimes(2);
  });

  it('keeps silent when the second look passes', async () => {
    await getFirestore().collection('meta').doc('health_watch').delete();
    const alert = vi.fn(async () => true);
    const broken: HealthResult = { id: 'menu', ok: false, name: { en: 'Menu', bm: 'Menu' }, help: { en: 'x', bm: 'x' } };
    await watchHealth(async () => [broken], async () => ({ ...broken, ok: true }), alert, async () => {});
    expect(alert).not.toHaveBeenCalled();
  });

  it('sends the test email only to the signed-in admin, and says when email is not set up', async () => {
    const res = await fetch(`${baseUrl}/api/diagnostics/email`, { method: 'POST', headers: auth(), body: JSON.stringify({ testEmail: 'customer@example.com' }) });
    expect(res.status).toBe(503);
  });
});
