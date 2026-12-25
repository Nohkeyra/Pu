import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';
import widgetRoutes from './widgetRoutes.js';
import { signAdminJwt } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import * as firebaseAdminModule from '../firebaseAdmin.js';
import { invoiceQueue } from '../services/invoiceQueue.js';
import * as emailServiceModule from '../emailService.js';

describe('Widget Routes Authorization & Pricing Security', () => {
  let app: express.Express;
  let server: Server;
  let baseUrl: string;

  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env = { ...originalEnv };
    process.env.ADMIN_JWT_SECRET = 'test-widget-jwt-secret';
    process.env.ADMIN_EMAILS = 'admin@wawasan.test';

    app = express();
    app.use(express.json());
    app.use('/api', widgetRoutes);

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
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  describe('Authentication & Authorization Guards', () => {
    it('rejects unauthenticated request to /widget/upcoming-orders with 401', async () => {
      const res = await fetch(`${baseUrl}/api/widget/upcoming-orders`);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error).toMatch(/Unauthorized/i);
    });

    it('rejects unauthenticated request to /widget/today-pricing-orders with 401', async () => {
      const res = await fetch(`${baseUrl}/api/widget/today-pricing-orders`);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it('rejects unauthenticated request to /widget/set-pricing with 401', async () => {
      const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ord_1', prices: { lunch: 15 } }),
      });
      expect(res.status).toBe(401);
    });

    it('rejects requests with an invalid/forged JWT with 401', async () => {
      const res = await fetch(`${baseUrl}/api/widget/upcoming-orders`, {
        headers: { Authorization: 'Bearer forged.invalid.token' },
      });
      expect(res.status).toBe(401);
    });

    it('rejects requests from an authenticated customer/client with 401', async () => {
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'customer_123',
        email: 'customer@example.com',
        admin: false,
      });

      const res = await fetch(`${baseUrl}/api/widget/upcoming-orders`, {
        headers: { Authorization: 'Bearer valid_customer_token' },
      });
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it('allows access with a valid server-signed Admin JWT', async () => {
      const adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });
      const res = await fetch(`${baseUrl}/api/widget/upcoming-orders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(Array.isArray(json.orders)).toBe(true);
    });

    it('allows access with a verified Firebase Admin token', async () => {
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'admin_firebase_uid',
        email: 'admin@wawasan.test',
        email_verified: true,
        admin: true,
      });

      const res = await fetch(`${baseUrl}/api/widget/upcoming-orders`, {
        headers: { Authorization: 'Bearer valid_admin_firebase_token' },
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
    });
  });

  describe('GET /api/widget/upcoming-orders Data Filtering', () => {
    it('filters out soft-deleted orders and cancelled orders', async () => {
      const adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });
      const db = getFirestore();

      const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());

      // 1. Valid active order
      await db.collection('orders').doc('active_order_widget').set({
        to: 'Sime Darby Berhad',
        eventDate: todayStr,
        meals: ['lunch'],
        quantity: 50,
        status: 'pending',
        location: 'Kuala Lumpur',
        locationDetails: 'Blok C, Aras 5, Bilik Cempaka',
      });

      // 2. Soft-deleted order (deletedByAdmin: true)
      await db.collection('orders').doc('deleted_order_widget').set({
        to: 'Ghost Company',
        eventDate: todayStr,
        meals: ['lunch'],
        quantity: 30,
        status: 'pending',
        deletedByAdmin: true,
      });

      // 3. Cancelled order
      await db.collection('orders').doc('cancelled_order_widget').set({
        to: 'Cancelled Company',
        eventDate: todayStr,
        meals: ['dinner'],
        quantity: 40,
        status: 'cancelled',
      });

      const res = await fetch(`${baseUrl}/api/widget/upcoming-orders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      const returnedIds = json.orders.map((o: any) => o.id);
      expect(returnedIds).toContain('active_order_widget');
      expect(returnedIds).not.toContain('deleted_order_widget');
      expect(returnedIds).not.toContain('cancelled_order_widget');

      const activeOrder = json.orders.find((o: any) => o.id === 'active_order_widget');
      expect(activeOrder.to).toBe('Sime Darby Berhad');
      expect(activeOrder.quantity).toBe(50);
      expect(activeOrder.location).toBe('Kuala Lumpur');
      expect(activeOrder.locationDetails).toBe('Blok C, Aras 5, Bilik Cempaka');
    });

    it('leaves out delivered and completed orders and lists the rest by date, then time', async () => {
      const adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });
      const db = getFirestore();
      const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
      const base = { to: 'PJH', eventDate: todayStr, meals: ['breakfast'], quantity: 25 };
      await db.collection('orders').doc('w_late').set({ ...base, time: '10:30', status: 'billed' });
      await db.collection('orders').doc('w_early').set({ ...base, time: '09:30', status: 'pending' });
      await db.collection('orders').doc('w_delivered').set({ ...base, time: '08:00', status: 'delivered' });
      await db.collection('orders').doc('w_completed').set({ ...base, time: '08:30', status: 'completed' });

      const res = await fetch(`${baseUrl}/api/widget/upcoming-orders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = await res.json();
      const ids = json.orders.map((o: any) => o.id).filter((id: string) => id.startsWith('w_'));
      expect(ids).toEqual(['w_early', 'w_late']);
    });
  });

  it('indexed upcoming query skips past records and paginates same-day excluded records', async () => {
    const previous = process.env.FIRESTORE_CALENDAR_INDEX_READY;
    const db = getFirestore();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
    const ids = Array.from({ length: 102 }, (_, i) => `idx_widget_${String(i).padStart(3, '0')}`);
    try {
      process.env.FIRESTORE_CALENDAR_INDEX_READY = 'true';
      for (let i = 0; i < ids.length; i++) await db.collection('orders').doc(ids[i]).set({
        eventDate: today, calendarDateKey: today, status: i < 100 ? 'cancelled' : 'pending', quantity: 1,
      });
      const response = await fetch(`${baseUrl}/api/widget/upcoming-orders?limit=2`, {
        headers: { Authorization: `Bearer ${signAdminJwt({ uid: 'admin_1', admin: true })}` },
      });
      expect(response.status).toBe(200);
      expect((await response.json()).orders.map((order: { id: string }) => order.id)).toEqual(ids.slice(100));
    } finally {
      if (previous === undefined) delete process.env.FIRESTORE_CALENDAR_INDEX_READY;
      else process.env.FIRESTORE_CALENDAR_INDEX_READY = previous;
      for (const id of ids) await db.collection('orders').doc(id).delete();
    }
  });

  describe('GET /api/widget/today-pricing-orders', () => {
    it('filters out orders that are already billed and soft-deleted', async () => {
      const adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });
      const db = getFirestore();

      await db.collection('orders').doc('unpriced_ord_1').set({
        to: 'Unpriced Corp',
        meals: ['lunch'],
        quantity: 25,
        status: 'pending',
        eventDate: '2026-11-01',
      });

      await db.collection('orders').doc('already_billed_ord').set({
        to: 'Billed Corp',
        meals: ['lunch'],
        quantity: 25,
        status: 'billed',
        totalAmount: 375,
        invoiceNo: 'RW 12345',
        eventDate: '2026-11-01',
      });

      const res = await fetch(`${baseUrl}/api/widget/today-pricing-orders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      const ids = json.orders.map((o: any) => o.id);
      expect(ids).toContain('unpriced_ord_1');
      expect(ids).not.toContain('already_billed_ord');
    });

    it('tells the widget which orders are held for a consolidated invoice', async () => {
      const adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });
      const db = getFirestore();
      await db.collection('orders').doc('own_invoice_ord').set({
        to: 'Own Invoice Corp', meals: ['lunch'], quantity: 20, status: 'pending', eventDate: '2026-11-02',
      });
      await db.collection('orders').doc('consolidated_ord').set({
        to: 'Monthly Corp', meals: ['lunch'], quantity: 20, status: 'pending', eventDate: '2026-11-02',
        billingMode: 'consolidated', email: 'pic@monthly.example', financeEmail: 'finance@monthly.example',
      });

      const res = await fetch(`${baseUrl}/api/widget/today-pricing-orders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      const byId = Object.fromEntries(json.orders.map((o: any) => [o.id, o.billingMode]));
      expect(byId.own_invoice_ord).toBe('individual');
      expect(byId.consolidated_ord).toBe('consolidated');
      expect(json.orders.find((o: any) => o.id === 'consolidated_ord')).toMatchObject({
        invoiceEmailTo: 'finance@monthly.example', invoiceEmailCc: 'pic@monthly.example',
      });
      expect(json.orders.find((o: any) => o.id === 'own_invoice_ord')).toMatchObject({ invoiceEmailTo: '', invoiceEmailCc: '' });
    });
  });

  describe('GET /api/widget/pending-orders', () => {
    it('requires admin credentials', async () => {
      const res = await fetch(`${baseUrl}/api/widget/pending-orders`);
      expect(res.status).toBe(401);
    });

    it('lists only pending orders, oldest date first, past ones flagged', async () => {
      const adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });
      const db = getFirestore();
      await db.collection('orders').doc('respond_future').set({
        to: 'Future Corp', meals: ['lunch'], quantity: 120, status: 'pending', eventDate: '2099-01-20',
        time: '12:30', menu: 'Nasi beriyani ayam, Dalca, Acar', locationDetails: 'Aras 3',
      });
      await db.collection('orders').doc('respond_past').set({
        to: 'Past Corp', meals: ['breakfast'], quantity: 60, status: 'pending', eventDate: '2000-01-16',
      });
      await db.collection('orders').doc('respond_approved').set({
        to: 'Approved Corp', meals: ['lunch'], quantity: 10, status: 'approved', eventDate: '2099-01-21',
      });
      await db.collection('orders').doc('respond_deleted').set({
        to: 'Deleted Corp', meals: ['lunch'], quantity: 10, status: 'pending', eventDate: '2099-01-22', deletedByAdmin: true,
      });

      const res = await fetch(`${baseUrl}/api/widget/pending-orders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      const ids: string[] = json.orders.map((o: any) => o.id);
      expect(ids).toContain('respond_future');
      expect(ids).toContain('respond_past');
      expect(ids).not.toContain('respond_approved');
      expect(ids).not.toContain('respond_deleted');
      expect(ids.indexOf('respond_past')).toBeLessThan(ids.indexOf('respond_future'));
      expect(json.orders.every((o: any) => o.status === 'pending')).toBe(true);

      const past = json.orders.find((o: any) => o.id === 'respond_past');
      const future = json.orders.find((o: any) => o.id === 'respond_future');
      expect(past.isPast).toBe(true);
      expect(past.mealType).toBe('Sarapan');
      expect(future).toMatchObject({
        isPast: false, quantity: 120, to: 'Future Corp', time: '12:30',
        menu: 'Nasi beriyani ayam, Dalca, Acar', locationDetails: 'Aras 3', mealType: 'Tengahari',
      });
      expect(json.count).toBe(json.orders.length);
    });

    it('accepts the widget token', async () => {
      const token = signAdminJwt({
        uid: 'admin_1', email: 'admin@wawasan.test', admin: true, purpose: 'widget',
        parentRevocationId: 'jti_0123456789abcdef0123456789abcdef',
      });
      const res = await fetch(`${baseUrl}/api/widget/pending-orders`, { headers: { Authorization: `Bearer ${token}` } });
      expect(res.status).toBe(200);
    });
  });

  describe('POST /api/widget/order-decision', () => {
    const widgetToken = () => signAdminJwt({
      uid: 'admin_1', email: 'admin@wawasan.test', admin: true, purpose: 'widget',
      parentRevocationId: 'jti_0123456789abcdef0123456789abcdef',
    });
    const decide = (token: string | null, body: unknown) => fetch(`${baseUrl}/api/widget/order-decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });

    it('requires admin credentials', async () => {
      const res = await decide(null, { orderId: 'x', decision: 'approve' });
      expect(res.status).toBe(401);
    });

    it('approves a pending order with a widget token and tells the customer', async () => {
      const notify = vi.spyOn(emailServiceModule, 'notifyCustomerOfStatusChange').mockResolvedValue(undefined as any);
      await getFirestore().collection('orders').doc('decide_pending').set({
        to: 'Pending Corp', meals: ['lunch'], quantity: 10, status: 'pending', eventDate: '2026-12-22', email: 'c@example.com',
      });
      const res = await decide(widgetToken(), { orderId: 'decide_pending', decision: 'approve' });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ success: true, status: 'approved' });
      expect((await getFirestore().collection('orders').doc('decide_pending').get()).data()?.status).toBe('approved');
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify.mock.calls[0][2]).toBe('approved');
    });

    it('rejects a pending order', async () => {
      vi.spyOn(emailServiceModule, 'notifyCustomerOfStatusChange').mockResolvedValue(undefined as any);
      await getFirestore().collection('orders').doc('decide_reject').set({
        to: 'Reject Corp', meals: ['lunch'], quantity: 10, status: 'pending', eventDate: '2026-12-22',
      });
      const res = await decide(widgetToken(), { orderId: 'decide_reject', decision: 'reject' });
      expect(res.status).toBe(200);
      expect((await getFirestore().collection('orders').doc('decide_reject').get()).data()?.status).toBe('rejected');
    });

    it('leaves an order alone once it is no longer pending', async () => {
      const notify = vi.spyOn(emailServiceModule, 'notifyCustomerOfStatusChange').mockResolvedValue(undefined as any);
      await getFirestore().collection('orders').doc('decide_billed').set({
        to: 'Billed Corp', meals: ['lunch'], quantity: 10, status: 'billed', invoiceNo: 'RW 1', eventDate: '2026-12-22',
      });
      const res = await decide(widgetToken(), { orderId: 'decide_billed', decision: 'reject' });
      expect(res.status).toBe(409);
      expect((await getFirestore().collection('orders').doc('decide_billed').get()).data()?.status).toBe('billed');
      expect(notify).not.toHaveBeenCalled();
    });

    it('rejects with a reason code and tells the customer the reason in their language', async () => {
      const notify = vi.spyOn(emailServiceModule, 'notifyCustomerOfStatusChange').mockResolvedValue(undefined as any);
      await getFirestore().collection('orders').doc('decide_reason').set({
        to: 'Reason Corp', meals: ['lunch'], quantity: 10, status: 'pending', eventDate: '2026-12-22', lang: 'en',
      });
      const res = await decide(widgetToken(), { orderId: 'decide_reason', decision: 'reject', reason: 'full' });
      expect(res.status).toBe(200);
      const stored = (await getFirestore().collection('orders').doc('decide_reason').get()).data();
      expect(stored?.status).toBe('rejected');
      expect(stored?.rejectionReasonCode).toBe('full');
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify.mock.calls[0][1]).toMatchObject({ rejectionReason: 'We are fully booked on that date' });
    });

    it('refuses free-text reasons and reasons on approve', async () => {
      await getFirestore().collection('orders').doc('decide_bad_reason').set({
        to: 'Bad Corp', meals: ['lunch'], quantity: 10, status: 'pending', eventDate: '2026-12-22',
      });
      const freeText = await decide(widgetToken(), { orderId: 'decide_bad_reason', decision: 'reject', reason: '<b>hi</b>' });
      expect(freeText.status).toBe(400);
      const onApprove = await decide(widgetToken(), { orderId: 'decide_bad_reason', decision: 'approve', reason: 'full' });
      expect(onApprove.status).toBe(400);
      expect((await getFirestore().collection('orders').doc('decide_bad_reason').get()).data()?.status).toBe('pending');
    });

    it('accepts only approve or reject', async () => {
      const res = await decide(widgetToken(), { orderId: 'decide_pending', decision: 'billed' });
      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/widget/set-pricing Pricing Security & Calculations', () => {
    let adminToken: string;

    beforeEach(() => {
      adminToken = signAdminJwt({ uid: 'admin_1', email: 'admin@wawasan.test', admin: true });
    });

    it('rejects missing orderId or prices payload with 400', async () => {
      const res1 = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prices: { lunch: 15 } }),
      });
      expect(res1.status).toBe(400);

      const res2 = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ord_test' }),
      });
      expect(res2.status).toBe(400);
    });

    it('rejects negative, zero, and non-finite prices with 400', async () => {
      const negativeRes = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ord_test', prices: { lunch: -10 } }),
      });
      expect(negativeRes.status).toBe(400);

      const zeroRes = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ord_test', prices: { lunch: 0 } }),
      });
      expect(zeroRes.status).toBe(400);

      const stringRes = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ord_test', prices: { lunch: 'ten' as any } }),
      });
      expect(stringRes.status).toBe(400);
    });

    it.each([{ prices: { lunch: 12.345 } }, { prices: [12.5] }])('rejects sub-cent or array pricing before billing', async ({ prices }) => {
      const response = await fetch(baseUrl + '/api/widget/set-pricing', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'invalid_pricing_precision', prices }),
      });
      expect(response.status).toBe(400);
    });

    it('rejects pricing when an order has multiple meals and not all are priced', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('ord_multi_meal').set({
        to: 'Multi Meal Corp',
        meals: ['breakfast', 'lunch'],
        quantity: 50,
        status: 'pending',
      });

      const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ord_multi_meal', prices: { breakfast: 8 } }),
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toMatch(/valid price is required for every meal/i);
    });

    it('does not substitute a default price for known sessions', async () => {
      const ref = getFirestore().collection('orders').doc('ord_default_bypass');
      await ref.set({ status: 'pending', quantity: 50, meals: ['breakfast', 'lunch'], totalAmount: 0 });
      const response = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: ref.id, prices: { default: 8 } }),
      });
      expect(response.status).toBe(400);
      expect((await ref.get()).data()?.status).toBe('pending');
    });

    it('rejects already billed order with 409', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('ord_already_billed').set({
        to: 'Settled Corp',
        meals: ['lunch'],
        quantity: 50,
        status: 'billed',
        totalAmount: 750,
        invoiceNo: 'RW 99999',
      });

      const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ord_already_billed', prices: { lunch: 15 } }),
      });
      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.error).toMatch(/already 'billed'/i);
    });

    it('calculates authoritative totalAmount server-side and marks order as billed', async () => {
      const db = getFirestore();
      const enqueueSpy = vi.spyOn(invoiceQueue.service, 'enqueueInTransaction');

      await db.collection('orders').doc('ord_valid_pricing').set({
        to: 'Valid Client',
        email: 'client@example.com',
        meals: ['breakfast', 'lunch'],
        quantity: 20,
        status: 'pending',
      });

      const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: 'ord_valid_pricing',
          prices: { breakfast: 7.5, lunch: 12.5 },
        }),
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      // Expected total: 20 * (7.50 + 12.50) = 20 * 20.00 = 400.00
      expect(json.totalAmount).toBe(400);
      expect(json.invoiceNo).toMatch(/^RW\d{6}$/);

      // Verify Firestore state
      const updatedSnap = await db.collection('orders').doc('ord_valid_pricing').get();
      const updatedData = updatedSnap.data();
      expect(updatedData?.status).toBe('billed');
      expect(updatedData?.totalAmount).toBe(400);
      expect(updatedData?.prices).toEqual({ breakfast: 7.5, lunch: 12.5 });
      expect(updatedData?.invoiceNo).toBe(json.invoiceNo);
      expect(updatedData?.invoiceLayoutVersion).toBe(4);

      // Verify background invoice delivery was queued
      expect(enqueueSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          orderId: 'ord_valid_pricing',
          orderForPdf: expect.objectContaining({invoiceLayoutVersion:4}),
          recipientEmail: 'client@example.com',
          totalAmount: 400,
        })
      );
    });

    it('queues the invoice to the finance office with a copy to the customer', async () => {
      const db = getFirestore();
      const enqueueSpy = vi.spyOn(invoiceQueue.service, 'enqueueInTransaction');
      await db.collection('orders').doc('ord_finance').set({
        to: 'Finance Client', email: 'pic@example.com', financeEmail: 'finance@example.com',
        meals: ['lunch'], quantity: 20, status: 'pending',
      });
      const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ord_finance', prices: { lunch: 10 } }),
      });
      expect(res.status).toBe(200);
      expect(enqueueSpy).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
        orderId: 'ord_finance', recipientEmail: 'finance@example.com', ccEmail: 'pic@example.com',
      }));
    });

    it('applies the exact-match PETRONAS code, clears a stale one and records who billed', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('ord_widget_petronas').set({
        to: 'PETRONAS DAGANGAN BERHAD', email: 'client@example.com', meals: ['lunch'], quantity: 20, status: 'pending',
      });
      await db.collection('orders').doc('ord_widget_stale_code').set({
        to: 'Agensi Bukan Petronas', companyCode: '0002', email: 'client@example.com', meals: ['lunch'], quantity: 20, status: 'pending',
      });
      for (const orderId of ['ord_widget_petronas', 'ord_widget_stale_code']) {
        const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId, prices: { lunch: 12.5 } }),
        });
        expect(res.status).toBe(200);
      }
      const petronas = (await db.collection('orders').doc('ord_widget_petronas').get()).data()!;
      expect(petronas.companyCode).toBe('0002');
      const stale = (await db.collection('orders').doc('ord_widget_stale_code').get()).data()!;
      expect(stale.companyCode).toBe('');
      const evidence = (await db.collection('invoice_documents').doc(petronas.invoiceDocumentId).get()).data()!;
      expect(evidence.actor).toBe('admin_1');
    });

    it('rejects stale offline pricing submission with 409 and records an admin conflict notification', async () => {
      const db = getFirestore();
      const serverUpdatedAt = '2026-11-15T10:00:00.000Z';
      const staleClientTs = Date.parse('2026-11-15T09:45:00.000Z');

      await db.collection('orders').doc('ord_conflict_stale').set({
        to: 'Conflict Corp',
        email: 'conflict@example.com',
        meals: ['lunch'],
        quantity: 30,
        status: 'pending',
        updatedAt: serverUpdatedAt,
      });

      const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: 'ord_conflict_stale',
          prices: { lunch: 14 },
          clientTimestamp: staleClientTs,
        }),
      });

      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.conflict).toBe(true);
      expect(json.code).toBe('PRICING_CONFLICT');
      expect(json.notificationId).toBeTruthy();

      // Order must remain untouched
      const untouchedSnap = await db.collection('orders').doc('ord_conflict_stale').get();
      expect(untouchedSnap.data()?.status).toBe('pending');
      expect(untouchedSnap.data()?.totalAmount).toBeUndefined();

      // Admin conflict endpoint surfaces the alert and dismisses it cleanly
      const listRes = await fetch(`${baseUrl}/api/admin/conflicts`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      expect(listJson.success).toBe(true);
      const recorded = listJson.conflicts.find((c: any) => c.id === json.notificationId);
      expect(recorded).toBeDefined();
      expect(recorded.orderId).toBe('ord_conflict_stale');
      expect(recorded.customerName).toBe('Conflict Corp');
      expect(recorded.submittedPrices).toEqual({ lunch: 14 });

      const dismissRes = await fetch(`${baseUrl}/api/admin/conflicts/${json.notificationId}/dismiss`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(dismissRes.status).toBe(200);

      const listAfterRes = await fetch(`${baseUrl}/api/admin/conflicts`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const listAfterJson = await listAfterRes.json();
      expect(listAfterJson.conflicts.some((c: any) => c.id === json.notificationId)).toBe(false);
    });

    it('accepts offline pricing submission when clientTimestamp is newer than server updatedAt', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('ord_conflict_fresh').set({
        to: 'Fresh Sync Corp',
        meals: ['lunch'],
        quantity: 10,
        status: 'pending',
        updatedAt: '2026-11-15T08:00:00.000Z',
      });

      const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: 'ord_conflict_fresh',
          prices: { lunch: 18 },
          clientTimestamp: Date.parse('2026-11-15T08:30:00.000Z'),
        }),
      });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.totalAmount).toBe(180);
    });

    it('rejects malformed orderId containing path separators with 400', async () => {
      const res = await fetch(`${baseUrl}/api/widget/set-pricing`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: 'bad/path/id',
          prices: { lunch: 18 },
        }),
      });
      expect(res.status).toBe(400);
    });
  });
});
