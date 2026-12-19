import type { OrderData } from '../firebaseAdmin.js';
import { notifyCustomerOfStatusChange, sendOrderStatusPush, createBrevoTransporter } from '../emailService.js';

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
  if (updates.status === 'billed' && updates.invoiceDeliveryStatus === 'queued') {
    void sendOrderStatusPush({ ...oldData, ...updates, id: orderId }, 'billed')
      .catch(err => console.error('[Push] Status notification failed:', err));
    return;
  }
  if (updates.status && updates.status !== oldData.status) {
    const transporter = createBrevoTransporter();
    const senderEmail = process.env.SENDER_EMAIL || process.env.SMTP_USER || '';
    await notifyCustomerOfStatusChange(
      transporter,
      { ...oldData, ...updates, id: orderId },
      updates.status,
      senderEmail,
      process.env.SMTP_USER,
      process.env.SMTP_PASS,
    ).catch((err) => console.error('[Email] Failed to notify status change:', err));
  }
}
