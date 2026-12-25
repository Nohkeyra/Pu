import { RESTORAN_CONTACT } from '../constants/contact.js';

/** Words that the restaurant sends about one order: the rules that the app and the server share. */
export const ORDER_MESSAGE_MAX_LENGTH = 500;

/** `sent`: handed to the customer's phone. `saved`: only in the inbox. `unknown`: the server stopped in between. */
export type OrderMessageNotification = 'sent' | 'saved' | 'unknown';

export interface OrderMessage {
  id: string;
  text: string;
  at: string;
  notification: OrderMessageNotification;
}

export function isValidOrderMessage(text: unknown): text is string {
  return typeof text === 'string' && text.trim() !== '' && text.length <= ORDER_MESSAGE_MAX_LENGTH;
}

/** The customer's answer goes to the restaurant's WhatsApp and names the order, so nobody has to ask which one. */
export function orderReply(orderNo: string | undefined, language: 'en' | 'bm') {
  const text = language === 'bm'
    ? `Salam, tentang tempahan ${orderNo || 'saya'}: `
    : `Hi, about ${orderNo ? `order ${orderNo}` : 'my order'}: `;
  return { phone: RESTORAN_CONTACT.whatsappRaw, message: text };
}
