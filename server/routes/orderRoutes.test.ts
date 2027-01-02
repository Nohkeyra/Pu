import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';
import orderRoutes, { deriveEventDate, validateAdminOrderUpdate } from './orderRoutes.js';
import { signAdminJwt } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import { firestoreQuota } from '../services/firestoreQuota';
import { publicCalendar } from '../services/publicCalendar';
import * as firebaseAdminModule from '../firebaseAdmin.js';
import * as emailServiceModule from '../emailService.js';
import * as serverPdfModule from '../services/serverPdfService.js';
import { getEarliestBookingSlot, ADVANCE_BOOKING_HOURS } from '../../src/lib/dateUtils.js';

// The server requires one idempotency key per order (audit L6).
let orderKeySeq = 0;
const withKey = <T extends object>(body: T): T & { idempotencyKey: string } => ({ idempotencyKey: `test-order-${++orderKeySeq}-${Date.now()}`, ...body });

describe('Order Routes Role Boundaries, Pricing Invariants & Data Protection', () => {
  it('normalizes the same supported dates as the order validator', () => {
    expect(deriveEventDate({ eventDate: '25/12/2026' })).toBe('2026-12-25');
    expect(deriveEventDate({ eventDate: '31/01/2027' })).toBe('2027-01-31');
    expect(deriveEventDate({ eventDate: '2026-02-31' })).toBeNull();
    expect(deriveEventDate({ eventDate: '2026-12-25' })).toBe('2026-12-25');
  });

  let app: express.Express;
  let server: Server;
  let baseUrl: string;
  let adminToken: string;

  const originalEnv = { ...process.env };

  beforeEach(async () => {
    publicCalendar.invalidate();
    firestoreQuota.reset();
    process.env = { ...originalEnv };
    process.env.ADMIN_JWT_SECRET = 'test-orders-jwt-secret';
    process.env.ADMIN_EMAILS = 'admin@wawasan.test';

    adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });

    // Authenticated and email-verified customer is the default for valid create tests.
    vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
      uid: 'actual_user', email: 'customer@example.com', email_verified: true, admin: false,
    });

    app = express();
    app.use(express.json());
    app.use('/api', orderRoutes);

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    firestoreQuota.reset();
    vi.useRealTimers();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('preserves the explicit delivery/pickup mode on customer submissions', async () => {
    // These fixtures book 2026-12-15; pin the clock so they never expire into past bookings.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T09:00:00+08:00'));
    for (const delivery of ['delivery', 'pickup']) {
      const response = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer verified_customer' },
        body: JSON.stringify(withKey({ name: 'Audit Customer', contact: '0100000000', email: 'audit@example.invalid',
          eventDate: '2026-12-15', time: '08:30', quantity: 10, meals: ['breakfast'], delivery })),
      });
      expect(response.status).toBe(200);
      const { id } = await response.json();
      expect((await getFirestore().collection('orders').doc(id).get()).data()?.delivery).toBe(delivery);
    }
  });

  it('records the verified sign-in email beside the typed one, and fills a blank one (audit M12)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T09:00:00+08:00'));
    const submit = (email: string) => fetch(`${baseUrl}/api/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer verified_customer' },
      body: JSON.stringify(withKey({ name: 'Audit Customer', contact: '0100000000', email,
        eventDate: '2026-12-15', time: '08:30', quantity: 10, meals: ['breakfast'] })),
    });
    const typed = await submit('  finance@company.example ');
    expect(typed.status).toBe(200);
    const typedOrder = (await getFirestore().collection('orders').doc((await typed.json()).id).get()).data();
    expect(typedOrder?.email).toBe('finance@company.example');
    expect(typedOrder?.accountEmail).toBe('customer@example.com');

    const blank = await submit('');
    expect(blank.status).toBe(200);
    const blankOrder = (await getFirestore().collection('orders').doc((await blank.json()).id).get()).data();
    expect(blankOrder?.email).toBe('customer@example.com');
  });

  it('stores the selected Malaysian event time and corporate details, ignoring a conflicting client timestamp', async () => {
    // These fixtures book 2026-12-15; pin the clock so they never expire into past bookings.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T09:00:00+08:00'));
    const response = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer verified_customer' },
      body: JSON.stringify(withKey({ name: 'Audit Customer', email: 'audit@example.invalid',
        eventDate: '2026-12-15', time: '08:30', dateTime: '2026-12-15T08:30:00Z', quantity: 10,
        meals: ['breakfast'], department: 'Unit Audit', initials: 'AU',
        location: 'Menara PjH, Presint 2', locationDetails: '  Blok C,\nAras 5, Bilik Cempaka  ' })),
    });
    expect(response.status).toBe(200);
    const { id } = await response.json();
    const saved = (await getFirestore().collection('orders').doc(id).get()).data();
    expect(new Date(saved?.dateTime).toISOString()).toBe('2026-12-15T00:30:00.000Z');
    expect(saved?.department).toBe('Unit Audit');
    expect(saved?.initials).toBe('AU');
    // Rider-only details are normalised and stored beside, not inside, the address.
    expect(saved?.locationDetails).toBe('Blok C, Aras 5, Bilik Cempaka');
    expect(saved?.location).toBe('Menara PjH, Presint 2');
  });

  it('stores a per-meal invoice menu from dish categories for multi-meal orders only', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T09:00:00+08:00'));
    const submit = (meals: string[]) => fetch(`${baseUrl}/api/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer verified_customer' },
      body: JSON.stringify(withKey({ name: 'Audit Customer', contact: '0100000000', email: 'audit@example.invalid',
        eventDate: '2026-12-15', time: '08:30', quantity: 30, meals, lang: 'bm',
        dishes: [
          { nameBm: 'Nasi Lemak', nameEn: 'Coconut Rice', category: 'breakfast' },
          { nameBm: 'Ayam Masak Merah', category: 'lunch' },
          { nameBm: 'Teh Tarik', category: 'drinks' },
        ],
        customMenu: 'Kurang pedas',
        // A client-supplied per-meal text is never trusted.
        menuByMeal: { lunch: 'INJECTED' } })),
    });
    const read = async (response: Response) => {
      expect(response.status).toBe(200);
      const { id } = await response.json();
      return (await getFirestore().collection('orders').doc(id).get()).data();
    };
    const multi = await read(await submit(['breakfast', 'lunch']));
    expect(multi?.menuByMeal).toEqual({
      breakfast: 'Nasi Lemak | Minuman: Teh Tarik | Menu Lain: Kurang pedas',
      lunch: 'Ayam Masak Merah',
    });
    const single = await read(await submit(['lunch']));
    expect(single?.menuByMeal).toBeUndefined();
  });

  it('names the pieces per person of a dish counted by the piece, refuses an impossible number, and still takes older apps', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T09:00:00+08:00'));
    const submit = (pcs: Record<string, unknown>) => fetch(`${baseUrl}/api/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer verified_customer' },
      body: JSON.stringify(withKey({ name: 'Audit Customer', contact: '0100000000', email: 'audit@example.invalid',
        eventDate: '2026-12-15', time: '08:30', quantity: 30, meals: ['breakfast', 'lunch'], lang: 'bm',
        dishes: [{ nameBm: 'Kuih Muih Campur', category: 'breakfast', ...pcs }, { nameBm: 'Nasi Campur', category: 'lunch' }] })),
    });
    const read = async (response: Response) => {
      expect(response.status).toBe(200);
      return (await getFirestore().collection('orders').doc((await response.json()).id).get()).data();
    };
    const four = await read(await submit({ pcsPerPax: 4 }));
    expect(four?.dishes).toEqual(['Kuih Muih Campur (4 pcs per pax)', 'Nasi Campur']);
    expect(four?.menuByMeal).toEqual({ breakfast: 'Kuih Muih Campur (4 pcs per pax)', lunch: 'Nasi Campur' });
    expect((await read(await submit({})))?.dishes).toEqual(['Kuih Muih Campur', 'Nasi Campur']);
    for (const pcsPerPax of [0, 11, 2.5, '4', null]) expect((await submit({ pcsPerPax })).status).toBe(400);
  });

  it('stores pax per meal with quantity as the largest, and applies booking rules to the largest', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T09:00:00+08:00'));
    const submit = (extra: Record<string, unknown>) => fetch(`${baseUrl}/api/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer verified_customer' },
      body: JSON.stringify(withKey({ name: 'Audit Customer', contact: '0100000000', email: 'audit@example.invalid',
        eventDate: '2026-12-15', time: '08:30', meals: ['breakfast', 'lunch', 'hi_tea'], lang: 'en', ...extra })),
    });
    const ok = await submit({ quantity: 10, paxByMeal: { breakfast: 5, lunch: 10, hi_tea: 8 } });
    expect(ok.status).toBe(200);
    const saved = (await getFirestore().collection('orders').doc((await ok.json()).id).get()).data();
    expect(saved?.quantity).toBe(10);
    expect(saved?.paxByMeal).toEqual({ breakfast: 5, lunch: 10, hi_tea: 8 });
    // quantity must be the largest meal pax, and every meal needs a whole number.
    expect((await submit({ quantity: 8, paxByMeal: { breakfast: 5, lunch: 10, hi_tea: 8 } })).status).toBe(400);
    expect((await submit({ quantity: 10, paxByMeal: { breakfast: 5, lunch: 10 } })).status).toBe(400);
    expect((await submit({ quantity: 10, paxByMeal: { breakfast: 5, lunch: 10, hi_tea: 2.5 } })).status).toBe(400);
    // Buffet minimum (20) counts the largest meal, not the sum of all meals.
    const buffet = { preparationType: 'buffet' };
    expect((await submit({ ...buffet, quantity: 18, paxByMeal: { breakfast: 9, lunch: 18, hi_tea: 9 } })).status).toBe(400);
    expect((await submit({ ...buffet, quantity: 20, paxByMeal: { breakfast: 5, lunch: 20, hi_tea: 8 } })).status).toBe(200);
  });

  it('rejects invalid event times before persisting an order', async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer verified_customer' },
      body: JSON.stringify(withKey({ name: 'Audit Customer', email: 'audit@example.invalid',
        eventDate: '2026-12-15', time: '25:99', quantity: 10, meals: ['breakfast'] })),
    });
    expect(response.status).toBe(400);
  });

  describe('Admin update field constraints', () => {
    it('returns a bounded generic error when database initialization fails', async () => {
      const originalGetFirestore = firebaseAdminModule.getFirestore;
      let calls = 0;
      vi.spyOn(firebaseAdminModule, 'getFirestore').mockImplementation(() => {
        calls += 1;
        // First call is the fail-closed revocation check in verifyAdminToken; second call is inside the route handler.
        if (calls === 1) return originalGetFirestore();
        throw new Error('private database configuration');
      });
      const response = await fetch(`${baseUrl}/api/admin/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'fetch' }), signal: AbortSignal.timeout(2000),
      });
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Internal server error' });
    });

    it('rejects mutations to server-owned order identity and deletion flags', () => {
      expect(validateAdminOrderUpdate({ userId: 'different-user' })).toContain('Unsupported');
      expect(validateAdminOrderUpdate({ deletedByAdmin: false })).toContain('Unsupported');
      expect(validateAdminOrderUpdate({ createdAt: '2020-01-01' })).toContain('Unsupported');
      expect(validateAdminOrderUpdate({ 'prices.lunch': 0 })).toContain('Unsupported');
    });

    it('takes a rejection reason only as a known code on a rejection', () => {
      expect(validateAdminOrderUpdate({ status: 'rejected', rejectionReasonCode: 'full' })).toBeNull();
      expect(validateAdminOrderUpdate({ status: 'rejected', rejectionReasonCode: 'free text' })).toContain('rejection reason');
      expect(validateAdminOrderUpdate({ status: 'approved', rejectionReasonCode: 'full' })).toContain('rejection reason');
      expect(validateAdminOrderUpdate({ rejectionReasonCode: 'full' })).toContain('rejection reason');
    });

    it('accepts existing admin billing payloads, rejects nonfinite prices and totals', () => {
      expect(validateAdminOrderUpdate({
        status: 'billed', prices: { lunch: 14.5 }, totalAmount: 145,
        approvedAt: new Date().toISOString(),
      })).toBeNull();
      // Invoice numbers are server-managed: a client-supplied one is never accepted.
      expect(validateAdminOrderUpdate({
        status: 'billed', prices: { lunch: 14.5 }, totalAmount: 145, invoiceNo: 'RW 2026-00001',
      })).toContain('Unsupported');
      expect(validateAdminOrderUpdate({ prices: { lunch: Infinity } })).toBeTruthy();
      expect(validateAdminOrderUpdate({ totalAmount: NaN })).toBeTruthy();
    });

    it('rejects protected-field writes at the HTTP boundary', async () => {
      const res = await fetch(`${baseUrl}/api/admin/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'update', orderId: 'any', data: { userId: 'attacker' } }),
      });
      expect(res.status).toBe(400);
    });

    it('rejects transitioning to billed without positive unit prices and totalAmount', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('unpriced_bill_test').set({
        status: 'approved',
        quantity: 20,
        meals: ['lunch'],
        prices: {},
        totalAmount: 0,
      });

      const patchRes = await fetch(`${baseUrl}/api/admin/orders/unpriced_bill_test/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'billed' }),
      });
      expect(patchRes.status).toBe(400);

      const postZeroRes = await fetch(`${baseUrl}/api/admin/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          action: 'update',
          orderId: 'unpriced_bill_test',
          data: { status: 'billed', prices: { lunch: 0 }, totalAmount: 0 },
        }),
      });
      expect(postZeroRes.status).toBe(400);

      expect((await db.collection('orders').doc('unpriced_bill_test').get()).data()?.status).toBe('approved');
    });

    it('rejects a mismatched or incomplete explicit bill even for a legacy order without charge fields', async () => {
      const ref = getFirestore().collection('orders').doc('legacy_billing_total_test');
      await ref.set({ status: 'approved', quantity: 20, meals: ['breakfast', 'lunch'], prices: {}, totalAmount: 0 });
      for (const data of [
        { status: 'billed', prices: { lunch: 15 }, totalAmount: 300 },
        { status: 'billed', prices: { breakfast: 5, lunch: 15 }, totalAmount: 399 },
        { status: 'billed', prices: { breakfast: 5, lunch: 15, extra: 1 }, totalAmount: 420 },
      ]) {
        const res = await fetch(baseUrl + '/api/admin/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ action: 'update', orderId: ref.id, data }),
        });
        expect(res.status).toBe(400);
        expect((await ref.get()).data()?.status).toBe('approved');
      }
    });

    it('blocks standalone price/total edits and replacement of an existing invoice number', async () => {
      const ref = getFirestore().collection('orders').doc('immutable_billing_test');
      await ref.set({ status: 'approved', quantity: 20, meals: ['lunch'], prices: { lunch: 15 }, totalAmount: 300, invoiceNo: 'RW ORIGINAL' });
      for (const data of [
        { prices: { lunch: 1 } },
        { totalAmount: 1 },
        { status: 'billed', totalAmount: 1 },
        { status: 'billed', prices: { lunch: 15 }, totalAmount: 300, invoiceNo: 'RW REPLACED' },
      ]) {
        const res = await fetch(baseUrl + '/api/admin/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ action: 'update', orderId: ref.id, data }),
        });
        expect(res.status).toBe(400);
        expect((await ref.get()).data()).toMatchObject({ status: 'approved', totalAmount: 300, invoiceNo: 'RW ORIGINAL' });
      }
    });

    it('allows PATCH /status to billed when positive pricing already exists on the order', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('priced_bill_test').set({
        status: 'approved',
        quantity: 20,
        meals: ['lunch'],
        prices: { lunch: 15 },
        totalAmount: 300,
      });

      const patchRes = await fetch(`${baseUrl}/api/admin/orders/priced_bill_test/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'billed' }),
      });
      expect(patchRes.status).toBe(200);
      expect((await db.collection('orders').doc('priced_bill_test').get()).data()?.status).toBe('billed');
    });
  });

  describe('Client / Guest Price & Total Manipulation Immunity', () => {
    it('rejects missing status in admin status updates instead of writing undefined', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('status_missing_test').set({ status: 'pending' });
      const res = await fetch(`${baseUrl}/api/admin/orders/status_missing_test/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(400);
      const doc = await db.collection('orders').doc('status_missing_test').get();
      expect(doc.data()?.status).toBe('pending');
    });

    it('serializes competing admin status updates using a Firestore transaction', async () => {
      const orderId = `admin_race_${Date.now()}`;
      const db = getFirestore();
      await db.collection('orders').doc(orderId).set({
        status: 'pending',
        invoiceNo: 'RW 0001',
        eventDate: '2027-11-20',
      });

      // Both actions are permitted from pending, but neither terminal status
      // may transition to the other. A stale get() -> update() race would
      // incorrectly allow both writes.
      const headers = {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      };
      const [patchResult, postResult] = await Promise.all([
        fetch(`${baseUrl}/api/admin/orders/${orderId}/status`, {
          method: 'PATCH', headers, body: JSON.stringify({ status: 'cancelled' }),
        }),
        fetch(`${baseUrl}/api/admin/orders`, {
          method: 'POST', headers,
          body: JSON.stringify({ action: 'update', orderId, data: { status: 'rejected' } }),
        }),
      ]);

      expect([patchResult.status, postResult.status].sort()).toEqual([200, 400]);
      const saved = await db.collection('orders').doc(orderId).get();
      expect(['cancelled', 'rejected']).toContain(saved.data()?.status);
    });

    it('rejects non-object admin order updates with 400', async () => {
      const res = await fetch(`${baseUrl}/api/admin/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'update', orderId: 'test_id', data: null }),
      });
      expect(res.status).toBe(400);
    });

    const orderPayload = {
      name: 'Customer', contact: '+60123456789', email: 'customer@example.com',
      eventDate: '2027-11-19', time: '12:00', quantity: 10, meals: ['lunch'],
    };
    it('takes the finance email from the accepted profile only, never from the request', async () => {
      const send = async (extra: Record<string, unknown>) => {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-verified' },
          body: JSON.stringify({ ...orderPayload, idempotencyKey: `finance_${Date.now()}_${Math.random().toString(36).slice(2)}`, ...extra }),
        });
        const body = await res.json();
        expect(res.status).toBe(200);
        const saved = (await getFirestore().collection('orders').doc(body.id).get()).data()!;
        return { uid: String(saved.userId), financeEmail: saved.financeEmail };
      };
      const { uid, financeEmail } = await send({ to: 'Agensi Ujian', financeEmail: 'orang-lain@agensi.example' });
      expect(financeEmail).toBeUndefined();
      const email = 'kewangan@agensi.example';
      await getFirestore().collection('users').doc(uid).set({
        to: 'Agensi Ujian', financeEmail: email, financeEmailApproval: { email, company: 'Agensi Ujian', status: 'accepted', requestedAtMs: 1 },
      }, { merge: true });
      expect((await send({ to: 'AGENSI ujian' })).financeEmail).toBe(email);
      expect((await send({ to: 'Agensi Lain' })).financeEmail).toBeUndefined();
    });

    it('creates only one order when the same request arrives concurrently', async () => {
      const key = `concurrent_${Date.now()}`;
      const reservations = getFirestore().collection('invoice_numbers');
      const before = (await reservations.get()).size;
      const requests = Array.from({ length: 4 }, () => fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-verified' },
        body: JSON.stringify({ ...orderPayload, idempotencyKey: key }),
      }));
      const responses = await Promise.all(requests);
      expect(responses.every(response => response.status === 200)).toBe(true);
      const bodies = await Promise.all(responses.map(response => response.json()));
      expect(new Set(bodies.map(body => body.id)).size).toBe(1);
      expect(bodies.filter(body => body.duplicate === false)).toHaveLength(1);
      expect(new Set(bodies.map(body => body.invoiceNo)).size).toBe(1);
      expect((await reservations.get()).size - before).toBe(1);
    });

    it('replays a committed order after its booking deadline, but rejects a new late order', async () => {
      const key = 'expired_deadline_replay_' + Date.now();
      const originalId = key + '_order';
      const db = getFirestore();
      await db.collection('orders').doc(originalId).set({ userId: 'actual_user', invoiceNo: 'QT ORIGINAL', companyCode: '0001' });
      await db.collection('idempotency_keys').doc(key).set({ orderId: originalId, invoiceNo: 'QT ORIGINAL', prices: {}, totalAmount: 0 });
      const payload = { ...orderPayload, eventDate: '2020-01-02', time: '08:00', idempotencyKey: key };
      const submit = (body: Record<string, unknown>) => fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-verified' },
        body: JSON.stringify(withKey(body)),
      });
      const before = (await db.collection('orders').get()).size;
      const replay = await submit(payload);
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ id: originalId, invoiceNo: 'QT ORIGINAL', companyCode: '0001', duplicate: true });
      expect((await submit({ ...payload, idempotencyKey: key + '_new' })).status).toBe(400);
      expect((await submit({ ...orderPayload, idempotencyKey: 'bad/key' })).status).toBe(400);
      // A submit without a key could make a duplicate order and use up a QT number (audit L6).
      const unkeyed = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-verified' },
        body: JSON.stringify(orderPayload),
      });
      expect(unkeyed.status).toBe(400);
      expect((await unkeyed.json()).error).toMatch(/idempotency key is required/);
      expect((await submit({ ...orderPayload, meals: ['lunch', 'lunch'] })).status).toBe(400);
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'other_customer', email_verified: true });
      expect((await submit(payload)).status).toBe(409);
      expect((await db.collection('orders').get()).size).toBe(before);
    });

    it('rejects guest orders with or without a claimed user', async () => {
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(withKey(orderPayload)),
      });
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe('SIGN_IN_REQUIRED');
    });

    it('rejects unverified email accounts even with a valid Firebase session', async () => {
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'actual_user', email_verified: false });
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer signed-in' },
        body: JSON.stringify(withKey(orderPayload)),
      });
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe('EMAIL_VERIFICATION_REQUIRED');
    });

    it('requires a verified order-owner session for preliminary invoice delivery', async () => {
      const res = await fetch(`${baseUrl}/api/orders/order_123/send-preliminary-invoice`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'customer@example.com' }),
      });
      expect(res.status).toBe(401);
    });

    it('rejects verified accounts that do not own the requested invoice', async () => {
      await getFirestore().collection('orders').doc('not_my_invoice').set({
        userId: 'someone_else', email: 'customer@example.com', status: 'pending',
      });
      const res = await fetch(`${baseUrl}/api/orders/not_my_invoice/send-preliminary-invoice`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-verified' },
        body: JSON.stringify({ email: 'customer@example.com' }),
      });
      expect(res.status).toBe(403);
    });

    it('sends the automatic quotation only to the signed-in account email, not the typed one', async () => {
      process.env.SMTP_USER = 'smtp-user';
      process.env.SMTP_PASS = 'smtp-pass';
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'owner_1', email: 'Me@Example.com', email_verified: true });
      const sendMail = vi.fn().mockResolvedValue({});
      vi.spyOn(emailServiceModule, 'createBrevoTransporter').mockReturnValue({ sendMail } as any);
      vi.spyOn(serverPdfModule, 'generateServerInvoicePdf').mockResolvedValue(Buffer.from('pdf'));
      await getFirestore().collection('orders').doc('typed_email_order').set({
        userId: 'owner_1', email: 'someone-else@victim.test', status: 'pending', invoiceNo: 'QT-1',
      });
      const res = await fetch(`${baseUrl}/api/orders/typed_email_order/send-preliminary-invoice`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer signed-in' },
        body: JSON.stringify({ email: 'someone-else@victim.test' }),
      });
      expect(res.status).toBe(200);
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(sendMail.mock.calls[0][0].to).toBe('me@example.com');
      expect(await res.json()).toMatchObject({ sentTo: 'me@example.com' });
    });

    it('sends no quotation when the session has no email', async () => {
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'owner_1', email_verified: true });
      await getFirestore().collection('orders').doc('no_account_email').set({
        userId: 'owner_1', email: 'someone-else@victim.test', status: 'pending',
      });
      const res = await fetch(`${baseUrl}/api/orders/no_account_email/send-preliminary-invoice`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer signed-in' },
        body: JSON.stringify({ email: 'someone-else@victim.test' }),
      });
      expect(res.status).toBe(409);
    });

    it('rejects a claimed user without an authenticated session', async () => {
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(withKey({ ...orderPayload, userId: 'victim' })),
      });
      expect(res.status).toBe(401);
    });

    it('rejects an owner different from the verified user', async () => {
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'actual_user', email_verified: true });
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test' },
        body: JSON.stringify(withKey({ ...orderPayload, userId: 'victim' })),
      });
      expect(res.status).toBe(403);
    });

    it('stores the verified UID as the owner', async () => {
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'actual_user', email_verified: true });
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test' },
        body: JSON.stringify(withKey({ ...orderPayload, userId: 'actual_user' })),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      const doc = await getFirestore().collection('orders').doc(json.id).get();
      expect(doc.data()?.userId).toBe('actual_user');
    });
    it('forces prices to {} and totalAmount to 0 on public order submission', async () => {
      const db = getFirestore();

      const maliciousPayload = {
        name: 'Attacker Client',
        contact: '+60123456789',
        email: 'attacker@example.com',
        eventDate: '2027-11-19',
        time: '12:00',
        quantity: 100,
        meals: ['lunch'],
        // Attempt to self-assign a custom low price and pre-billed status
        prices: { lunch: 1.0 },
        totalAmount: 1.0,
        status: 'billed',
        invoiceNo: 'RW 99999-HACK',
        // Vegetables are part of the food list now; a separate list is not stored.
        veggies: [{ id: 'x', nameBm: 'Sayur', price: 0.01, extra: 'junk' }],
      };

      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-verified' },
        body: JSON.stringify(withKey(maliciousPayload)),
      });

      expect(res.status).toBe(200);
      const json = await res.json();

      // Response must show zero total and empty prices
      expect(json.totalAmount).toBe(0);
      expect(json.prices).toEqual({});

      // Firestore document must reflect forced pending status, zero totalAmount, and empty prices
      const orderRef = db.collection('orders').doc(json.id);
      const docSnap = await orderRef.get();
      const stored = docSnap.data();

      expect(stored?.status).toBe('pending');
      expect(stored?.totalAmount).toBe(0);
      expect(stored?.prices).toEqual({});
      expect(stored?.invoiceNo).not.toBe('RW 99999-HACK');
      expect(stored).not.toHaveProperty('veggies');
    });

    it('rejects unauthenticated attempts to modify order status via admin endpoint', async () => {
      const res = await fetch(`${baseUrl}/api/admin/orders/ord_123/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'approved' }),
      });
      expect(res.status).toBe(401);
    });

    it('rejects customer ID token attempting to access admin order management', async () => {
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'customer_uid_1',
        email: 'customer@example.com',
        admin: false,
      });

      const res = await fetch(`${baseUrl}/api/admin/orders`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer customer_id_token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'fetch' }),
      });
      expect(res.status).toBe(401);
    });

    it('allows valid administrator to access admin order management with 200', async () => {
      const res = await fetch(`${baseUrl}/api/admin/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'fetch' }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
    });
  });

  describe('Customer Order Deletion Policy & IDOR Protection', () => {
    it('prevents customer from deleting an unbilled order', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('pending_order_del').set({
        userId: 'client_owner_1',
        status: 'pending',
        name: 'Client Owner',
        email: 'client@example.com',
      });

      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('client_owner_1');

      const res = await fetch(`${baseUrl}/api/orders/delete`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer valid_client_token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ orderId: 'pending_order_del' }),
      });

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toMatch(/once its invoice is paid/i);
    });

    it('prevents a customer from deleting another customer order (IDOR)', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('billed_victim_order').set({
        userId: 'victim_user',
        status: 'billed',
        name: 'Victim User',
        email: 'victim@example.com',
      });

      // Attacker is authenticated as 'attacker_user'
      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('attacker_user');

      const res = await fetch(`${baseUrl}/api/orders/delete`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer attacker_token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ orderId: 'billed_victim_order' }),
      });

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toMatch(/Not authorized/i);
    });

    it('allows a customer to hide their own invoice once it is paid', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('billed_own_order').set({
        userId: 'client_owner_2',
        status: 'billed',
        paymentStatus: 'paid',
        name: 'Client Owner 2',
        email: 'client2@example.com',
      });

      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('client_owner_2');

      const res = await fetch(`${baseUrl}/api/orders/delete`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer valid_owner_token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ orderId: 'billed_own_order' }),
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      const check = await db.collection('orders').doc('billed_own_order').get();
      expect(check.exists).toBe(true);
      expect(check.data()?.deletedByUser).toBe(true);
    });

    it.each([
      { name: 'an unpaid invoice stays', order: { status: 'billed', invoiceNo: 'RW260001', totalAmount: 500 }, expected: 409 },
      { name: 'a priced order without its invoice stays', order: { status: 'billed', totalAmount: 500 }, expected: 409 },
      { name: 'a pending order stays', order: { status: 'pending' }, expected: 403 },
      { name: 'an order the restaurant removed may go', order: { status: 'pending', deletedByAdmin: true }, expected: 200 },
    ])('customer hide: $name', async ({ name, order, expected }) => {
      const ref = getFirestore().collection('orders').doc('hide_' + name.replace(/\W/g, '_'));
      await ref.set({ userId: 'hide_owner', ...order });
      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('hide_owner');
      const res = await fetch(`${baseUrl}/api/orders/delete`, {
        method: 'POST',
        headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: ref.id }),
      });
      expect(res.status).toBe(expected);
      if (expected === 409) expect((await res.json()).code).toBe('INVOICE_UNPAID');
      expect(Boolean((await ref.get()).data()?.deletedByUser)).toBe(expected === 200);
    });
  });

  describe('Administrator delete and restore', () => {
    const adminOrders = (body: object) => fetch(`${baseUrl}/api/admin/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const unpaid = { userId: 'owner', status: 'billed', invoiceNo: 'RW260002', totalAmount: 800 };

    it('keeps an unpaid invoice on the debt list', async () => {
      const ref = getFirestore().collection('orders').doc('admin_delete_unpaid');
      await ref.set(unpaid);
      const res = await adminOrders({ action: 'delete', orderId: ref.id });
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe('INVOICE_UNPAID');
      expect((await ref.get()).data()?.deletedByAdmin).toBeUndefined();
    });

    it('deletes the same invoice once it is paid', async () => {
      const ref = getFirestore().collection('orders').doc('admin_delete_paid');
      await ref.set({ ...unpaid, paymentStatus: 'paid' });
      expect((await adminOrders({ action: 'delete', orderId: ref.id })).status).toBe(200);
      expect((await ref.get()).data()?.deletedByAdmin).toBe(true);
    });

    it('lists deleted orders and puts one back', async () => {
      const ref = getFirestore().collection('orders').doc('admin_restore');
      await ref.set({ ...unpaid, deletedByAdmin: true, deletedByAdminAt: new Date() });
      const listed = await (await adminOrders({ action: 'deleted' })).json();
      expect(listed.orders.map((order: { id: string }) => order.id)).toContain(ref.id);

      expect((await adminOrders({ action: 'restore', orderId: ref.id })).status).toBe(200);
      expect((await ref.get()).data()).toMatchObject({ ...unpaid, deletedByAdmin: false });
      // A resend after a lost answer changes nothing.
      expect((await adminOrders({ action: 'restore', orderId: ref.id })).status).toBe(200);
      const after = await (await adminOrders({ action: 'deleted' })).json();
      expect(after.orders.map((order: { id: string }) => order.id)).not.toContain(ref.id);
    });

    it('answers 404 when the order no longer exists', async () => {
      expect((await adminOrders({ action: 'restore', orderId: 'never_there' })).status).toBe(404);
    });
  });

  it('filters hidden orders in Firestore after verified visibility migration', async () => {
    const db = getFirestore();
    await db.collection('orders').doc('visibility_active').set({deletedByAdmin:false,status:'pending'});
    await db.collection('orders').doc('visibility_hidden').set({deletedByAdmin:true,status:'billed'});
    await db.collection('orders').doc('visibility_legacy').set({status:'pending'});
    const fetchOrders = async () => {
      const response = await fetch(`${baseUrl}/api/admin/orders`, {
        method:'POST',headers:{Authorization:`Bearer ${adminToken}`,'Content-Type':'application/json'},
        body:JSON.stringify({action:'fetch',includeAll:true}),
      });
      expect(response.status).toBe(200);
      return (await response.json()).orders.map((order: {id:string}) => order.id);
    };
    delete process.env.FIRESTORE_ORDER_VISIBILITY_READY;
    const legacy = await fetchOrders();
    expect(legacy).toContain('visibility_active');
    expect(legacy).toContain('visibility_legacy');
    expect(legacy).not.toContain('visibility_hidden');
    process.env.FIRESTORE_ORDER_VISIBILITY_READY='true';
    const filtered = await fetchOrders();
    expect(filtered).toContain('visibility_active');
    expect(filtered).not.toContain('visibility_hidden');
    expect(filtered).not.toContain('visibility_legacy');
  });

  it('preserves invoiced records when admin removes a customer-hidden order', async () => {
    const db = getFirestore();
    await db.collection('orders').doc('invoiced_retained').set({
      userId: 'owner', status: 'billed', invoiceNo: 'RW 991', deletedByUser: true,
    });
    const response = await fetch(`${baseUrl}/api/admin/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', orderId: 'invoiced_retained' }),
    });
    expect(response.status).toBe(200);
    const saved = await db.collection('orders').doc('invoiced_retained').get();
    expect(saved.exists).toBe(true);
    expect(saved.data()?.deletedByAdmin).toBe(true);
    expect(saved.data()?.invoiceNo).toBe('RW 991');
  });

  it('treats a repeated administrator hide as a successful no-op', async () => {
    const order = getFirestore().collection('orders').doc('already_hidden');
    await order.set({ userId: 'owner', status: 'billed', deletedByAdmin: true, deletedByAdminAt: 'original-hide' });
    const response = await fetch(`${baseUrl}/api/admin/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', orderId: order.id }),
    });
    expect(response.status).toBe(200);
    expect((await order.get()).data()?.deletedByAdminAt).toBe('original-hide');
  });

  describe('Customer poke ownership', () => {
    it('rejects unauthenticated access to guest orders', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('guest_poke').set({ status: 'pending', userId: null });
      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue(null);
      const res = await fetch(`${baseUrl}/api/orders/poke`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'guest_poke' }),
      });
      expect(res.status).toBe(403);
      const check = await db.collection('orders').doc('guest_poke').get();
      expect(check.data()?.lastPokedAt).toBeUndefined();
    });

    it('only lets the authenticated owner poke a named order', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('owned_poke').set({ status: 'pending', userId: 'owner_1' });
      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('owner_2');
      const request = () => fetch(`${baseUrl}/api/orders/poke`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'owned_poke' }),
      });
      expect((await request()).status).toBe(403);
      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('owner_1');
      expect((await request()).status).toBe(200);
    });
  });

  describe('Calendar note reads', () => {
    it('keeps customer notes private while allowing an authorized administrator to view the month', async () => {
      const db = getFirestore();
      const month = '2027-08';
      const date = `${month}-14`;
      await db.collection('calendar_notes').doc('notes_private_a').set({ date, note: 'Owned note', userId: 'member_a', userName: 'Member' });
      await db.collection('calendar_notes').doc('notes_private_b').set({ date, note: 'Other note', userId: 'member_b', userName: 'Member' });
      await db.collection('calendar_notes').doc('notes_previous_month').set({ date: '2027-07-14', note: 'Old note', userId: 'member_a' });

      const path = `${baseUrl}/api/calendar-notes?month=${month}`;
      const anonymous = await fetch(path);
      expect(anonymous.status).toBe(401);
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'member_a', email: 'member_a@example.com', email_verified: true, admin: false });
      const member = await fetch(path, { headers: { Authorization: 'Bearer test-member-id-token' } });
      expect(member.status).toBe(200);
      const memberIds = (await member.json()).notes.map((note: { id: string }) => note.id);
      expect(memberIds).toContain('notes_private_a');
      expect(memberIds).not.toContain('notes_private_b');
      expect(memberIds).not.toContain('notes_previous_month');

      const admin = await fetch(path, { headers: { Authorization: `Bearer ${adminToken}` } });
      expect(admin.status).toBe(200);
      const adminIds = (await admin.json()).notes.map((note: { id: string }) => note.id);
      expect(adminIds).toEqual(expect.arrayContaining(['notes_private_a', 'notes_private_b']));
      expect(adminIds).not.toContain('notes_previous_month');
    });

    it('uses optimistic concurrency for note updates and deletes across devices', async () => {
      const date = '2027-08-15';
      const docId = `admin_${date}`;
      app.set('trust proxy', 1);
      const ref = getFirestore().collection('calendar_notes').doc(docId);
      await ref.delete().catch(() => undefined);
      const path = `${baseUrl}/api/calendar-notes`;
      const headers = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.12' };

      const created = await fetch(path, {
        method: 'POST',
        headers,
        body: JSON.stringify({ date, note: 'First version', expectedUpdatedAt: null }),
      });
      expect(created.status).toBe(200);
      const first = await created.json() as { updatedAt: string };
      expect(first.updatedAt).toBeTruthy();

      const updated = await fetch(path, {
        method: 'POST',
        headers,
        body: JSON.stringify({ date, note: 'Second version', expectedUpdatedAt: first.updatedAt }),
      });
      expect(updated.status).toBe(200);
      const second = await updated.json() as { updatedAt: string };
      expect(second.updatedAt).not.toBe(first.updatedAt);

      const staleSave = await fetch(path, {
        method: 'POST',
        headers,
        body: JSON.stringify({ date, note: 'Stale overwrite', expectedUpdatedAt: first.updatedAt }),
      });
      expect(staleSave.status).toBe(409);
      expect((await ref.get()).data()?.note).toBe('Second version');

      const staleDelete = await fetch(`${path}/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}`, 'If-Match': first.updatedAt },
      });
      expect(staleDelete.status).toBe(409);
      expect((await ref.get()).exists).toBe(true);

      const currentDelete = await fetch(`${path}/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}`, 'If-Match': second.updatedAt },
      });
      expect(currentDelete.status).toBe(200);
      expect((await ref.get()).exists).toBe(false);
      app.set('trust proxy', false);
    });

    it('lets an app from before note versions still change and delete a note', async () => {
      const date = '2027-08-16';
      const docId = `admin_${date}`;
      app.set('trust proxy', 1);
      const ref = getFirestore().collection('calendar_notes').doc(docId);
      await ref.delete().catch(() => undefined);
      const path = `${baseUrl}/api/calendar-notes`;
      const headers = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.13' };
      const save = (body: Record<string, unknown>) => fetch(path, { method: 'POST', headers, body: JSON.stringify({ date, ...body }) });

      // PakHub and Pu before 1.3.478 send no version at all.
      expect((await save({ note: 'First' })).status).toBe(200);
      expect((await save({ note: 'Changed by an old app' })).status).toBe(200);
      expect((await ref.get()).data()?.note).toBe('Changed by an old app');

      // An app that knows versions and expects no note must still not overwrite one.
      expect((await save({ note: 'New note', expectedUpdatedAt: null })).status).toBe(409);
      expect((await ref.get()).data()?.note).toBe('Changed by an old app');

      const removed = await fetch(`${path}/${encodeURIComponent(docId)}`, { method: 'DELETE', headers });
      expect(removed.status).toBe(200);
      expect((await ref.get()).exists).toBe(false);
      app.set('trust proxy', false);
    });

    it('rejects invalid note months before querying Firestore', async () => {
      const invalid = await fetch(`${baseUrl}/api/calendar-notes?month=2027-13`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(invalid.status).toBe(400);
    });
  });

  describe('Calendar note ownership', () => {
    it('requires authentication and prevents customers deleting other customers notes', async () => {
      const db = getFirestore();
      const date = '2026-11-25';
      const url = `${baseUrl}/api/calendar-notes`;
      app.set('trust proxy', 1);
      const clientHeaders = { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' };
      const unauthorized = await fetch(url, { method: 'POST', headers: clientHeaders, body: JSON.stringify({ date, note: 'Kitchen alert' }) });
      expect(unauthorized.status).toBe(401);

      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'customer_a', email: 'customer_a@example.com', email_verified: true, admin: false });
      const saved = await fetch(url, {
        method: 'POST', headers: { ...clientHeaders, Authorization: 'Bearer customer-test-token' },
        body: JSON.stringify({ date, note: 'Kitchen alert' }),
      });
      expect(saved.status).toBe(200);
      const savedBody = await saved.json() as { updatedAt: string };
      expect(savedBody.updatedAt).toBeTruthy();
      const savedNote = await db.collection('calendar_notes').doc(`customer_a_${date}`).get();
      expect(savedNote.data()?.userId).toBe('customer_a');
      const savedUpdatedAt = savedBody.updatedAt;

      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'customer_b', email: 'customer_b@example.com', email_verified: true, admin: false });
      const blocked = await fetch(`${url}/customer_a_${date}`, {
        method: 'DELETE', headers: { Authorization: 'Bearer another-customer-token', 'X-Forwarded-For': '203.0.113.10' },
      });
      expect(blocked.status).toBe(403);
      expect((await db.collection('calendar_notes').doc(`customer_a_${date}`).get()).exists).toBe(true);

      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'customer_a', email: 'customer_a@example.com', email_verified: true, admin: false });
      const removed = await fetch(`${url}/customer_a_${date}`, {
        method: 'DELETE', headers: { Authorization: 'Bearer customer-test-token', 'If-Match': savedUpdatedAt, 'X-Forwarded-For': '203.0.113.10' },
      });
      expect(removed.status).toBe(200);
      app.set('trust proxy', false);
    });

    it('rejects invalid calendar dates and excessive notes', async () => {
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({ uid: 'customer_a', email: 'customer_a@example.com', email_verified: true, admin: false });
      for (const payload of [{ date: '2026-02-31', note: 'Invalid date' }, { date: '2026-11-25', note: 'a'.repeat(501) }]) {
        const result = await fetch(`${baseUrl}/api/calendar-notes`, {
          method: 'POST', headers: { Authorization: 'Bearer customer-test-token', 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        expect(result.status).toBe(400);
      }
    });
    it('treats the allow-listed admin Firebase account as the admin, not as a customer', async () => {
      const db = getFirestore();
      const month = '2027-09';
      const date = `${month}-03`;
      await db.collection('calendar_notes').doc('member_c_2027-09-03').set({ date, note: 'Customer note', userId: 'member_c', userName: 'Customer' });
      // The same Firebase account the admin also uses as a customer.
      app.set('trust proxy', 1);
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'noh_real_uid', email: 'admin@wawasan.test', email_verified: true, admin: false,
      });
      const headers = { Authorization: 'Bearer admin-firebase-id-token', 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.11' };

      const list = await fetch(`${baseUrl}/api/calendar-notes?month=${month}`, { headers });
      expect(list.status).toBe(200);
      expect((await list.json()).notes.map((note: { id: string }) => note.id)).toContain('member_c_2027-09-03');

      const saved = await fetch(`${baseUrl}/api/calendar-notes`, { method: 'POST', headers, body: JSON.stringify({ date, note: 'Admin note' }) });
      expect(saved.status).toBe(200);
      const savedBody = await saved.json() as { docId: string; updatedAt: string };
      expect(savedBody.docId).toBe(`admin_${date}`);
      expect(savedBody.updatedAt).toBeTruthy();
      expect((await db.collection('calendar_notes').doc(`admin_${date}`).get()).data()?.userName).toBe('Admin');

      const removed = await fetch(`${baseUrl}/api/calendar-notes/admin_${date}`, {
        method: 'DELETE',
        headers: { ...headers, 'If-Match': savedBody.updatedAt },
      });
      expect(removed.status).toBe(200);

      // An unverified e-mail on the allow-list is still only a customer.
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'unverified_uid', email: 'admin@wawasan.test', email_verified: false, admin: false,
      });
      const customerList = await fetch(`${baseUrl}/api/calendar-notes?month=${month}`, { headers });
      expect((await customerList.json()).notes).toEqual([]);
      app.set('trust proxy', false);
    });
  });

  describe('Calendar API quota behavior', () => {
    it('shares one collection read across combined and legacy routes', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('combined_calendar').set({eventDate:'2030-11-10',status:'approved',meals:['lunch'],quantity:15,email:'private@example.com'});
      const original = db.collection.bind(db);
      const getOrders = vi.fn(() => original('orders').get());
      vi.spyOn(db,'collection').mockImplementation(((name: string) => name === 'orders' ? {...original(name),get:getOrders} : original(name)) as typeof db.collection);
      const responses = await Promise.all(['calendar-data','calendar-orders','calendar-sessions'].map(path => fetch(baseUrl+'/api/'+path+'?from=2030-11-01&to=2030-11-30')));
      for (const response of responses) expect(response.status).toBe(200);
      const [combined,orders,sessions] = await Promise.all(responses.map(r=>r.json()));
      expect(combined.orders).toEqual(orders.orders);expect(combined.sessions).toEqual(sessions.sessions);
      expect(orders.sessions).toBeUndefined();expect(sessions.orders).toBeUndefined();
      expect(JSON.stringify(combined)).not.toContain('private@example.com');expect(getOrders).toHaveBeenCalledTimes(1);
    });
    it('returns 503 with Retry-After and avoids repeated quota requests', async () => {
      const db=getFirestore(),original=db.collection.bind(db);
      const getOrders=vi.fn().mockRejectedValue(Object.assign(new Error('Quota exceeded'),{code:8}));
      vi.spyOn(db,'collection').mockImplementation(((name:string)=>name==='orders'?{...original(name),get:getOrders}:original(name)) as typeof db.collection);
      const transaction=vi.spyOn(db,'runTransaction');vi.spyOn(console,'warn').mockImplementation(()=>{});
      for(let i=0;i<3;i++){
        const response=await fetch(baseUrl+'/api/calendar-data');
        expect(response.status).toBe(503);expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
        const body=await response.json();expect(body.success).toBe(false);expect(body.code).toBe('FIRESTORE_QUOTA');
        expect(body.orders).toBeUndefined();expect(body.sessions).toBeUndefined();
      }
      // The public calendar limiter lives in memory (audit M14): no Firestore transaction at all.
      expect(getOrders).toHaveBeenCalledTimes(1);expect(transaction).not.toHaveBeenCalled();
    });
    it('rejects malformed and inverted date ranges',async()=>{
      for(const range of ['from=2030-02-31','from=2030-11-20&to=2030-11-10']){
        expect((await fetch(baseUrl+'/api/calendar-data?'+range)).status).toBe(400);
      }
    });
  });

  describe('Public Calendar Endpoints Data Minimization', () => {
    it('GET /api/calendar-orders never exposes individual order records', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('cal_order_1').set({
        name: 'Sensitive Customer Name',
        email: 'sensitive@example.com',
        financeEmail: 'sensitive-finance@example.com',
        contact: '+60199999999',
        location: 'Private Residence, Putrajaya',
        status: 'approved',
        eventDate: '2026-11-25',
        meals: ['lunch'],
        guests: 75,
        totalAmount: 1200,
        prices: { lunch: 16 },
      });

      const res = await fetch(`${baseUrl}/api/calendar-orders?from=2026-11-01&to=2026-11-30`);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      expect(json.orders).toEqual([]);
      expect(JSON.stringify(json)).not.toContain('cal_order_1');
      expect(JSON.stringify(json)).not.toContain('sensitive');
      const summary = await fetch(baseUrl + '/api/calendar-data?from=2026-11-01&to=2026-11-30');
      const data = await summary.json();
      expect(data.orders).toEqual([]);
      // Booked or free, never how many bookings or guests.
      expect(data.sessions['2026-11-25'].lunch).toEqual({ count: 1, pax: 0 });
      expect(data.sessions['2026-11-25'].hi_tea).toEqual({ count: 0, pax: 0 });
    });

    it('GET /api/calendar-sessions returns purely aggregated session counts without PII', async () => {
      const res = await fetch(`${baseUrl}/api/calendar-sessions?from=2026-11-01&to=2026-11-30`);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.sessions).toBeDefined();

      // Validate structure contains only aggregated sessions
      const sessionDay = json.sessions['2026-11-25'];
      if (sessionDay) {
        expect(sessionDay.lunch).toEqual({ count: 1, pax: 0 });
        expect((sessionDay as any).name).toBeUndefined();
        expect((sessionDay as any).email).toBeUndefined();
      }
    });
  });

  describe('Customer rescheduling booking notice', () => {
    it.each([
      { name: 'past', offsetHours: -2, quantity: 1, expected: 400 },
      { name: 'insufficient_notice', offsetHours: 1, quantity: 30, expected: 400 },
      { name: 'valid_notice', offsetHours: ADVANCE_BOOKING_HOURS + 2, quantity: 30, expected: 200 },
    ])('validates $name inside the update transaction', async ({ name, offsetHours, quantity, expected }) => {
      const db = getFirestore();
      const slot = getEarliestBookingSlot(1, Date.now() + offsetHours * 3_600_000);
      const originalTime = slot.time === '23:59' ? '23:58' : '23:59';
      const ref = db.collection('orders').doc('reschedule_' + name);
      await ref.set({ userId: 'reschedule_owner', status: 'pending', quantity, eventDate: slot.date, time: originalTime });
      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('reschedule_owner');
      const response = await fetch(baseUrl + '/api/orders/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify({ orderId: ref.id, time: slot.time, notes: 'reschedule test' }),
      });
      expect(response.status).toBe(expected);
      const saved = (await ref.get()).data();
      expect(saved?.time).toBe(expected === 200 ? slot.time : originalTime);
      expect(saved?.notes).toBe(expected === 200 ? 'reschedule test' : undefined);
    });
    it('preserves notes-only edits even when the original booking cutoff has passed', async () => {
      const ref = getFirestore().collection('orders').doc('reschedule_notes_only');
      const slot = getEarliestBookingSlot(1, Date.now() - 2 * 3_600_000);
      await ref.set({ userId: 'reschedule_owner', status: 'pending', quantity: 30, eventDate: slot.date, time: slot.time });
      vi.spyOn(firebaseAdminModule, 'verifyCustomerIdToken').mockResolvedValue('reschedule_owner');
      const response = await fetch(baseUrl + '/api/orders/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify({ orderId: ref.id, time: slot.time, notes: 'updated notes' }),
      });
      expect(response.status).toBe(200);
      expect((await ref.get()).data()?.notes).toBe('updated notes');
    });
  });

  describe('orderId format validation', () => {
    it('rejects malformed orderId containing path separators with 400 instead of 500', async () => {
      const adminToken = signAdminJwt({ uid: 'admin_test', email: 'admin@wawasan.test' });
      const statusRes = await fetch(`${baseUrl}/api/admin/orders/bad%2Fpath%2Fid/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: 'approved' }),
      });
      expect(statusRes.status).toBe(400);

      for (const endpoint of ['/api/orders/update', '/api/orders/cancel', '/api/orders/delete', '/api/orders/poke']) {
        const res = await fetch(`${baseUrl}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: 'bad/path/id' }),
        });
        expect(res.status).toBe(400);
      }
    });
  });
});

