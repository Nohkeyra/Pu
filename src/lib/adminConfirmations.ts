import { hasIndividualInvoice, type BillingMode } from './billingMode';
import { malaysiaDate } from './otwSession';
import { getOrderEventDate } from './orderTimestamp';
import { formatDateDisplay } from './utils';
import { invoiceRecipients } from './invoiceRecipients';
import type { Order } from '@/types';

/** One question before a step that the customer sees or that uses up an invoice number. */
export interface AdminConfirmation {
  title: string;
  message: string;
  okButtonTitle: string;
  cancelButtonTitle: string;
}

type Language = 'en' | 'bm';
const question = (language: Language, title: string, message: string): AdminConfirmation => ({
  title,
  message,
  okButtonTitle: language === 'bm' ? 'Sahkan' : 'Confirm',
  cancelButtonTitle: language === 'bm' ? 'Kembali' : 'Back',
});

/** The same address test as the server's, which queues no invoice email without a valid one. */
const validEmail = (email: unknown) => typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

/** Billing takes the next RW number for good, so the total and the recipient are read out first. */
export function billingConfirmation(order: Order, total: number, mode: BillingMode, language: Language): AdminConfirmation {
  const bm = language === 'bm';
  const title = `${order.to || order.name}: RM ${total.toFixed(2)}`;
  if (hasIndividualInvoice(order)) {
    return question(language, title, bm
      ? `Harga pada invois ${order.invoiceNo} akan berubah. Hantar PDF baharu kepada pelanggan sendiri.`
      : `The price on invoice ${order.invoiceNo} changes. Send the new PDF to the client yourself.`);
  }
  if (order.invoiceBatchNo) {
    return question(language, title, bm ? 'Harga tempahan ini akan berubah.' : 'The price of this order changes.');
  }
  if (mode === 'consolidated') {
    return question(language, title, bm ? 'Harga disimpan. Invois belum dikeluarkan.' : 'The prices are saved. No invoice is issued yet.');
  }
  const { to, cc } = invoiceRecipients(order);
  if (!validEmail(to)) {
    return question(language, title, bm
      ? 'Invois RW dikeluarkan. Tempahan ini tiada e-mel yang sah, jadi tiada apa dihantar.'
      : 'The RW invoice is issued. This order has no valid email, so nothing is sent.');
  }
  return question(language, title, bm
    ? `Invois RW dikeluarkan dan dihantar ke ${to}${cc ? `, salinan ke ${cc}` : ''}.`
    : `The RW invoice is issued and emailed to ${to}${cc ? `, with a copy to ${cc}` : ''}.`);
}

export function paymentConfirmation(order: Order, invoiceNo: string, paid: boolean, language: Language): AdminConfirmation {
  const amount = typeof order.totalAmount === 'number' ? ` (RM ${order.totalAmount.toFixed(2)})` : '';
  const title = `${invoiceNo}${amount}`;
  if (language === 'bm') return question(language, title, paid ? 'Tandakan invois ini sebagai dibayar?' : 'Tandakan invois ini sebagai belum dibayar?');
  return question(language, title, paid ? 'Mark this invoice as paid?' : 'Mark this invoice as unpaid?');
}

/** Delivery news on another day than the event is most likely the wrong order; null when it is today. */
export function deliveryDayConfirmation(order: Order, language: Language, now = new Date()): AdminConfirmation | null {
  const day = getOrderEventDate(order);
  if (day === malaysiaDate(now)) return null;
  const date = day ? formatDateDisplay(day) : '';
  return language === 'bm'
    ? question(language, 'Majlis ini bukan hari ini', `Tarikh majlis: ${date || 'tidak diketahui'}. Pelanggan akan dimaklumkan sekarang. Teruskan?`)
    : question(language, 'This event is not today', `Event date: ${date || 'unknown'}. The customer is told now. Go on?`);
}
