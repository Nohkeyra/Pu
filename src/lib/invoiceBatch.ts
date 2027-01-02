import { SAVED_COMPANIES } from '../constants/companies';
import { mealGuestCount, mealPaxSummary, verifyRecordedOrderPricing } from './orderCharges';
import { INVOICED_STATUSES } from './orderStatus';
/** Persisted layout for newly issued official invoices, never inferred from serial or date. */
export const CURRENT_INVOICE_LAYOUT = 4 as const;
export interface InvoiceRecord {
  id?: string;
  to?: string;
  name?: string;
  email?: string;
  billingAddress?: string;
  contact?: string;
  date?: string | Date;
  eventDate?: string | Date;
  dateTime?: string;
  quantity?: number;
  guests?: number;
  pax?: number;
  /** Pax of each meal, kept only when the meals differ ("5 / 10 / 8" in the Pax cell). */
  paxByMeal?: Record<string, number>;
  menu?: string;
  notes?: string;
  meals?: string[];
  prices?: Record<string, number>;
  preparationType?: string;
  delivery?: unknown;
  deliveryCharge?: number;
  serviceChargeRate?: number;
  serviceChargeAmount?: number;
  totalAmount?: number;
}
export interface InvoiceRecipient {
  company: string;
  address: string;
  email: string;
}
export interface InvoicePage {
  invoiceNo: string;
  orderIds: string[];
  totalCents: number;
}
export interface InvoiceBatch {
  invoiceNo: string;
  orders: InvoiceRecord[];
  pages: InvoicePage[];
  recipient: InvoiceRecipient;
  includeNotes: boolean;
  lang: 'bm' | 'en';
  issuedAt: string;
  layoutVersion: 4;
}
export const invoiceText = (v: unknown): string =>
  typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
export const invoiceMatchText = (v: unknown): string =>
  invoiceText(v).normalize('NFKC').toLowerCase();
export function invoiceBillingAddress(order: InvoiceRecord): string {
  if (invoiceText(order.billingAddress)) return invoiceText(order.billingAddress);
  const known = SAVED_COMPANIES.find((v) => invoiceMatchText(v) === invoiceMatchText(order.to));
  return known?.includes(',') ? known.slice(known.indexOf(',') + 1).trim() : '';
}
export function invoiceRecipient(order: InvoiceRecord, address = ''): InvoiceRecipient {
  return {
    company:
      invoiceText(order.to) === 'Majlis Persendirian'
        ? invoiceText(order.name)
        : invoiceText(order.to),
    address: invoiceBillingAddress(order) || invoiceText(address),
    email: invoiceText(order.email).toLowerCase(),
  };
}
export function validateInvoiceGroup(orders: InvoiceRecord[], address = ''): InvoiceRecipient {
  if (!orders.length) throw new Error('Pilih tempahan / Select orders.');
  const recipient = invoiceRecipient(orders[0], address);
  if (
    !recipient.company ||
    !recipient.address ||
    recipient.address.length > 1000 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email)
  )
    throw new Error(
      'Syarikat, alamat bil dan emel sah diperlukan / Company, billing address and valid email required.'
    );
  const key = (r: InvoiceRecipient) =>
    [r.company, r.address, r.email].map(invoiceMatchText).join('\u0000');
  if (orders.some((order) => key(invoiceRecipient(order, address)) !== key(recipient)))
    throw new Error(
      'Pelanggan, alamat bil dan emel mesti sama / Customer, billing address and email must match.'
    );
  // Consolidation is restricted to the same named person in charge.
  const pic = invoiceMatchText(orders[0].name);
  if (!pic || orders.some((order) => invoiceMatchText(order.name) !== pic))
    throw new Error(
      'Nama PIC diperlukan dan mesti sama / PIC name is required and must match.'
    );
  return recipient;
}
/** A reserved RW number alone is not issuance evidence. Preserve legacy billed
 * documents without requiring newly introduced fields on historical records. */
export function hasIssuedInvoice(order: {
  invoiceNo?: unknown; officialInvoiceNo?: unknown; invoiceBatchNo?: unknown;
  consolidatedInvoiceNo?: unknown; totalAmount?: unknown; status?: unknown; billedAt?: unknown;
}): boolean {
  if (invoiceText(order.invoiceBatchNo)) return true;
  // Older clients may retain consolidatedInvoiceNo as the page reference; do not
  // treat it alone as a batch identifier without a valid individual record.
  const number = invoiceText(order.officialInvoiceNo) || invoiceText(order.invoiceNo);
  const total = order.totalAmount;
  return /^RW(?:\d{6}$|[ _-].+)/i.test(number) &&
    typeof total === 'number' && Number.isFinite(total) && total > 0 &&
    (INVOICED_STATUSES.has(invoiceMatchText(order.status)) || invoiceMatchText(order.status) === 'dibilkan' ||
      Boolean(order.billedAt));
}

/** The RW number of the invoice actually issued for this order, read from the
 * stored order the same way the invoice PDF reads it: the consolidated page
 * number for an order on a saved consolidated invoice, otherwise its own
 * individual number. Empty when no invoice has been issued; never invented. */
/**
 * The invoice number stored on an order, with no check that it was issued: an order on a
 * consolidated invoice uses its RW page number (consolidatedInvoiceNo), others their own.
 * Every place that shows or names an invoice (WhatsApp message, PDF file name) reads this,
 * so the two can never disagree. Nothing is allocated or renumbered here.
 */
export function storedInvoiceNumber(order: {
  invoiceNo?: unknown; officialInvoiceNo?: unknown; invoiceBatchNo?: unknown; consolidatedInvoiceNo?: unknown;
}): string {
  if (invoiceText(order.invoiceBatchNo))
    return invoiceText(order.consolidatedInvoiceNo) || invoiceText(order.invoiceBatchNo);
  return invoiceText(order.officialInvoiceNo) || invoiceText(order.invoiceNo);
}

export function issuedInvoiceNumber(order: {
  invoiceNo?: unknown; officialInvoiceNo?: unknown; invoiceBatchNo?: unknown;
  consolidatedInvoiceNo?: unknown; totalAmount?: unknown; status?: unknown; billedAt?: unknown;
}): string {
  return hasIssuedInvoice(order) ? storedInvoiceNumber(order) : '';
}

export function invoiceAmountCents(order: InvoiceRecord): number {
  if (
    order.totalAmount == null ||
    !Number.isFinite(Number(order.totalAmount)) ||
    Number(order.totalAmount) < 0 ||
    Number(order.totalAmount) > 100000000
  )
    throw new Error('Jumlah pesanan belum sah / Invalid order amount.');
  return Math.round(Number(order.totalAmount) * 100);
}
export function invoiceDate(value: unknown): string {
  const raw = value instanceof Date ? value.toISOString() : typeof value === 'string' ? value : '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : raw || '-';
}
function snapshotPaxByMeal(order: InvoiceRecord): Pick<InvoiceRecord, 'paxByMeal'> {
  if (!mealPaxSummary(order)) return {};
  const meals = (order.meals || []).filter((meal) => typeof meal === 'string');
  return { paxByMeal: Object.fromEntries(meals.map((meal) => [meal, mealGuestCount(order, meal)!])) };
}

export function invoiceSnapshot(order: InvoiceRecord): InvoiceRecord {
  return {
    id: invoiceText(order.id),
    to: invoiceText(order.to),
    name: invoiceText(order.name),
    email: invoiceText(order.email),
    contact: invoiceText(order.contact),
    billingAddress: invoiceBillingAddress(order),
    date: (order.eventDate instanceof Date
      ? order.eventDate.toISOString()
      : order.date instanceof Date
        ? order.date.toISOString()
        : invoiceText(order.eventDate || order.date || order.dateTime)
    ).slice(0, 10),
    quantity: Number(order.quantity ?? order.guests ?? order.pax) || 0,
    menu: invoiceText(order.menu) || 'Set Box',
    notes: invoiceText(order.notes),
    meals: Array.isArray(order.meals) ? order.meals.filter((v) => typeof v === 'string') : [],
    prices: Object.fromEntries(
      Object.entries(order.prices || {})
        .filter(([, v]) => Number.isFinite(Number(v)))
        .map(([k, v]) => [k, Number(v)])
    ),
    ...snapshotPaxByMeal(order),
    ...(order.deliveryCharge !== undefined ? { deliveryCharge: order.deliveryCharge } : {}),
    ...(order.serviceChargeRate !== undefined ? { serviceChargeRate: order.serviceChargeRate } : {}),
    ...(order.serviceChargeAmount !== undefined ? { serviceChargeAmount: order.serviceChargeAmount } : {}),
    totalAmount: invoiceAmountCents(order) / 100,
  };
}

/** Use identical normalization and stable ordering in review and server issuance. */
export function prepareInvoiceOrders(orders: InvoiceRecord[]): InvoiceRecord[] {
  return orders.map(order => {
    try {
      const pricing = verifyRecordedOrderPricing(order);
      return invoiceSnapshot({ ...order, prices: pricing.finalPrices, totalAmount: pricing.totalAmount });
    } catch (error) {
      throw new Error(`Order ${invoiceText(order.id) || invoiceText(order.name) || '(unknown)'}: ${error instanceof Error ? error.message : 'Invalid pricing'}`);
    }
  }).sort((a,b) => String(a.date).localeCompare(String(b.date)) || a.id!.localeCompare(b.id!));
}
