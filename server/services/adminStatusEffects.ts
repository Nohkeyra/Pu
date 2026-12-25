import type { OrderData } from '../firebaseAdmin.js';
import { customerWantsStatusUpdate, notifyCustomerOfStatusChange, saveStatusMessage, sendOrderStatusPush, createBrevoTransporter } from '../emailService.js';
import { sendDataToTopic } from '../firebaseAdmin.js';
import { rejectionReasonText } from '../../src/lib/rejectionReasons.js';

/**
 * What the customer hears after an admin changes an order's status, shared by the
 * admin order routes and the home-screen widget so both send the same thing.
 * A billed order whose invoice email is queued only gets the push (the email carries the PDF).
 */
export async function announceAdminStatusChange(
  orderId: string,
  oldData: OrderData,
  updates: Record<string, any>,
): Promise<void> {
  if (updates.status && updates.status !== oldData.status) {
    // Silent push so the admins' home-screen widgets (Respond, Order! Order!) refresh now, not in 30 minutes.
    void sendDataToTopic('new_orders', { type: 'widget_refresh', orderId })
      .catch(err => console.error('[Push] Widget refresh failed:', err));
  }
  if (updates.status === 'billed' && updates.invoiceDeliveryStatus === 'queued') {
    // The invoice email itself is always sent; only this push follows the customer's switch.
    const order = { ...oldData, ...updates, id: orderId };
    void saveStatusMessage(order, 'billed', oldData.status)
      .catch(err => console.error('[StatusNotify] Inbox message not saved:', err));
    void customerWantsStatusUpdate(order, 'billed', oldData.status)
      .then(wanted => (wanted ? sendOrderStatusPush(order, 'billed') : false))
      .catch(err => console.error('[Push] Status notification failed:', err));
    return;
  }
  if (updates.status && updates.status !== oldData.status) {
    const transporter = createBrevoTransporter();
    const senderEmail = process.env.SENDER_EMAIL || process.env.SMTP_USER || '';
    // Sent in the background: a slow mail server must not keep the admin's tap waiting
    // (up to 75 s before, audit L4). The order is already saved; a failed send is logged.
    void notifyCustomerOfStatusChange(
      transporter,
      {
        ...oldData,
        ...updates,
        id: orderId,
        // The widget stores a reason code; the email gets the sentence in the customer's language.
        ...(updates.rejectionReasonCode
          ? { rejectionReason: rejectionReasonText(updates.rejectionReasonCode, oldData.lang) }
          : {}),
      },
      updates.status,
      senderEmail,
      process.env.SMTP_USER,
      process.env.SMTP_PASS,
      oldData.status,
    ).catch((err) => console.error('[Email] Failed to notify status change:', err));
  }
}
