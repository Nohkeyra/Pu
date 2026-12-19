import { describe, expect, it, vi } from 'vitest';
import { customerWantsStatusUpdate, notifyCustomerOfStatusChange, statusPreferenceKey } from './emailService.js';
import { getFirestore } from './firebaseAdmin.js';

// Audit H6: the Profile switches were saved but never read.
describe('customer notification switches', () => {
  it('maps each status change to the switch the Profile shows for it', () => {
    expect(statusPreferenceKey('approved')).toBe('notifyOrderStatus');
    expect(statusPreferenceKey('in_transit')).toBe('notifyOrderStatus');
    expect(statusPreferenceKey('delivered')).toBe('notifyOrderStatus');
    expect(statusPreferenceKey('billed')).toBe('notifyBilledUpdates');
    expect(statusPreferenceKey('cancelled', 'cancel_requested')).toBe('notifyCancelApproval');
    expect(statusPreferenceKey('approved', 'cancel_requested')).toBe('notifyCancelApproval');
    // A rejection, or a cancellation the restaurant made, always reaches the customer.
    expect(statusPreferenceKey('rejected')).toBeNull();
    expect(statusPreferenceKey('cancelled', 'approved')).toBeNull();
  });

  it('reads the switch from the customer profile, and defaults to on', async () => {
    const users = getFirestore().collection('users');
    await users.doc('prefs_off').set({ notifyOrderStatus: false, notifyBilledUpdates: true });
    await users.doc('prefs_default').set({ name: 'No switches saved' });
    await expect(customerWantsStatusUpdate({ userId: 'prefs_off' }, 'approved')).resolves.toBe(false);
    await expect(customerWantsStatusUpdate({ userId: 'prefs_off' }, 'billed')).resolves.toBe(true);
    await expect(customerWantsStatusUpdate({ userId: 'prefs_off' }, 'rejected')).resolves.toBe(true);
    await expect(customerWantsStatusUpdate({ userId: 'prefs_default' }, 'approved')).resolves.toBe(true);
    await expect(customerWantsStatusUpdate({ userId: 'no_profile' }, 'approved')).resolves.toBe(true);
    await expect(customerWantsStatusUpdate({}, 'approved')).resolves.toBe(true);
  });

  it('sends no approval email when the customer turned order alerts off', async () => {
    await getFirestore().collection('users').doc('prefs_email_off').set({ notifyOrderStatus: false, notifyCancelApproval: false });
    const sendMail = vi.fn().mockResolvedValue({});
    const transporter = { sendMail } as never;
    const order = { userId: 'prefs_email_off', email: 'me@example.com', name: 'Majlis' };
    await notifyCustomerOfStatusChange(transporter, order, 'approved', 'orders@wawasan.example', 'u', 'p');
    await notifyCustomerOfStatusChange(transporter, order, 'cancelled', 'orders@wawasan.example', 'u', 'p', 'cancel_requested');
    expect(sendMail).not.toHaveBeenCalled();
    await notifyCustomerOfStatusChange(transporter, order, 'rejected', 'orders@wawasan.example', 'u', 'p');
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});
