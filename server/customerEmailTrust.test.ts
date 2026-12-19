import { describe, expect, it, vi } from 'vitest';
import { resolveCustomerFcmToken, sendOrderStatusEmail, statusEmailRecipient } from './emailService.js';
import { getFirestore } from './firebaseAdmin.js';

// Audit M12: the order's email is typed by the customer.
describe('who receives customer emails and pushes', () => {
  it('sends an email the customer triggers alone only to the verified account address', () => {
    const order = { email: 'stranger@victim.example', accountEmail: 'me@customer.example' };
    expect(statusEmailRecipient(order, 'cancel_requested')).toBe('me@customer.example');
    expect(statusEmailRecipient({ email: 'stranger@victim.example' }, 'cancel_requested')).toBe('');
  });

  it('sends emails that follow an admin action to the order email the admin saw', () => {
    const order = { email: 'finance@company.example', accountEmail: 'me@customer.example' };
    for (const status of ['approved', 'billed', 'rejected', 'cancelled', 'in_transit', 'delivered']) {
      expect(statusEmailRecipient(order, status)).toBe('finance@company.example');
    }
  });

  it('never emails the typed address for a cancel request', async () => {
    const sendMail = vi.fn().mockResolvedValue({});
    const transporter = { sendMail } as never;
    const sent = await sendOrderStatusEmail(transporter,
      { email: 'stranger@victim.example', accountEmail: 'me@customer.example', name: 'Spam text' },
      'cancel_requested', 'orders@wawasan.example', 'smtp-user', 'smtp-pass');
    expect(sent).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toBe('me@customer.example');

    sendMail.mockClear();
    const legacy = await sendOrderStatusEmail(transporter, { email: 'stranger@victim.example' },
      'cancel_requested', 'orders@wawasan.example', 'smtp-user', 'smtp-pass');
    expect(legacy).toBe(false);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('does not find another account device through the typed order email', async () => {
    const db = getFirestore();
    await db.collection('users').doc('victim_uid').set({ email: 'victim@example.com', fcmToken: 'victim-device-token-123' });
    await db.collection('users').doc('owner_uid').set({ email: 'owner@example.com' });
    await expect(resolveCustomerFcmToken({ userId: 'owner_uid', email: 'victim@example.com' })).resolves.toBeNull();
    // An order with no owner still falls back to its email, as before.
    await expect(resolveCustomerFcmToken({ email: 'victim@example.com' })).resolves.toBe('victim-device-token-123');
  });
});
