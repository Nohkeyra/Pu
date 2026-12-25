import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const mail = vi.hoisted(() => ({ send: vi.fn(async () => ({ messageId: 'local-test-only' })) }));
vi.mock('../emailService.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../emailService.js')>()),
  createBrevoTransporter: () => ({ sendMail: mail.send }),
}));
import { getFirestore } from '../firebaseAdmin';
import { invoiceQueue } from '../services/invoiceQueue';
import { commitAdminOrderMutation } from '../services/orderMutations';
import { executeMcpTool } from './tools';

const db = getFirestore();
const writer = { clientId: 'test-client', scopes: ['wawasan'] };
const text = (outcome: Awaited<ReturnType<typeof executeMcpTool>>) =>
  JSON.stringify((outcome as { content?: unknown }).content ?? outcome);

beforeAll(() => invoiceQueue.service.stopBackgroundWorker());
afterAll(() => invoiceQueue.service.stopBackgroundWorker());

describe('MCP send_invoice_email', () => {
  const seed = async (id: string, extra: Record<string, unknown> = {}) => {
    const ref = db.collection('orders').doc(id);
    await ref.set({
      to: 'Agensi Ujian', name: 'Contoh', email: 'pelanggan@example.com', date: '2026-11-01', quantity: 25,
      meals: ['lunch'], status: 'approved', invoiceNo: 'QT 910001', menu: 'Nasi', billingAddress: 'Putrajaya', ...extra,
    });
    expect(await commitAdminOrderMutation(ref, { status: 'billed', prices: { lunch: 10 }, totalAmount: 250 })).not.toHaveProperty('error');
    return ref;
  };

  it('queues the issued invoice to the order email through the outbox, with who asked', async () => {
    const ref = await seed('mcp_send_outbox');
    mail.send.mockClear();
    const outcome = await executeMcpTool('send_invoice_email', { orderId: ref.id }, writer);
    expect(text(outcome)).toContain('queuedFor');
    expect(mail.send).not.toHaveBeenCalled();
    const jobs = await db.collection('invoice_outbox').where('orderId', '==', ref.id).get();
    const resend = jobs.docs.map(doc => doc.data()).find(job => job.kind === 'resend');
    expect(resend).toMatchObject({ recipientEmail: 'pelanggan@example.com', requestedBy: 'mcp:test-client' });
    expect((await ref.get()).data()?.invoiceDeliveryStatus).toBe('queued');
  }, 30_000);

  it('sends to the finance email on the order with a copy, or to the one of the two that is named', async () => {
    const ref = await seed('mcp_send_finance', { financeEmail: 'kewangan@example.com' });
    const resends = async () => (await db.collection('invoice_outbox').where('orderId', '==', ref.id).get())
      .docs.map((doc) => doc.data()).filter((job) => job.kind === 'resend');
    expect(text(await executeMcpTool('send_invoice_email', { orderId: ref.id }, writer))).toContain('copyTo');
    expect(await resends()).toMatchObject([{ recipientEmail: 'kewangan@example.com', ccEmail: 'pelanggan@example.com' }]);
    await executeMcpTool('send_invoice_email', { orderId: ref.id, email: 'pelanggan@example.com' }, writer);
    const named = (await resends()).find((job) => job.recipientEmail === 'pelanggan@example.com');
    expect(named).toBeDefined();
    expect(named).not.toHaveProperty('ccEmail');
  }, 30_000);

  it('refuses to send an invoice to an address that is not on the order', async () => {
    const ref = await seed('mcp_send_other_address');
    const before = (await db.collection('invoice_outbox').where('orderId', '==', ref.id).get()).size;
    const outcome = await executeMcpTool('send_invoice_email', { orderId: ref.id, email: 'orang.lain@example.com' }, writer);
    expect(text(outcome)).toMatch(/only to the email on the order/);
    expect((await db.collection('invoice_outbox').where('orderId', '==', ref.id).get()).size).toBe(before);
  }, 30_000);

  it('applies the admin panel status rules to connector status changes', async () => {
    const ref = db.collection('orders').doc('mcp_status_actor');
    await ref.set({ to: 'Agensi Ujian', email: 'pelanggan@example.com', status: 'pending', invoiceNo: 'QT 910003', quantity: 25, meals: ['lunch'] });
    const outcome = await executeMcpTool('update_order_status', { orderId: ref.id, status: 'in_transit' }, writer);
    expect(text(outcome)).toMatch(/Invalid status transition/);
  });
});
