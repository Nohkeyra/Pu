import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import express from 'express';
import type { Server } from 'http';
import invoiceRoutes, { isOrderOwnedByCaller } from './invoiceRoutes.js';
import { signAdminJwt, verifyAdminJwt } from '../adminAuth.js';
import { getFirestore } from '../firebaseAdmin.js';
import { commitConsolidatedInvoice, reserveConsolidatedNumber } from '../services/consolidatedInvoices';
import * as firebaseAdminModule from '../firebaseAdmin.js';
import { whatsappBusinessService } from '../services/whatsappBusinessService.js';

describe('Invoice Routes Authorization & Security (IDOR Protection)', () => {
  let app: express.Express;
  let server: Server;
  let baseUrl: string;

  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env = { ...originalEnv };
    process.env.ADMIN_JWT_SECRET = 'test-invoice-jwt-secret';
    process.env.ADMIN_EMAILS = 'admin@wawasan.test';

    app = express();
    app.use(express.json());
    app.use('/api', invoiceRoutes);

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

  describe('Authorization Helper: isOrderOwnedByCaller', () => {
    it('allows admin to access any order', () => {
      const order = { id: 'ord_1', userId: 'user_other', email: 'other@example.com' };
      const auth = { isAdmin: true, uid: 'admin_uid', email: 'admin@wawasan.test' };
      expect(isOrderOwnedByCaller(order, auth)).toBe(true);
    });

    it('allows customer with matching userId', () => {
      const order = { id: 'ord_1', userId: 'user_123', email: 'user@example.com' };
      const auth = { isAdmin: false, uid: 'user_123', email: 'different@example.com' };
      expect(isOrderOwnedByCaller(order, auth)).toBe(true);
    });

    it('rejects matching email when the order belongs to another user', () => {
      const order = { id: 'ord_1', userId: 'user_999', email: 'user@example.com' };
      const auth = { isAdmin: false, uid: 'user_123', email: 'user@example.com' };
      expect(isOrderOwnedByCaller(order, auth)).toBe(false);
    });

    it('allows a guest order to be matched by verified email', () => {
      expect(
        isOrderOwnedByCaller(
          { email: 'user@example.com' },
          { isAdmin: false, uid: 'user_123', email: 'user@example.com' }
        )
      ).toBe(true);
    });

    it('rejects foreign customer with different userId and email', () => {
      const order = { id: 'ord_1', userId: 'user_victim', email: 'victim@example.com' };
      const auth = { isAdmin: false, uid: 'user_attacker', email: 'attacker@example.com' };
      expect(isOrderOwnedByCaller(order, auth)).toBe(false);
    });
  });

  describe('GET /api/invoice/:orderId/pdf', () => {
    it('rejects an admin JWT after it has been revoked', async () => {
      const token = signAdminJwt({ uid: 'revoked_admin' });
      const payload = verifyAdminJwt(token)!;
      await getFirestore()
        .collection('admin_revocations')
        .doc(`jti_${payload.jti}`)
        .set({ revoked: true });
      const res = await fetch(`${baseUrl}/api/invoice/any_order/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(401);
    });
    it('rejects unauthenticated request with 401', async () => {
      const res = await fetch(`${baseUrl}/api/invoice/order_123/pdf`);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.error).toMatch(/Authentication required/i);
    });

    it('rejects a valid admin session token passed only in the URL query string', async () => {
      const token = signAdminJwt({ uid: 'admin_uid' });
      const res = await fetch(
        `${baseUrl}/api/invoice/order_123/pdf?token=${encodeURIComponent(token)}`
      );
      expect(res.status).toBe(401);
    });

    it('rejects request with invalid token with 401', async () => {
      const res = await fetch(`${baseUrl}/api/invoice/order_123/pdf`, {
        headers: { Authorization: 'Bearer invalid.fake.token' },
      });
      expect(res.status).toBe(401);
    });

    it('uses the same response for missing and inaccessible invoice PDFs', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('victim_order_1').set({
        customerName: 'Victim User',
        userId: 'victim_user_uid',
        email: 'victim@example.com',
        status: 'billed',
        totalAmount: 250,
        invoiceNo: 'RW_VICTIM_01',
      });

      // Mock verifyFirebaseIdToken to simulate authenticated attacker
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'attacker_user_uid',
        email: 'attacker@example.com',
        admin: false,
      });

      const res = await fetch(`${baseUrl}/api/invoice/victim_order_1/pdf`, {
        headers: { Authorization: 'Bearer fake_customer_id_token' },
      });

      const missing = await fetch(`${baseUrl}/api/invoice/missing_order/pdf`, {
        headers: { Authorization: 'Bearer fake_customer_id_token' },
      });
      expect(res.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(await res.json()).toEqual(await missing.json());
    });

    it('cannot turn an unbilled reservation into an official invoice using query parameters', async () => {
      const id = 'unissued_pdf_guard';
      await getFirestore().collection('orders').doc(id).set({
        userId: 'pdf_guard_owner', status: 'approved', invoiceNo: 'RW266789',
        quoteNo: 'QT 2026-56789', totalAmount: 0, quantity: 10, meals: ['lunch'],
      });
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'pdf_guard_owner', email: 'owner@example.invalid', admin: false,
      });
      for (const headers of [
        { Authorization: 'Bearer valid_customer_token' },
        { Authorization: `Bearer ${signAdminJwt({ uid: 'admin_root' })}` },
      ]) {
        const url = `${baseUrl}/api/invoice/${id}/pdf`;
        for (const query of ['?docType=invoice', '?final=true', '?docType=invoice&final=false']) {
          const response = await fetch(url + query, { headers });
          expect(response.status).toBe(409);
          expect(response.headers.get('content-type')).toContain('application/json');
        }
        const quotation = await fetch(url + '?docType=quotation', { headers });
        expect(quotation.status).toBe(200);
        expect(quotation.headers.get('content-disposition')).toContain('Quotation_QT 2026-56789.pdf');
      }
      expect((await getFirestore().collection('orders').doc(id).get()).data()?.status).toBe('approved');
    });

    it('allows owner to download their own invoice PDF with 200', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('customer_order_1').set({
        customerName: 'Customer One',
        userId: 'customer_1_uid',
        email: 'customer1@example.com',
        status: 'billed',
        quantity: 10,
        meals: ['lunch'],
        prices: { lunch: 18 },
        totalAmount: 180,
        invoiceNo: 'RW_CUST_01',
      });

      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'customer_1_uid',
        email: 'customer1@example.com',
        admin: false,
      });

      const res = await fetch(`${baseUrl}/api/invoice/customer_order_1/pdf`, {
        headers: { Authorization: 'Bearer valid_customer_token' },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/pdf');
    });

    it('does not expose receipt generation and keeps completed orders downloadable as invoices', async () => {
      await getFirestore().collection('orders').doc('completed_invoice_no_receipt').set({
        userId: 'completed_invoice_owner', email: 'owner@example.invalid',
        status: 'completed', totalAmount: 100, invoiceNo: 'RW260001',
        quantity: 10, meals: ['lunch'], prices: { lunch: 10 },
      });
      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'completed_invoice_owner', email: 'owner@example.invalid', admin: false,
      });
      const url = `${baseUrl}/api/invoice/completed_invoice_no_receipt/pdf`;
      const headers = { Authorization: 'Bearer valid_customer_token' };
      for (const authHeaders of [headers, { Authorization: `Bearer ${signAdminJwt({ uid: 'admin_root' })}` }]) {
        const unsupported = await fetch(url + '?docType=receipt&final=true', { headers: authHeaders });
        expect(unsupported.status).toBe(400);
        expect(unsupported.headers.get('content-type')).toContain('application/json');
        const invoice = await fetch(url, { headers: authHeaders });
        expect(invoice.status).toBe(200);
        expect(invoice.headers.get('content-type')).toContain('application/pdf');
        expect(invoice.headers.get('content-disposition')).toContain('Invoice_RW260001.pdf');
      }
    });

    it('uses the approved individual version for download while keeping the original quotation number', async()=>{
      const id='approved_layout4_download';
      await getFirestore().collection('orders').doc(id).set({
        to:'Test Company',billingAddress:'Test address',name:'Test PIC',email:'a@example.invalid',
        invoiceNo:'RW264321',quoteNo:'QT 2026-54321',invoiceLayoutVersion:4,status:'billed',
        billedAt:'2026-11-28T04:00:00Z',eventDate:'2026-12-06',quantity:10,meals:['lunch'],prices:{lunch:10},totalAmount:100,
      });
      const headers={Authorization:`Bearer ${signAdminJwt({uid:'admin_root'})}`};
      const response=await fetch(`${baseUrl}/api/invoice/${id}/pdf?docType=invoice&final=true`,{headers});
      expect(response.status).toBe(200);
      expect((await PDFDocument.load(await response.arrayBuffer())).getPageCount()).toBe(2);
      const quotation=await fetch(`${baseUrl}/api/invoice/${id}/pdf?docType=quotation`,{headers});
      expect(quotation.status).toBe(200);
      expect(quotation.headers.get('content-disposition')).toContain('Quotation_QT 2026-54321.pdf');
    },15000);

    it('allows administrator to download any invoice with 200 via admin JWT', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('target_order_99').set({
        customerName: 'Target Customer',
        userId: 'some_user_uid',
        email: 'target@example.com',
        status: 'billed',
        quantity: 10,
        meals: ['lunch'],
        prices: { lunch: 40 },
        totalAmount: 400,
        invoiceNo: 'RW_TARGET_99',
      });

      const adminToken = signAdminJwt({ uid: 'admin_root', email: 'admin@wawasan.test' });

      const res = await fetch(`${baseUrl}/api/invoice/target_order_99/pdf`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/pdf');
    });

    it('answers 409 with a clear message when the invoice lines do not add up to the stored total', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('mismatched_order').set({
        customerName: 'Target Customer',
        userId: 'some_user_uid',
        status: 'billed',
        quantity: 10,
        meals: ['lunch'],
        prices: { lunch: 40 },
        totalAmount: 450,
        invoiceNo: 'RW_MISMATCH_1',
      });

      const adminToken = signAdminJwt({ uid: 'admin_root', email: 'admin@wawasan.test' });
      const res = await fetch(`${baseUrl}/api/invoice/mismatched_order/pdf`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error).toBe(
        'Invoice lines (RM 400.00) do not add up to the order total (RM 450.00). Reprice the order before issuing its invoice.'
      );
    });
  });

  describe('POST /api/invoice/combined/pdf', () => {
    it('rejects unauthenticated request with 401', async () => {
      const res = await fetch(`${baseUrl}/api/invoice/combined/pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: ['order_1', 'order_2'] }),
      });
      expect(res.status).toBe(401);
    });

    it('hides inaccessible orders from the combined PDF endpoint', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('cust_own_order').set({
        customerName: 'Customer Me',
        userId: 'my_uid',
        status: 'billed',
        date: '2026-09-01',
      });
      await db.collection('orders').doc('foreign_order').set({
        customerName: 'Foreign User',
        userId: 'other_uid',
        status: 'billed',
        date: '2026-09-02',
      });

      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'my_uid',
        email: 'me@example.com',
        admin: false,
      });

      const res = await fetch(`${baseUrl}/api/invoice/combined/pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_my_token',
        },
        body: JSON.stringify({ orderIds: ['cust_own_order', 'foreign_order'] }),
      });

      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ success: false, error: 'Invoice PDF not found.' });
    });

    it('allows customer to generate combined PDF when all orders belong to them', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('my_order_1').set({
        customerName: 'My Corporate Group',
        name: 'Example PIC',
        to: 'My Corporate Group',
        billingAddress: 'Test address',
        email: 'me@example.com',
        userId: 'my_uid',
        status: 'billed',
        date: '2026-09-10',
        pax: 50,
        meals: ['lunch'], prices: { lunch: 10 },
        totalAmount: 500,
      });
      await db.collection('orders').doc('my_order_2').set({
        customerName: 'My Corporate Group',
        name: 'Example PIC',
        to: 'My Corporate Group',
        billingAddress: 'Test address',
        email: 'me@example.com',
        userId: 'my_uid',
        status: 'billed',
        date: '2026-09-11',
        pax: 50,
        meals: ['lunch'], prices: { lunch: 10 },
        totalAmount: 500,
      });

      vi.spyOn(firebaseAdminModule, 'verifyFirebaseIdToken').mockResolvedValue({
        uid: 'my_uid',
        email: 'me@example.com',
        admin: false,
      });

      const batch = await commitConsolidatedInvoice(
        ['my_order_1', 'my_order_2'],
        await reserveConsolidatedNumber('admin_root'),
        'admin_root'
      );
      const res = await fetch(`${baseUrl}/api/invoice/combined/pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_my_token',
        },
        body: JSON.stringify({ orderIds: ['my_order_1', 'my_order_2'] }),
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/pdf');
      const direct = await fetch(`${baseUrl}/api/invoice/my_order_1/pdf?docType=invoice&final=true`, {
        headers: { Authorization: 'Bearer valid_my_token' },
      });
      expect(direct.status).toBe(200);
      expect(direct.headers.get('content-disposition')).toContain(`Invoice_${batch.invoiceNo}.pdf`);
      const combinedPages=(await PDFDocument.load(await res.arrayBuffer())).getPageCount();
      expect((await PDFDocument.load(await direct.arrayBuffer())).getPageCount()).toBe(combinedPages);
    },15000);

    it('allows admin to generate combined PDF across any orders', async () => {
      const db = getFirestore();
      await db.collection('orders').doc('corp_order_a').set({
        customerName: 'Ministry A',
        name: 'Agency PIC',
        to: 'Ministry A',
        billingAddress: 'Test address',
        email: 'agency@example.com',
        userId: 'user_a',
        status: 'billed',
        date: '2026-09-15',
        pax: 30,
        meals: ['lunch'], prices: { lunch: 15 },
        totalAmount: 450,
      });
      await db.collection('orders').doc('corp_order_b').set({
        customerName: 'Ministry A',
        name: 'Agency PIC',
        to: 'Ministry A',
        billingAddress: 'Test address',
        email: 'agency@example.com',
        userId: 'user_b',
        status: 'billed',
        date: '2026-09-16',
        pax: 30,
        meals: ['lunch'], prices: { lunch: 15 },
        totalAmount: 450,
      });

      await commitConsolidatedInvoice(
        ['corp_order_a', 'corp_order_b'],
        await reserveConsolidatedNumber('admin_root'),
        'admin_root'
      );
      const adminToken = signAdminJwt({ uid: 'admin_root', email: 'admin@wawasan.test' });

      const res = await fetch(`${baseUrl}/api/invoice/combined/pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ orderIds: ['corp_order_a', 'corp_order_b'] }),
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/pdf');
    });
  });

  it('rejects malformed orderId on single invoice PDF endpoint with 400', async () => {
    const adminToken = signAdminJwt({ uid: 'admin_root', email: 'admin@wawasan.test' });
    const res = await fetch(`${baseUrl}/api/invoice/bad%2Fpath%2Fid/pdf`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.status).toBe(400);
  });
});

describe('WhatsApp invoice sharing reads the order from Firestore, not the request', () => {
  let server: Server;
  let baseUrl: string;
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    process.env = { ...originalEnv, ADMIN_JWT_SECRET: 'test-invoice-jwt-secret', ADMIN_EMAILS: 'admin@wawasan.test' };
    const app = express();
    app.use(express.json());
    app.use('/api', invoiceRoutes);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const send = (body: Record<string, unknown>) =>
    fetch(`${baseUrl}/api/send-invoice-whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signAdminJwt({ uid: 'admin_root' })}` },
      body: JSON.stringify({ recipientPhone: '60123456789', customerName: 'Aisyah', ...body }),
    });

  it('refuses to send when the order has no issued invoice number', async () => {
    const share = vi.spyOn(whatsappBusinessService, 'shareInvoiceToCustomer');
    await getFirestore().collection('orders').doc('wa_unissued').set({
      status: 'approved', quoteNo: 'QT 2026-11111', invoiceNo: 'RW266789', totalAmount: 0,
    });
    const response = await send({ orderId: 'wa_unissued', invoiceNo: 'RW 2026-FAKE1' });
    expect(response.status).toBe(409);
    expect(share).not.toHaveBeenCalled();
  });

  it('uses the stored number even when the client sends another', async () => {
    const share = vi.spyOn(whatsappBusinessService, 'shareInvoiceToCustomer');
    await getFirestore().collection('orders').doc('wa_issued').set({
      status: 'billed', invoiceNo: 'RW260042', totalAmount: 1500, billedAt: '2026-12-10T02:00:00.000Z', name: 'Aisyah',
    });
    const response = await send({ orderId: 'wa_issued', invoiceNo: 'RW260999' });
    expect(response.status).toBe(200);
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ invoiceNo: 'RW260042' }));
  });

  it('sends the stored customer, event date, pax and total, ignoring the values the client sends', async () => {
    const share = vi.spyOn(whatsappBusinessService, 'shareInvoiceToCustomer');
    await getFirestore().collection('orders').doc('wa_stored_fields').set({
      status: 'billed', invoiceNo: 'RW260043', billedAt: '2026-12-10T02:00:00.000Z',
      name: 'Puan Rohana', quantity: 120, totalAmount: 2460.5,
      // A stored instant (Firestore Timestamp): 01:00 on 20 December in Malaysia is still
      // 19 December in UTC, where the server runs. The message must say the 20th.
      dateTime: { seconds: Date.parse('2026-12-19T17:00:00.000Z') / 1000, nanoseconds: 0 },
    });
    const response = await send({
      orderId: 'wa_stored_fields', customerName: 'Someone Else', eventDate: '01/01/2030', pax: 5, totalAmount: 1,
    });
    expect(response.status).toBe(200);
    expect(share).toHaveBeenCalledWith(expect.objectContaining({
      customerName: 'Puan Rohana', eventDate: '20/12/2026', pax: 120, totalAmount: 2460.5, invoiceNo: 'RW260043',
    }));
  });

  it('uses the consolidated RW page number for an order on a consolidated invoice', async () => {
    const share = vi.spyOn(whatsappBusinessService, 'shareInvoiceToCustomer');
    await getFirestore().collection('orders').doc('wa_consolidated').set({
      status: 'billed', invoiceNo: 'RW260050', invoiceBatchNo: 'CB-1', consolidatedInvoiceNo: 'RW260051',
      totalAmount: 800, billedAt: '2026-12-10T02:00:00.000Z', name: 'Encik Hafiz', eventDate: '2026-12-22', quantity: 40,
    });
    const response = await send({ orderId: 'wa_consolidated' });
    expect(response.status).toBe(200);
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ invoiceNo: 'RW260051', eventDate: '22/12/2026' }));
  });

  it('refuses to send when the stored order has no customer name, whatever the client sends', async () => {
    const share = vi.spyOn(whatsappBusinessService, 'shareInvoiceToCustomer');
    await getFirestore().collection('orders').doc('wa_no_name').set({
      status: 'billed', invoiceNo: 'RW260044', totalAmount: 900, billedAt: '2026-12-10T02:00:00.000Z',
    });
    const response = await send({ orderId: 'wa_no_name', customerName: 'Aisyah' });
    expect(response.status).toBe(409);
    expect(share).not.toHaveBeenCalled();
  });

  it('rejects a request without a valid order ID', async () => {
    expect((await send({ invoiceNo: 'RW260001' })).status).toBe(400);
    expect((await send({ orderId: '../x', invoiceNo: 'RW260001' })).status).toBe(400);
  });

  it('names a PDF without a stored number with no invented number', async () => {
    await getFirestore().collection('orders').doc('pdf_no_quote').set({ status: 'pending', totalAmount: 0, quantity: 10, meals: ['lunch'] });
    const response = await fetch(`${baseUrl}/api/invoice/pdf_no_quote/pdf?docType=quotation`, {
      headers: { Authorization: `Bearer ${signAdminJwt({ uid: 'admin_root' })}` },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('filename="Quotation.pdf"');
  });
});
