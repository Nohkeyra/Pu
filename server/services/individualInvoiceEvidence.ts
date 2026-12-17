import { createHash } from 'node:crypto';
import { generateServerInvoicePdf, getBankDetails } from './serverPdfService.js';
import { prepareIssuedDocument } from './invoiceDocuments.js';

const fields = ['approvedAt','attn','billedAt','billingAddress','company','companyCode','contact','contactName','contactNumber','customerEmail','customerName','date','dateTime','deliveryCharge','department','dishes','division','email','eventDate','guests','invoiceNo','issuedAt','lang','location','meals','menu','menuByMeal','name','notes','officialInvoiceNo','pax','paxByMeal','phone','picEmail','picName','picPhone','pocEmail','pocName','pocPhone','preparationType','prices','quantity','quoteNo','serviceChargeAmount','serviceChargeRate','to','totalAmount'] as const;

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)]));
  return value;
}

export async function prepareIndividualEvidence(order: Record<string, any>, actor?: string) {
  const snapshot = Object.fromEntries(fields.filter(key => order[key] !== undefined).map(key => [key, order[key]]));
  const bank = getBankDetails();
  const fingerprint = createHash('sha256').update(JSON.stringify(stable({ snapshot, bank }))).digest('hex');
  if (order.invoiceDocumentId && fingerprint === order.invoiceDocumentFingerprint) return null;
  const bytes = await generateServerInvoicePdf({ ...snapshot, id: order.id, status: 'billed' }, true, 'invoice');
  return {
    document: prepareIssuedDocument(bytes, {
      kind: 'individual', invoiceNo: String(order.invoiceNo || order.officialInvoiceNo),
      orderIds: [order.id], snapshot, bank, currency: 'MYR', layoutVersion: 4,
      totalCents: Math.round(Number(order.totalAmount) * 100), issuedAt: new Date().toISOString(),
      previousDocumentId: order.invoiceDocumentId || null, fingerprint, actor: actor || null,
    }),
    fingerprint,
  };
}
