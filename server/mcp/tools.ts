import { hasIssuedInvoice } from '../../src/lib/invoiceBatch.js';
import { calculateOrderPricing } from '../../src/lib/orderCharges.js';
import { z } from 'zod';
import { getFirestore } from '../firebaseAdmin.js';
import { createBrevoTransporter } from '../emailService.js';
import { generatePersistedConsolidatedInvoicePdf } from '../services/serverPdfService.js';
import { readInvoiceBatch } from '../services/consolidatedInvoices.js';
import { commitAdminOrderMutation } from '../services/orderMutations.js';
import { invoiceQueue } from '../services/invoiceQueue.js';
import { announceAdminStatusChange } from '../services/adminStatusEffects.js';
import { invoiceRecipients, type InvoiceRecipients } from '../../src/lib/invoiceRecipients.js';
import { toJSDate } from '../../src/lib/dateUtils.js';
import { getOrderEventDate, isOrderDateInRange, sortOrdersByCreatedAt } from '../../src/lib/orderTimestamp.js';
import { CLOSED_STATUSES, INVOICED_STATUSES, UNPRICED_STATUSES } from '../../src/lib/orderStatus.js';

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

type McpAuthInfo = {
  clientId?: string;
  scopes?: string[];
};

function jsonSafe(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  if (typeof value === 'object') {
    if (Array.isArray(value)) return value.map(jsonSafe);

    const v = value as any;
    let timestampLike = false;
    try {
      timestampLike = typeof v.toDate === 'function' || typeof v.seconds === 'number' || typeof v._seconds === 'number';
    } catch {
      return null;
    }

    if (timestampLike) {
      const date = toJSDate(value);
      return date ? date.toISOString() : null;
    }

    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, x]) => [k, jsonSafe(x)]));
  }
  return value;
}

function result(data: unknown): ToolResult {
  const safe = jsonSafe(data);
  return {
    content: [{ type: 'text', text: JSON.stringify(safe, null, 2) }],
    structuredContent: safe && typeof safe === 'object' && !Array.isArray(safe) ? safe as Record<string, unknown> : { result: safe },
  };
}

function errorResult(message: string): ToolResult {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: message }) }] };
}

/** Who made a change through the connector, for invoice evidence and resend audit. */
function mcpActor(authInfo?: McpAuthInfo): string {
  return `mcp:${authInfo?.clientId || 'unknown-client'}`;
}

function hasWriteAccess(authInfo?: McpAuthInfo): boolean {
  return Boolean(authInfo?.scopes?.includes('wawasan'));
}

const menuSchema = z.object({});
const orderIdField = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/, 'Invalid order ID format.');
const orderSchema = z.object({ orderId: orderIdField });
const listOrdersSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.string().min(1).max(50).optional(),
  limit: z.number().int().min(1).max(100).default(50),
});
const unbilledOrdersSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.number().int().min(1).max(100).default(50),
});
const salesSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
const calendarSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
const statusSchema = z.object({
  orderId: orderIdField,
  status: z.enum(['pending', 'approved', 'billed', 'in_transit', 'delivered', 'completed', 'cancel_requested', 'cancelled', 'rejected']),
});
const billSchema = z.object({
  orderId: orderIdField,
  prices: z.record(z.string().min(1).max(50), z.number().finite().positive().max(100000)),
  sendInvoiceEmail: z.boolean().default(true),
});
const sendInvoiceSchema = z.object({
  orderId: orderIdField,
  email: z.string().email().optional(),
});
const findOrdersSchema = z.object({
  query: z.string().min(1).max(200),
  limit: z.number().int().min(1).max(50).default(20),
});

export const MCP_TOOLS = [
  { name: 'get_menu', title: 'Get menu', description: 'Read the current Wawasan menu from Firestore.', inputSchema: menuSchema, readOnly: true },
  { name: 'get_order', title: 'Get order', description: 'Read one Wawasan order by Firestore document ID.', inputSchema: orderSchema, readOnly: true },
  { name: 'list_orders', title: 'List orders', description: 'List recent Wawasan orders, optionally filtered by event date and status.', inputSchema: listOrdersSchema, readOnly: true },
  { name: 'list_unbilled_orders', title: 'List unbilled orders', description: 'List active Wawasan orders that have not been billed yet. Useful for finding orders that still need pricing/invoicing.', inputSchema: unbilledOrdersSchema, readOnly: true },
  { name: 'find_orders', title: 'Find orders', description: 'Find recent orders by customer/company name, email, invoice number, phone, or Firestore order ID.', inputSchema: findOrdersSchema, readOnly: true },
  { name: 'get_sales_summary', title: 'Get sales summary', description: 'Calculate order count and MYR totals for an optional event-date range.', inputSchema: salesSchema, readOnly: true },
  { name: 'get_calendar_events', title: 'Get calendar events', description: 'List orders/events scheduled for a specific date in Asia/Kuala_Lumpur.', inputSchema: calendarSchema, readOnly: true },
  { name: 'update_order_status', title: 'Update order status', description: 'Admin action: change an order status using the same validated status-transition rules as the Wawasan admin panel.', inputSchema: statusSchema, readOnly: false },
  { name: 'bill_order', title: 'Bill order', description: 'Admin action: set meal pricing, calculate the total, generate the official invoice number, mark the order billed, and optionally queue the final invoice PDF email durably to the customer. Only call after the user explicitly asks to bill the order.', inputSchema: billSchema, readOnly: false },
  { name: 'send_invoice_email', title: 'Send invoice email', description: 'Admin action: queue the issued invoice PDF to be emailed to the finance email on the order with a copy to the customer, or to the customer when the order has no finance email. Sending to any other address is done from the admin panel.', inputSchema: sendInvoiceSchema, readOnly: false },
] as const;

async function getOrder(orderId: string) {
  const db = getFirestore();
  const snap = await db.collection('orders').doc(orderId).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() } as Record<string, any>;
}

function activeOrder(data: Record<string, any>): boolean {
  const status = String(data.status || 'pending').toLowerCase();
  return data.deletedByAdmin !== true && !CLOSED_STATUSES.has(status);
}

/**
 * The order's own invoice recipients. A requested address must be one of them, and then only
 * that one gets it; null when the request names any other address.
 */
function requestedRecipients(recipients: InvoiceRecipients, requested?: string): InvoiceRecipients | null {
  if (!requested) return recipients;
  return [recipients.to, recipients.cc].some((address) => address.toLowerCase() === requested) ? { to: requested, cc: '' } : null;
}

async function sendFinalInvoiceEmail(order: Record<string, any>, invoiceNo: string, totalAmount: number, pdfBuffer: Buffer, { to: email, cc }: InvoiceRecipients) {
  if (!email || !email.includes('@')) throw new Error('Order has no valid customer email.');
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) throw new Error('SMTP is not configured on the server.');

  const transporter = createBrevoTransporter();
  const senderEmail = process.env.SENDER_EMAIL || process.env.SMTP_USER;
  const lang = order.lang === 'en' ? 'en' : 'bm';
  const companyName = order.to || 'Pelanggan';

  await transporter.sendMail({
    from: `"Restoran Wawasan Pak Usop" <${senderEmail}>`,
    to: email,
    ...(cc ? { cc } : {}),
    subject: lang === 'bm'
      ? `[Restoran Wawasan] Invois Rasmi ${invoiceNo} - ${companyName}`
      : `[Restoran Wawasan] Official Invoice ${invoiceNo} - ${companyName}`,
    text: lang === 'bm'
      ? `Salam hormat,\n\nSila rujuk invois rasmi kami ${invoiceNo} yang dilampirkan bersama emel ini.\n\nJumlah: RM ${totalAmount.toFixed(2)}\n\nTerima kasih atas kepercayaan anda.\n\nRestoran Wawasan Pak Usop`
      : `Dear ${order.attn || companyName},\n\nPlease find our official invoice ${invoiceNo} attached to this email.\n\nTotal: RM ${totalAmount.toFixed(2)}\n\nThank you for your continued trust.\n\nRestoran Wawasan Pak Usop`,
    attachments: [{ filename: `Invoice_${invoiceNo}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }],
  });

  return email;
}

export async function executeMcpTool(name: string, rawArgs: unknown, authInfo?: McpAuthInfo): Promise<ToolResult> {
  try {
    if (!hasWriteAccess(authInfo) && ['update_order_status', 'bill_order', 'send_invoice_email'].includes(name)) {
      return errorResult('This action requires an authorized Wawasan MCP connection with write access. Reconnect the connector after updating its OAuth authorization.');
    }

    const db = getFirestore();

    switch (name) {
      case 'get_menu': {
        menuSchema.parse(rawArgs ?? {});
        const snap = await db.collection('menu').get();
        const items = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return result({ items, count: items.length });
      }
      case 'get_order': {
        const { orderId } = orderSchema.parse(rawArgs);
        const order = await getOrder(orderId);
        if (!order) return errorResult(`Order not found: ${orderId}`);
        return result(order);
      }
      case 'list_orders': {
        const args = listOrdersSchema.parse(rawArgs ?? {});
        const snap = await db.collection('orders').get();
        const orders = sortOrdersByCreatedAt(snap.docs.map(d => ({ id: d.id, ...d.data() } as Record<string, any>))
          .filter(order => order.deletedByAdmin !== true)
          .filter(order => !args.status || String(order.status || '') === args.status)
          .filter(order => !args.date || getOrderEventDate(order) === args.date), 'desc').slice(0, args.limit);
        return result({ orders, count: orders.length });
      }
      case 'list_unbilled_orders': {
        const args = unbilledOrdersSchema.parse(rawArgs ?? {});
        const snap = await db.collection('orders').get();
        const eligible = snap.docs.map(d => ({ id: d.id, ...d.data() } as Record<string, any>))
          .filter(activeOrder).filter(o => String(o.status || 'pending').toLowerCase() !== 'billed')
          .filter(o => (!args.from && !args.to) || isOrderDateInRange(o, args.from, args.to));
        eligible.sort((a, b) => {
          const ad = getOrderEventDate(a), bd = getOrderEventDate(b);
          if (!ad && !bd) return 0; if (!ad) return 1; if (!bd) return -1;
          return ad.localeCompare(bd);
        });
        const orders = eligible.slice(0, args.limit);
        return result({ orders, count: orders.length });
      }
      case 'find_orders': {
        const args = findOrdersSchema.parse(rawArgs);
        const needle = args.query.trim().toLowerCase();
        const snap = await db.collection('orders').get();
        const orders = sortOrdersByCreatedAt(snap.docs.map(d => ({ id: d.id, ...d.data() } as Record<string, any>))
          .filter(d => d.deletedByAdmin !== true)
          .filter(d => [d.id, d.invoiceNo, d.name, d.to, d.attn, d.email, d.customerEmail, d.financeEmail, d.contact, d.phone].some(v => String(v || '').toLowerCase().includes(needle))), 'desc').slice(0, args.limit);
        return result({ orders, count: orders.length });
      }
      case 'get_sales_summary': {
        const args = salesSchema.parse(rawArgs ?? {});
        const snap = await db.collection('orders').get();
        let totalAmount = 0, billedAmount = 0, paidAmount = 0, orderCount = 0;
        for (const doc of snap.docs) {
          const data = doc.data() as any;
          if (data.deletedByAdmin === true) continue;
          if ((args.from || args.to) && !isOrderDateInRange(data, args.from, args.to)) continue;
          orderCount++;
          const amount = Number(data.totalAmount ?? 0) || 0;
          totalAmount += amount;
          if (String(data.status || '').toLowerCase() === 'billed') billedAmount += amount;
          if (String(data.paymentStatus ?? '').toLowerCase() === 'paid') paidAmount += amount;
        }
        return result({ currency: 'MYR', from: args.from ?? null, to: args.to ?? null, orderCount, totalAmount, billedAmount, paidAmount, unpaidAmount: billedAmount - paidAmount });
      }
      case 'get_calendar_events': {
        const args = calendarSchema.parse(rawArgs ?? {});
        const date = args.date ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
        const snap = await db.collection('orders').get();
        const events = snap.docs.filter(d => d.data().deletedByAdmin !== true).map(d => ({ id: d.id, ...d.data() }))
          .filter(order => getOrderEventDate(order) === date);
        return result({ date, events, count: events.length });
      }
      case 'update_order_status': {
        const args = statusSchema.parse(rawArgs);
        const outcome = await commitAdminOrderMutation(db.collection('orders').doc(args.orderId), { status: args.status },
          { autoQueueInvoice: true, actor: mcpActor(authInfo) });
        if ('error' in outcome) return errorResult(outcome.error || 'Order mutation failed.');
        // Same customer notice and widget refresh as a status change in the admin panel.
        await announceAdminStatusChange(args.orderId, outcome.oldData, outcome.updates);
        return result({ success: true, orderId: args.orderId, previousStatus: outcome.oldData.status || 'pending',
          status: outcome.updates.status, invoiceNo: outcome.updates.invoiceNo || outcome.oldData.invoiceNo || null });
      }
      case 'bill_order': {
        const args = billSchema.parse(rawArgs);
        const orderRef = db.collection('orders').doc(args.orderId);
        const snap = await orderRef.get();
        if (!snap.exists) return errorResult(`Order not found: ${args.orderId}`);
        const order = snap.data()!;
        const pricing = calculateOrderPricing(order, args.prices);
        const outcome = await commitAdminOrderMutation(orderRef, {
          status: 'billed', prices: pricing.finalPrices, totalAmount: pricing.totalAmount,
        }, { requiredStatuses: [...UNPRICED_STATUSES], expectedQuantity: pricing.quantity,
          expectedMeals: order.meals || [], queueInvoice: args.sendInvoiceEmail, actor: mcpActor(authInfo) });
        if ('error' in outcome) return errorResult(outcome.error || 'Order mutation failed.');
        await announceAdminStatusChange(args.orderId, outcome.oldData, outcome.updates);
        return result({ success: true, orderId: args.orderId,
          invoiceNo: outcome.updates.invoiceNo || outcome.oldData.invoiceNo,
          status: 'billed', quantity: pricing.quantity, prices: pricing.finalPrices,
          totalAmount: pricing.totalAmount, invoiceEmailSent: false, invoiceEmailQueued: args.sendInvoiceEmail });
      }
      case 'send_invoice_email': {
        const args = sendInvoiceSchema.parse(rawArgs);
        const order = await getOrder(args.orderId);
        if (!order) return errorResult(`Order not found: ${args.orderId}`);
        if (!activeOrder(order)) return errorResult(`Order '${args.orderId}' is not active and cannot receive an invoice.`);
        if (!INVOICED_STATUSES.has(String(order.status))) return errorResult('A final billed invoice is required.');
        const invoiceNo = String(order.invoiceBatchNo || order.invoiceNo || '');
        if (!invoiceNo || !hasIssuedInvoice(order)) return errorResult('Order has no official invoice number. Bill the order first.');
        // An invoice goes only to the address already on the order (or its saved
        // consolidated invoice). Sending elsewhere is done from the admin panel, where
        // the admin reviews the email and the PDF first.
        const requested = args.email?.trim().toLowerCase();
        if (order.invoiceBatchNo) {
          const batch = await readInvoiceBatch(order.invoiceBatchNo);
          const pdfBuffer = await generatePersistedConsolidatedInvoicePdf(batch);
          const total = batch.pages?.reduce((sum:number,page:{totalCents:number})=>sum+page.totalCents/100,0)
            ?? batch.orders.reduce((sum:number,item:{totalAmount?:number})=>sum+Number(item.totalAmount||0),0);
          if (!Number.isFinite(total)) return errorResult('Saved batch total is invalid.');
          const recipients = requestedRecipients(invoiceRecipients({ email: batch.recipient?.email || order.email, financeEmail: order.financeEmail }), requested);
          if (!recipients) return errorResult('Invoices are sent only to the email on the order. Use the admin panel to send to another address.');
          const emailedTo = await sendFinalInvoiceEmail({...order,to:batch.recipient?.company||order.to,lang:batch.lang},invoiceNo,total,pdfBuffer,recipients);
          return result({success:true,orderId:args.orderId,invoiceNo,emailedTo,...(recipients.cc?{copyTo:recipients.cc}:{})});
        }
        const recipients = requestedRecipients(invoiceRecipients({ email: order.email || order.customerEmail, financeEmail: order.financeEmail }), requested);
        if (!recipients) return errorResult('Invoices are sent only to the email on the order. Use the admin panel to send to another address.');
        const { to: recipientEmail, cc: ccEmail } = recipients;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) return errorResult('Order has no valid customer email.');
        // Through the durable outbox: retried, audited as a resend with who asked, its
        // outcome shown on the order, and the PDF taken from the issued invoice evidence.
        const jobId = await invoiceQueue.service.enqueueResend({
          orderId: args.orderId, orderForPdf: { ...order, id: args.orderId }, invoiceNo, recipientEmail, ccEmail,
          totalAmount: Number(order.totalAmount || 0), companyName: order.to || order.company || 'Pelanggan',
          lang: order.lang === 'en' ? 'en' : 'bm',
        }, { requestedBy: mcpActor(authInfo), reason: 'Sent from the Claude connector (send_invoice_email)' });
        await db.collection('orders').doc(args.orderId).update({ invoiceDeliveryStatus: 'queued', invoiceDeliveryError: null });
        return result({ success: true, orderId: args.orderId, invoiceNo, queuedFor: recipientEmail, ...(ccEmail ? { copyTo: ccEmail } : {}), jobId });
      }
      default:
        return errorResult(`Unknown MCP tool: ${name}`);
    }
  } catch (err) {
    console.error('[MCP] Tool %s failed:', name, err);
    return errorResult(err instanceof Error ? err.message : String(err));
  }
}
