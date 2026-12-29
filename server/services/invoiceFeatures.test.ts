import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import { createHash } from 'node:crypto';
const mail = vi.hoisted(() => ({ send: vi.fn(async () => ({ messageId: 'local-test-only' })) }));
vi.mock('../emailService.js', () => ({ createBrevoTransporter: () => ({ sendMail: mail.send }) }));
import { getFirestore, generateSequentialInvoiceNo, generateSequentialIndividualInvoiceNo } from '../firebaseAdmin';
import { commitConsolidatedInvoice, reserveConsolidatedNumber, readInvoiceBatch } from './consolidatedInvoices';
import {
  createInvoiceEmailPreview,
  cleanExpiredInvoicePreviews,
  readInvoicePreviewPdf,
  readInvoiceEmailPreview,
} from './invoiceEmailPreviews';
import { invoiceEmailTemplate, INVOICE_EMAIL_NOTE } from './invoiceEmailTemplate';
import { invoiceQueue } from './invoiceQueue';
import { generatePersistedConsolidatedInvoicePdf, generateServerInvoicePdf } from './serverPdfService';
import { commitAdminOrderMutation } from './orderMutations';
import { readIssuedDocument } from './invoiceDocuments';
import invoiceRoutes from '../routes/invoiceRoutes';
import { signAdminJwt } from '../adminAuth';
const db = getFirestore();
let server: Server, base: string;
const originalSecret = process.env.ADMIN_JWT_SECRET;
const originalAdminEmails = process.env.ADMIN_EMAILS;
const headers = (uid = 'feature-admin') => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${signAdminJwt({ uid })}`,
});
const fixture = (id: string) => ({
  id,
  to: 'Agensi Ujian',
  name: 'Contoh',
  billingAddress: 'Aras 1, Putrajaya',
  email: 'contoh@example.com',
  date: '2026-11-01',
  quantity: 25,
  meals: ['lunch'],
  prices: { lunch: 10.1 },
  totalAmount: 252.5,
  status: 'billed',
  menu: 'Nasi dan ayam',
  notes: 'Nota ringkas',
});
beforeAll(async () => {
  invoiceQueue.service.stopBackgroundWorker();
  process.env.ADMIN_JWT_SECRET = 'isolated-feature-test';
  process.env.ADMIN_EMAILS = 'admin@wawasan.test';
  const app = express();
  app.use(express.json());
  app.use('/api', invoiceRoutes);
  server = app.listen(0);
  await new Promise<void>((r) => server.once('listening', r));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server missing');
  base = `http://127.0.0.1:${address.port}/api`;
});
afterAll(async () => {
  invoiceQueue.service.stopBackgroundWorker();
  if (originalSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
  else process.env.ADMIN_JWT_SECRET = originalSecret;
  if (originalAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = originalAdminEmails;
  await new Promise<void>((r) => server.close(() => r()));
});
describe('Invoice snapshots and page allocation', () => {
  it('allocates all pages atomically, keeps cents and reopens the same snapshot after source edits', async () => {
    const ids = Array.from({ length: 26 }, (_, i) => `feature_batch_${i}`);
    for (const id of ids) await db.collection('orders').doc(id).set(fixture(id));
    const number = await reserveConsolidatedNumber('feature-admin');
    const original = db.runTransaction.bind(db);
    const spy = vi.spyOn(db, 'runTransaction').mockImplementation((fn: any) =>
      original(async (tx: any) => {
        let wrote = false;
        const strict = {
          get: (ref: any) => {
            if (wrote) throw new Error('Read after write');
            return tx.get(ref);
          },
          set: (...args: any[]) => {
            wrote = true;
            return tx.set(...args);
          },
          update: (...args: any[]) => {
            wrote = true;
            return tx.update(...args);
          },
        };
        return fn(strict);
      })
    );
    let saved;
    try {
      saved = await commitConsolidatedInvoice(ids, number, 'feature-admin', { includeNotes: true });
    } finally {
      spy.mockRestore();
    }
    expect(saved.layoutVersion).toBe(4);
    expect(saved.pages.length).toBeGreaterThan(1);
    expect(new Set(saved.pages.map((page) => page.invoiceNo)).size).toBe(saved.pages.length);
    expect(saved.pages.every(page => /^RW\d{6}$/.test(page.invoiceNo))).toBe(true);
    expect(saved.pages[0].invoiceNo).toBe(number);
    expect(saved.pages.reduce((sum, page) => sum + page.totalCents, 0)).toBe(26 * 25250);
    const originalPdf = await generatePersistedConsolidatedInvoicePdf(saved);
    await db.collection('orders').doc(ids[0]).update({ totalAmount: 99999, menu: 'Changed later' });
    const again = await commitConsolidatedInvoice(ids.reverse(), number, 'feature-admin', {
      includeNotes: false,
      lang: 'en',
    });
    expect(again.pages).toEqual(saved.pages);
    expect(again.orders).toEqual(saved.orders);
    expect(again.lang).toBe('bm');
    expect(Buffer.compare(await generatePersistedConsolidatedInvoicePdf(again), originalPdf)).toBe(0);
    const different = await reserveConsolidatedNumber('feature-admin');
    await expect(commitConsolidatedInvoice(ids, different, 'feature-admin')).rejects.toThrow(
      /already belongs/
    );
  }, 30_000);
  it('rejects mismatched identities without committing an invoice', async () => {
    for (const id of ['feature_match_a', 'feature_match_b'])
      await db
        .collection('orders')
        .doc(id)
        .set({ ...fixture(id), ...(id.endsWith('b') ? { billingAddress: 'Alamat lain' } : {}) });
    const number = await reserveConsolidatedNumber('feature-admin');
    await expect(
      commitConsolidatedInvoice(['feature_match_a', 'feature_match_b'], number, 'feature-admin')
    ).rejects.toThrow(/must match/);
    expect((await db.collection('consolidated_invoices').doc(number).get()).data()?.state).toBe(
      'reserved'
    );
  });
  it('rejects incomplete or inconsistent pricing before committing a new batch', async () => {
    for (const [index, changes] of [
      { prices: {}, totalAmount: 0 },
      { meals: ['breakfast', 'lunch'] },
      { totalAmount: 1 },
      { prices: { lunch: -10.1 } },
    ].entries()) {
      const id = `feature_invalid_price_${index}`;
      await db.collection('orders').doc(id).set({ ...fixture(id), ...changes });
      const number = await reserveConsolidatedNumber('feature-admin');
      await expect(commitConsolidatedInvoice([id, id], number, 'feature-admin')).rejects.toThrow(id);
      expect((await db.collection('consolidated_invoices').doc(number).get()).data()?.state).toBe('reserved');
      expect((await db.collection('orders').doc(id).get()).data()?.invoiceBatchNo).toBeUndefined();
    }
    const id = 'feature_duplicate_price';
    await db.collection('orders').doc(id).set(fixture(id));
    const number = await reserveConsolidatedNumber('feature-admin');
    const batch = await commitConsolidatedInvoice([id, id], number, 'feature-admin');
    expect(batch.orders).toHaveLength(1);
    expect(batch.pages.reduce((sum, page) => sum + page.totalCents, 0)).toBe(25250);
  });
  it('does not issue the same orders twice under competing invoice numbers', async () => {
    const id = 'feature_race';
    await db.collection('orders').doc(id).set(fixture(id));
    const a = await reserveConsolidatedNumber('feature-admin'),
      b = await reserveConsolidatedNumber('feature-race-admin');
    const result = await Promise.allSettled([
      commitConsolidatedInvoice([id], a, 'feature-admin'),
      commitConsolidatedInvoice([id], b, 'feature-race-admin'),
    ]);
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
  it('shares one official serial sequence across individual and consolidated invoices', async () => {
    const first = await generateSequentialIndividualInvoiceNo();
    const batch = await reserveConsolidatedNumber('feature-serial-admin');
    const last = await generateSequentialIndividualInvoiceNo();
    expect([first, batch, last].every(value => /^RW\d{6}$/.test(value))).toBe(true);
    expect(Number(batch.slice(2))).toBe(Number(first.slice(2)) + 1);
    expect(Number(last.slice(2))).toBe(Number(batch.slice(2)) + 1);
    expect((await db.collection('invoice_numbers').doc(batch).get()).data()?.purpose).toBe('invoice-batch');
    await expect(commitConsolidatedInvoice(['feature_race'], last, 'feature-serial-admin')).rejects.toThrow(/Reserve/);
    await expect(commitConsolidatedInvoice(['feature_race'], batch, 'other-admin')).rejects.toThrow(/another account/);
  });
  it('skips an unregistered historical invoice number in the shared sequence', async () => {
    const first = await generateSequentialIndividualInvoiceNo();
    const collision = `RW${String(Number(first.slice(2)) + 1).padStart(6, '0')}`;
    await db.collection('orders').doc('feature_historical_collision').set({ invoiceNo: collision });
    const next = await reserveConsolidatedNumber('feature-collision-admin');
    expect(Number(next.slice(2))).toBe(Number(first.slice(2)) + 2);
  });
  it('reuses the account\'s unused reservation instead of taking a new number each time', async () => {
    const first = await reserveConsolidatedNumber('feature-reuse-admin');
    expect(await reserveConsolidatedNumber('feature-reuse-admin')).toBe(first);
    const other = await reserveConsolidatedNumber('feature-reuse-other');
    expect(other).not.toBe(first);
    const id = 'feature_reuse_order';
    await db.collection('orders').doc(id).set(fixture(id));
    await commitConsolidatedInvoice([id], first, 'feature-reuse-admin');
    const next = await reserveConsolidatedNumber('feature-reuse-admin');
    expect(next).not.toBe(first);
    expect(next).not.toBe(other);
  });
  it('rejects obsolete pre-launch batch records without modifying them', async () => {
    const invoiceNo = 'RW HISTORICAL-TEST';
    const historical = { invoiceNo, state: 'committed', orderIds: ['historic'], pages: [{ invoiceNo, orderIds: ['historic'], totalCents: 1500 }], layoutVersion: 2 };
    await db.collection('consolidated_invoices').doc(invoiceNo).set(historical);
    await expect(readInvoiceBatch(invoiceNo)).rejects.toThrow(/Obsolete pre-launch test batch/);
    await expect(commitConsolidatedInvoice(['historic'], invoiceNo, 'feature-admin')).rejects.toThrow(/Obsolete pre-launch test batch/);
    expect((await db.collection('consolidated_invoices').doc(invoiceNo).get()).data()).toEqual(historical);
  });
  it('skips custom registered serials in the legacy quotation counter', async () => {
    const first = await generateSequentialInvoiceNo(false, '2088-01-01'),
      next = Number(first.split('-')[1]) + 1,
      number = `RW 2088-${String(next).padStart(5, '0')}`;
    await db.collection('invoice_numbers').doc(number).set({ purpose: 'custom' });
    expect(await generateSequentialInvoiceNo(false, '2088-01-01')).toBe(
      `RW 2088-${String(next + 1).padStart(5, '0')}`
    );
  });
});
describe('Full email preview and exact attachment', () => {
  it('escapes customer content and preserves the closing note in both email versions', () => {
    const template = invoiceEmailTemplate({
      company: '<img src=x onerror=alert(1)>',
      invoiceNumbers: ['RW 2026-00001'],
      total: 25,
      lang: 'bm',
    });
    expect(template.html).not.toContain('<img');
    expect(template.html).toContain('&lt;img');
    expect(template.text).toContain(INVOICE_EMAIL_NOTE);
    expect(template.html).toContain('017 315 7721');
  });
  it('requires a preview, isolates it by admin account and queues only its exact PDF once', async () => {
    expect(
      (
        await fetch(`${base}/admin/invoice-email-preview`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        })
      ).status
    ).toBe(401);
    expect(
      (
        await fetch(`${base}/send-invoice`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ orderId: 'missing', email: 'test@example.com' }),
        })
      ).status
    ).toBe(400);
    const id = 'feature_email';
    await db
      .collection('orders')
      .doc(id)
      .set({ ...fixture(id), invoiceNo: 'RW FEATURE-EMAIL' });
    const response = await fetch(`${base}/admin/invoice-email-preview`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ orderId: id, email: 'recipient@example.com', lang: 'bm' }),
    });
    expect(response.status).toBe(200);
    const { preview } = await response.json();
    const bytes = await readInvoicePreviewPdf(preview.id, 'feature-admin');
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const foreign = await fetch(`${base}/admin/invoice-email-preview/${preview.id}/pdf`, {
      headers: headers('another-admin'),
    });
    expect(foreign.status).toBe(404);
    await db
      .collection('orders')
      .doc(id)
      .update({ totalAmount: 888, menu: 'Edited after preview' });
    const requests = await Promise.all(
      [1, 2].map(() =>
        fetch(`${base}/send-invoice`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ previewId: preview.id, email: 'injected@example.com' }),
        })
      )
    );
    expect(requests.map((r) => r.status)).toEqual([202, 202]);
    const jobs = await db
      .collection('invoice_outbox')
      .where('emailPreviewId', '==', preview.id)
      .get();
    expect(jobs.size).toBe(1);
    await invoiceQueue.service.processQueue();
    expect(mail.send).toHaveBeenCalledTimes(1);
    const sent = mail.send.mock.calls[0][0] as any;
    expect(sent.to).toBe('recipient@example.com');
    expect(sent.subject).toBe(preview.subject);
    expect(sent.html).toBe(preview.html);
    expect(createHash('sha256').update(sent.attachments[0].content).digest('hex')).toBe(
      createHash('sha256').update(bytes).digest('hex')
    );
    expect((await readInvoiceEmailPreview(preview.id, 'feature-admin')).status).toBe('delivered');
  });
  it('detects attachment corruption and expired previews', async () => {
    const id = 'feature_expiry';
    await db
      .collection('orders')
      .doc(id)
      .set({ ...fixture(id), invoiceNo: 'RW FEATURE-EXPIRY' });
    const preview = await createInvoiceEmailPreview(
      { orderId: id, email: 'recipient@example.com' },
      'feature-admin'
    );
    await db
      .collection('invoice_email_preview_chunks')
      .doc(`${preview.id}_0`)
      .update({ chunk: Buffer.from('corrupt').toString('base64') });
    await expect(readInvoicePreviewPdf(preview.id, 'feature-admin')).rejects.toThrow(/integrity/);
    await db
      .collection('invoice_email_previews')
      .doc(preview.id)
      .update({ expiresAt: Date.now() - 1 });
    await expect(readInvoiceEmailPreview(preview.id, 'feature-admin')).rejects.toThrow(/expired/);
  });

  it('sends a reviewed invoice to finance with a copy, and refuses a copy that is not one address', async () => {
    const id = 'feature_email_finance';
    await db.collection('orders').doc(id).set({ ...fixture(id), invoiceNo: 'RW268765', financeEmail: 'kewangan@example.com' });
    const prepare = (body: Record<string, unknown>) => fetch(`${base}/admin/invoice-email-preview`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ orderId: id, email: 'kewangan@example.com', lang: 'bm', ...body }),
    });
    for (const cc of ['a@b.com,c@d.com', 'a@b.com\r\nBcc: c@d.com', ['a@b.com']])
      expect((await prepare({ cc })).status).toBe(400);
    const same = await (await prepare({ cc: 'Kewangan@example.com' })).json();
    expect(same.preview.cc).toBe('');
    const { preview } = await (await prepare({ cc: 'contoh@example.com' })).json();
    expect(preview).toMatchObject({ email: 'kewangan@example.com', cc: 'contoh@example.com' });
    mail.send.mockClear();
    expect((await fetch(`${base}/send-invoice`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ previewId: preview.id }),
    })).status).toBe(202);
    await invoiceQueue.service.processQueue();
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect((mail.send.mock.calls as unknown[][])[0][0]).toMatchObject({ to: 'kewangan@example.com', cc: 'contoh@example.com' });
  }, 30_000);
  it('supports RWxxxxx in standard mode and enforces strict PETRONAS collector validation & multi-PDF ordering', async () => {
    const collectorOrderId = 'feature_petronas_collector';
    await db
      .collection('orders')
      .doc(collectorOrderId)
      .set({
        ...fixture(collectorOrderId),
        to: 'PETROLIAM NASIONAL BERHAD (PETRONAS)',
        companyCode: '9999', // must re-verify from entity -> 0003
        invoiceNo: 'RW260042',
      });

    // Standard mode accepts sequential RWxxxxx invoice numbers
    const stdRes = await fetch(`${base}/admin/invoice-email-preview`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        orderId: collectorOrderId,
        email: 'customer@petronas.com',
        lang: 'en',
        submissionMode: 'standard',
      }),
    });
    expect(stdRes.status).toBe(200);

    // Collector mode rejects unchecked collectorEligible
    await expect(
      createInvoiceEmailPreview(
        {
          orderId: collectorOrderId,
          email: 'collector@petronas.com',
          submissionMode: 'petronas_collector',
          collectorEligible: false,
        },
        'feature-admin'
      )
    ).rejects.toThrow(/SMART by GEP/);

    // Collector mode rejects non-PDF / ZIP attachments
    await expect(
      createInvoiceEmailPreview(
        {
          orderId: collectorOrderId,
          email: 'collector@petronas.com',
          submissionMode: 'petronas_collector',
          collectorEligible: true,
          supportingFiles: [
            {
              filename: 'archive.zip',
              contentBase64: Buffer.from('%PDF-1.4 dummy').toString('base64'),
            },
          ],
        },
        'feature-admin'
      )
    ).rejects.toThrow(/Only \.pdf/i);

    await expect(
      createInvoiceEmailPreview(
        {
          orderId: collectorOrderId,
          email: 'collector@petronas.com',
          submissionMode: 'petronas_collector',
          collectorEligible: true,
          supportingFiles: [
            {
              filename: 'fake.pdf',
              contentBase64: Buffer.from('PK\x03\x04not-a-pdf').toString('base64'),
            },
          ],
        },
        'feature-admin'
      )
    ).rejects.toThrow(/%PDF-/);

    // Collector mode rejects consolidated invoice batch or RW YYYY-xxxxx invoice numbers
    const legacyId = 'feature_petronas_legacy_no';
    await db
      .collection('orders')
      .doc(legacyId)
      .set({
        ...fixture(legacyId),
        to: 'PETROLIAM NASIONAL BERHAD (PETRONAS)',
        invoiceNo: 'RW 2026-00001',
      });
    await expect(
      createInvoiceEmailPreview(
        {
          orderId: legacyId,
          email: 'collector@petronas.com',
          submissionMode: 'petronas_collector',
          collectorEligible: true,
        },
        'feature-admin'
      )
    ).rejects.toThrow(/RWyyxxxx/);

    // Collector mode rejects non-PETRONAS organization even with stale companyCode
    const nonPetronasId = 'feature_non_petronas';
    await db
      .collection('orders')
      .doc(nonPetronasId)
      .set({
        ...fixture(nonPetronasId),
        to: 'Putrajaya Holdings Sdn Bhd',
        companyCode: '0003',
        invoiceNo: 'RW260043',
      });
    await expect(
      createInvoiceEmailPreview(
        {
          orderId: nonPetronasId,
          email: 'collector@petronas.com',
          submissionMode: 'petronas_collector',
          collectorEligible: true,
        },
        'feature-admin'
      )
    ).rejects.toThrow(/4-digit PETRONAS company code/i);

    // Valid collector submission creates exact subject & ordered attachments
    mail.send.mockClear();
    const support1 = Buffer.from('%PDF-1.4\n%Supporting DO 1\n%%EOF');
    const support2 = Buffer.from('%PDF-1.4\n%Supporting PO 2\n%%EOF');
    const previewRes = await fetch(`${base}/admin/invoice-email-preview`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        orderId: collectorOrderId,
        email: 'collector@petronas.com',
        lang: 'en',
        submissionMode: 'petronas_collector',
        collectorEligible: true,
        supportingFiles: [
          { filename: 'DO_Signed.pdf', contentBase64: support1.toString('base64') },
          { filename: 'PO_Reference.pdf', contentBase64: support2.toString('base64') },
        ],
      }),
    });
    expect(previewRes.status).toBe(200);
    const previewJson = await previewRes.json();
    expect(previewJson.preview.subject).toBe('0001 RW260042');
    expect(previewJson.preview.companyCode).toBe('0001');
    expect(previewJson.preview.attachments.map((a: any) => a.filename)).toEqual([
      'Invoice_RW260042.pdf',
      'DO_Signed.pdf',
      'PO_Reference.pdf',
    ]);

    const sendRes = await fetch(`${base}/send-invoice`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ previewId: previewJson.preview.id }),
    });
    expect(sendRes.status).toBe(202);
    await invoiceQueue.service.processQueue();

    expect(mail.send).toHaveBeenCalledTimes(1);
    const sentMail = mail.send.mock.calls[0][0] as any;
    expect(sentMail.subject).toBe('0001 RW260042');
    expect(sentMail.attachments.map((a: any) => a.filename)).toEqual([
      'Invoice_RW260042.pdf',
      'DO_Signed.pdf',
      'PO_Reference.pdf',
    ]);
    expect(Buffer.compare(sentMail.attachments[1].content, support1)).toBe(0);
    expect(Buffer.compare(sentMail.attachments[2].content, support2)).toBe(0);

    const updatedOrder = (await db.collection('orders').doc(collectorOrderId).get()).data();
    expect(updatedOrder?.collectorSubmittedAt).toBeTruthy();
  });
});

it('refuses a price from a screen that is behind, and accepts the same price pressed again', async () => {
  const ref = db.collection('orders').doc('two_admins');
  await ref.set({ ...fixture(ref.id), status: 'approved', totalAmount: 0 });
  const bill = (price: number, total: number, expectedTotalAmount?: number) =>
    commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: price }, totalAmount: total }, { expectedTotalAmount });
  expect(await bill(10, 250, 0)).not.toHaveProperty('error');
  // The other admin still sees the unpriced order.
  expect(await bill(12, 300, 0)).toMatchObject({ code: 'PRICE_CHANGED', httpStatus: 409 });
  expect((await ref.get()).data()!.totalAmount).toBe(250);
  // No answer came, so the first admin presses again.
  expect(await bill(10, 250, 0)).not.toHaveProperty('error');
  // A correction by someone who sees the current price, and one from an older app.
  expect(await bill(11, 275, 250)).not.toHaveProperty('error');
  expect(await bill(12, 300)).not.toHaveProperty('error');
  expect((await ref.get()).data()!.totalAmount).toBe(300);
}, 30_000);

it('retains individual issued bytes across edits and keeps correction revisions', async () => {
  const ref = db.collection('orders').doc('evidence_individual');
  await ref.set({ ...fixture(ref.id), status: 'approved', invoiceNo: 'RW268765', officialInvoiceNo: 'RW268765' });
  const first = await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 252.5 });
  expect(first).not.toHaveProperty('error');
  const issued = (await ref.get()).data()!;
  const bytes = await generateServerInvoicePdf(issued, true, 'invoice');
  await ref.update({ menu: 'Edited later' });
  expect(Buffer.compare(await generateServerInvoicePdf((await ref.get()).data()!, true, 'invoice'), bytes)).toBe(0);
  const correction = await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 12 }, totalAmount: 300 });
  expect(correction).not.toHaveProperty('error');
  const corrected = (await ref.get()).data()!;
  expect(corrected.invoiceDocumentId).not.toBe(issued.invoiceDocumentId);
  expect(Buffer.compare(await readIssuedDocument(issued.invoiceDocumentId, 'RW268765'), bytes)).toBe(0);
  const metadata = (await db.collection('invoice_documents').doc(corrected.invoiceDocumentId).get()).data()!;
  expect(metadata.previousDocumentId).toBe(issued.invoiceDocumentId);
  expect(metadata.totalCents).toBe(30000);
  const url = `${base}/admin/invoice/${ref.id}/revisions`;
  expect((await fetch(url)).status).toBe(401);
  const list = await fetch(url, { headers: headers() });
  expect(list.status).toBe(200);
  const history = await list.json();
  expect(history.revisions.map((revision: { id: string }) => revision.id)).toEqual([corrected.invoiceDocumentId, issued.invoiceDocumentId]);
  expect(history.revisions[1].totalCents).toBe(25250);
  expect(history.revisions[1]).not.toHaveProperty('snapshot');
  const archived = await fetch(`${url}/${issued.invoiceDocumentId}/pdf`, { headers: headers() });
  expect(archived.status).toBe(200);
  expect(Buffer.compare(Buffer.from(await archived.arrayBuffer()), bytes)).toBe(0);
  expect((await fetch(`${url}/00000000-0000-0000-0000-000000000000/pdf`, { headers: headers() })).status).toBe(404);
  await db.collection('invoice_documents').doc(issued.invoiceDocumentId).update({ orderIds: ['different-order'] });
  expect((await fetch(url, { headers: headers() })).status).toBe(503);
}, 30_000);

it('bills to the finance office of the order with a copy to the customer', async () => {
  const ref = db.collection('orders').doc('finance_web_automatic');
  await ref.set({ ...fixture(ref.id), status: 'approved', invoiceNo: 'QT 268766', financeEmail: 'kewangan@example.com' });
  expect(await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 252.5 }, { autoQueueInvoice: true })).not.toHaveProperty('error');
  const jobs = await db.collection('invoice_outbox').where('orderId', '==', ref.id).get();
  expect(jobs.docs.map((doc) => doc.data())).toMatchObject([{ recipientEmail: 'kewangan@example.com', ccEmail: 'contoh@example.com' }]);
}, 30_000);
it('queues one exact archived PDF on first web billing but not on correction or replay', async () => {
  const ref = db.collection('orders').doc('evidence_web_automatic');
  await ref.set({ ...fixture(ref.id), status: 'approved', invoiceNo: 'RW268764', officialInvoiceNo: 'RW268764' });
  const initial = { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 252.5 };
  expect(await commitAdminOrderMutation(ref, initial, { autoQueueInvoice: true, actor: 'feature-admin' })).not.toHaveProperty('error');
  const order = (await ref.get()).data()!;
  expect(order.invoiceDeliveryStatus).toBe('queued');
  const jobs = () => db.collection('invoice_outbox').where('orderId', '==', ref.id).get();
  expect((await jobs()).size).toBe(1);
  expect((await jobs()).docs[0].data().orderForPdf.invoiceDocumentId).toBe(order.invoiceDocumentId);
  expect((await db.collection('invoice_documents').doc(order.invoiceDocumentId).get()).data()?.actor).toBe('feature-admin');
  expect(await commitAdminOrderMutation(ref, initial, { autoQueueInvoice: true })).not.toHaveProperty('error');
  expect(await commitAdminOrderMutation(ref, { ...initial, prices: { lunch: 12 }, totalAmount: 300 }, { autoQueueInvoice: true })).not.toHaveProperty('error');
  expect((await jobs()).size).toBe(1);
}, 30_000);

describe('Expired preview cleanup', () => {
  it('resumes interrupted cleanup and preserves queued, uncertain, and unrelated evidence', async () => {
    const previews = db.collection('invoice_email_previews');
    const chunks = db.collection('invoice_email_preview_chunks');
    const expiresAt = Date.now() - 1000;
    const interrupted = previews.doc('cleanup-interrupted');
    const queued = previews.doc('cleanup-queued');
    const uncertain = previews.doc('cleanup-uncertain');
    const malformed = previews.doc('cleanup-malformed');
    await interrupted.set({ expiresAt, status: 'cleanup_pending', chunkCount: 2 });
    await queued.set({ expiresAt, status: 'queued', chunkCount: 1 });
    await uncertain.set({ expiresAt, status: 'delivery_uncertain', chunkCount: 1 });
    await malformed.set({
      expiresAt, status: 'draft', attachmentsMeta: [{ chunkPrefix: uncertain.id, chunkCount: 1 }],
    });
    const lastInterruptedChunk = chunks.doc(`${interrupted.id}_1`);
    const queuedChunk = chunks.doc(`${queued.id}_0`);
    const uncertainChunk = chunks.doc(`${uncertain.id}_0`);
    await lastInterruptedChunk.set({ chunk: 'synthetic' });
    await queuedChunk.set({ chunk: 'synthetic' });
    await uncertainChunk.set({ chunk: 'synthetic' });

    expect(await cleanExpiredInvoicePreviews()).toEqual({ previews: 1, chunkReferences: 2 });
    expect((await interrupted.get()).exists).toBe(true);
    expect((await lastInterruptedChunk.get()).exists).toBe(true);

    await cleanExpiredInvoicePreviews({ dryRun: false });
    expect(await cleanExpiredInvoicePreviews({ dryRun: false })).toEqual({ previews: 0, chunkReferences: 0 });
    expect((await interrupted.get()).exists).toBe(false);
    expect((await lastInterruptedChunk.get()).exists).toBe(false);
    for (const ref of [queued, uncertain, malformed, queuedChunk, uncertainChunk]) {
      expect((await ref.get()).exists).toBe(true);
    }
  });
});

it('takes a new RW number only when individual billing succeeds', async () => {
  const ref = db.collection('orders').doc('numbering_rejected_bill');
  await ref.set({ ...fixture(ref.id), status: 'approved', invoiceNo: 'QT 900001' });
  const before = await generateSequentialIndividualInvoiceNo();
  const rejected = await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 1 });
  expect(rejected).toHaveProperty('error');
  expect((await ref.get()).data()?.invoiceNo).toBe('QT 900001');
  const billed = await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 252.5 }, { autoQueueInvoice: true, actor: 'feature-admin' });
  expect(billed).not.toHaveProperty('error');
  const order = (await ref.get()).data()!;
  // The rejected attempt used no number: the bill gets the very next one.
  expect(Number(order.invoiceNo.slice(2))).toBe(Number(before.slice(2)) + 1);
  expect(order.officialInvoiceNo).toBe(order.invoiceNo);
  expect(order.invoiceDeliveryStatus).toBe('queued');
  expect((await db.collection('invoice_numbers').doc(order.invoiceNo).get()).exists).toBe(true);
}, 30_000);

it('shows the outcome of an admin email send on the order itself', async () => {
  const id = 'feature_email_outcome';
  const ref = db.collection('orders').doc(id);
  await ref.set({ ...fixture(id), invoiceNo: 'RW FEATURE-OUTCOME', invoiceDeliveryStatus: 'failed', invoiceDeliveryError: 'old failure' });
  const send = async () => {
    const created = await fetch(`${base}/admin/invoice-email-preview`, {
      method: 'POST', headers: headers(),
      body: JSON.stringify({ orderId: id, email: 'recipient@example.com', lang: 'bm' }),
    });
    const { preview } = await created.json();
    const sent = await fetch(`${base}/send-invoice`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ previewId: preview.id }),
    });
    expect(sent.status).toBe(202);
  };
  mail.send.mockClear();
  await send();
  expect((await ref.get()).data()).toMatchObject({ invoiceDeliveryStatus: 'queued', invoiceDeliveryError: null });
  await invoiceQueue.service.processQueue();
  expect((await ref.get()).data()).toMatchObject({ invoiceDeliveryStatus: 'delivered', invoiceDeliveryError: null });

  mail.send.mockRejectedValueOnce(Object.assign(new Error('550 5.1.1 mailbox unavailable'), { responseCode: 550, command: 'RCPT TO' }));
  await send();
  await invoiceQueue.service.processQueue();
  const failed = (await ref.get()).data()!;
  expect(failed.invoiceDeliveryStatus).toBe('failed');
  expect(failed.invoiceDeliveryError).toMatch(/550/);
}, 30_000);

describe('Issued invoice integrity', () => {
  it('refuses to reprice an issued invoice that is already paid', async () => {
    const ref = db.collection('orders').doc('integrity_paid');
    await ref.set({ ...fixture(ref.id), status: 'approved', invoiceNo: 'QT 900101' });
    expect(await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 252.5 })).not.toHaveProperty('error');
    await ref.update({ paymentStatus: 'paid' });
    const before = (await ref.get()).data()!;
    const repriced = await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 12 }, totalAmount: 300 });
    expect(repriced).toMatchObject({ httpStatus: 409 });
    const after = (await ref.get()).data()!;
    expect(after.totalAmount).toBe(252.5);
    expect(after.invoiceDocumentId).toBe(before.invoiceDocumentId);
  }, 30_000);

  it('flags a corrected invoice the customer already received, and only when the total changed', async () => {
    const ref = db.collection('orders').doc('integrity_revised');
    await ref.set({ ...fixture(ref.id), status: 'approved', invoiceNo: 'QT 900102' });
    expect(await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 252.5 })).not.toHaveProperty('error');
    await ref.update({ invoiceDeliveryStatus: 'delivered' });
    // Same total re-saved: nothing for the customer to correct.
    expect(await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 252.5 })).not.toHaveProperty('error');
    expect((await ref.get()).data()?.invoiceDeliveryStatus).toBe('delivered');
    const before = (await ref.get()).data()!;
    expect(await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 12 }, totalAmount: 300 })).not.toHaveProperty('error');
    const after = (await ref.get()).data()!;
    expect(after).toMatchObject({ invoiceDeliveryStatus: 'revised', totalAmount: 300, invoiceNo: before.invoiceNo });
    expect(typeof after.invoiceRevisedAt).toBe('string');
  }, 30_000);

  it('never accepts an invoice number from the client', async () => {
    const ref = db.collection('orders').doc('integrity_client_number');
    await ref.set({ ...fixture(ref.id), status: 'pending', invoiceNo: 'QT 900103' });
    const forged = await commitAdminOrderMutation(ref, { status: 'approved', invoiceNo: 'RW 900103' });
    expect(forged).toMatchObject({ httpStatus: 400 });
    expect((await ref.get()).data()?.invoiceNo).toBe('QT 900103');
  });

  it('records who cancelled an order that has its own issued invoice and keeps its number', async () => {
    const ref = db.collection('orders').doc('integrity_cancelled');
    await ref.set({ ...fixture(ref.id), status: 'approved', invoiceNo: 'QT 900104' });
    expect(await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10.1 }, totalAmount: 252.5 })).not.toHaveProperty('error');
    const issuedNo = (await ref.get()).data()!.invoiceNo;
    expect(await commitAdminOrderMutation(ref, { status: 'cancelled' }, { actor: 'feature-admin' })).not.toHaveProperty('error');
    const cancelled = (await ref.get()).data()!;
    expect(cancelled).toMatchObject({ status: 'cancelled', invoiceNo: issuedNo, invoiceCancelledBy: 'feature-admin' });
    expect(typeof cancelled.invoiceCancelledAt).toBe('string');
  }, 30_000);

  it('keeps an approved order billable: no rider status before an invoice', async () => {
    const ref = db.collection('orders').doc('integrity_rider_before_bill');
    await ref.set({ ...fixture(ref.id), status: 'approved', invoiceNo: 'QT 900105' });
    for (const status of ['in_transit', 'delivered']) {
      expect(await commitAdminOrderMutation(ref, { status })).toMatchObject({ httpStatus: 400 });
    }
    expect((await ref.get()).data()?.status).toBe('approved');
  });
});
