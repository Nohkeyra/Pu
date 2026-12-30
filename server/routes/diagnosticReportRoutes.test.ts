import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';

const session = vi.hoisted(() => ({ identity: null as null | { uid: string; admin?: boolean } }));
vi.mock('../firebaseAdmin.js', async (original) => ({
  ...(await original<typeof import('../firebaseAdmin.js')>()),
  verifyFirebaseIdToken: async () => session.identity,
  isFirebaseAdminIdentity: (identity: { admin?: boolean }) => Boolean(identity.admin),
}));

import diagnosticRoutes from './diagnosticRoutes.js';
import { signAdminJwt } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import { mountBodyParsers } from '../bodyParsers.js';
import { deleteCustomerData } from '../services/accountDeletion.js';
import { alertNewFailure, checkOwnPush, parseDiagnosticReport, summariseReports } from '../services/diagnosticReports.js';

let server: Server;
let url: string;
let adminToken: string;
const env = { ...process.env };

const report = (reportId: string, extra: Record<string, unknown> = {}) => ({
  reportId,
  app: 'pu',
  version: '1.3.526',
  platform: 'android',
  model: 'Google Pixel 7',
  os: 'Android 16',
  takenAt: '2026-12-30T10:00:00.000Z',
  checks: [{ id: 'network', status: 'pass', error: '' }, { id: 'backend', status: 'fail', error: 'HTTP 503' }],
  ...extra,
});
const send = (body: unknown) => fetch(`${url}/diagnostics/reports`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-token' },
  body: JSON.stringify(body),
});
const list = async () => (await fetch(`${url}/diagnostics/reports`, { headers: { Authorization: `Bearer ${adminToken}` } })).json();

beforeAll(async () => {
  process.env.ADMIN_JWT_SECRET = 'diagnostic-report-test-secret';
  process.env.ADMIN_EMAILS = 'admin@wawasan.test';
  adminToken = signAdminJwt({ uid: 'report_admin', admin: true });
  const app = express();
  mountBodyParsers(app);
  app.use('/api', diagnosticRoutes);
  await new Promise<void>(resolve => { server = app.listen(0, () => resolve()); });
  const address = server.address();
  url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/api`;
});
afterAll(async () => {
  process.env = { ...env };
  await new Promise<void>(resolve => server.close(() => resolve()));
});
beforeEach(async () => {
  session.identity = null;
  const db = getFirestore();
  for (const name of ['diagnostic_reports', 'rate_limits']) {
    for (const doc of (await db.collection(name).get()).docs) await doc.ref.delete();
  }
});

describe('sending a self-test report', () => {
  it('is closed to anyone who is not signed in', async () => {
    expect((await send(report('report-000000000001'))).status).toBe(401);
    expect((await fetch(`${url}/diagnostics/self`)).status).toBe(401);
  });

  it('keeps one copy however often the same report is sent', async () => {
    session.identity = { uid: 'customer_a' };
    const first = await send(report('report-000000000002'));
    const again = await send(report('report-000000000002'));
    expect([first.status, again.status]).toEqual([201, 200]);
    expect((await again.json()).duplicate).toBe(true);
    expect((await list()).reports).toHaveLength(1);
  });

  it('refuses what is not a report and stores only the known fields', async () => {
    session.identity = { uid: 'customer_b' };
    expect((await send({ hello: 'world' })).status).toBe(400);
    expect((await send(report('report-000000000003', { checks: [{ id: 'orders', status: 'pass' }] }))).status).toBe(400);
    const ok = await send(report('report-000000000004', {
      token: 'secret', email: 'a@b.com', location: { lat: 1 },
      checks: [{ id: 'session', status: 'fail', error: 'ali@example.com 0123456789 Bearer abc.def', stack: 'private' }],
    }));
    expect(ok.status).toBe(201);
    const [stored] = (await getFirestore().collection('diagnostic_reports').get()).docs.map(doc => doc.data());
    expect(Object.keys(stored).sort()).toEqual(['app', 'checks', 'model', 'os', 'platform', 'receivedAt', 'reportId', 'role', 'takenAt', 'uid', 'version']);
    expect(Object.keys(stored.checks[0]).sort()).toEqual(['error', 'id', 'status']);
    expect(stored.checks[0].error).not.toMatch(/ali@|0123456789|abc\.def/);
  });

  it('limits how many one account may send', async () => {
    session.identity = { uid: 'customer_c' };
    const statuses: number[] = [];
    for (let i = 0; i < 14; i++) statuses.push((await send(report(`report-limit-0000000${i + 10}`))).status);
    expect(statuses.filter(status => status === 201)).toHaveLength(12);
    expect(statuses.slice(-2)).toEqual([429, 429]);
  });
});

describe('reading reports', () => {
  it('is for the admin only', async () => {
    expect((await fetch(`${url}/diagnostics/reports`)).status).toBe(401);
    session.identity = { uid: 'customer_d' };
    expect((await fetch(`${url}/diagnostics/reports`, { headers: { Authorization: 'Bearer user-token' } })).status).toBe(401);
  });

  it('shows the newest first, without the account id, with what keeps failing', async () => {
    session.identity = { uid: 'customer_e' };
    await send(report('report-000000000005'));
    await new Promise(resolve => setTimeout(resolve, 5));
    await send(report('report-000000000006', { app: 'pakhub', version: '1.36.303' }));
    const data = await list();
    expect(data.reports.map((item: { app: string }) => item.app)).toEqual(['pakhub', 'pu']);
    expect(JSON.stringify(data)).not.toContain('customer_e');
    expect(data.summary).toMatchObject({ total: 2, withFailures: 2, failures: [{ id: 'backend', count: 2 }], errors: [{ id: 'backend', error: 'HTTP 503', count: 2 }] });
    expect(data.summary.versions).toHaveLength(2);
  });

  it('removes a person\'s reports when their account is deleted', async () => {
    session.identity = { uid: 'customer_gone' };
    await send(report('report-000000000007'));
    await deleteCustomerData('customer_gone', async () => {});
    expect((await list()).reports).toHaveLength(0);
  });
});

describe('telling the admin', () => {
  it('only for a failure, and not more than once an hour', async () => {
    process.env.OPERATIONS_OWNER_UID = 'owner-uid';
    const messages = vi.fn(async () => true);
    const bad = parseDiagnosticReport(report('report-000000000008'))!;
    const good = parseDiagnosticReport(report('report-000000000009', { checks: [{ id: 'network', status: 'pass' }] }))!;
    await getFirestore().collection('meta').doc('diagnostic_alert').delete();
    expect(await alertNewFailure(good, 10_000_000, messages)).toBe(false);
    expect(await alertNewFailure(bad, 10_000_000, messages)).toBe(true);
    expect(await alertNewFailure(bad, 10_000_000 + 60_000, messages)).toBe(false);
    expect(await alertNewFailure(bad, 10_000_000 + 3_600_000, messages)).toBe(true);
    // A person without internet is not the admin's to fix; the report is still stored.
    const offline = parseDiagnosticReport(report('report-000000000010', { checks: [{ id: 'network', status: 'fail' }, { id: 'backend', status: 'fail' }] }))!;
    expect(await alertNewFailure(offline, 20_000_000, messages)).toBe(false);
    expect(messages).toHaveBeenCalledTimes(2);
    delete process.env.OPERATIONS_OWNER_UID;
  });

  it('checks a phone address with a dry run and names a dead one', async () => {
    expect(await checkOwnPush(undefined)).toBe('none');
    expect(await checkOwnPush('token', async () => 'ok')).toBe('ok');
    expect(await checkOwnPush('token', async () => { throw Object.assign(new Error(), { code: 'messaging/registration-token-not-registered' }); })).toBe('invalid');
    expect(await checkOwnPush('token', async () => { throw new Error('down'); })).toBe('unavailable');
    const own = createHash('sha256').update('token').digest('hex');
    expect(await checkOwnPush('token', async () => 'ok', own)).toBe('ok');
    expect(await checkOwnPush('token', async () => 'ok', 'a'.repeat(64))).toBe('other');
    expect(summariseReports([])).toMatchObject({ total: 0, failures: [] });
  });
});
