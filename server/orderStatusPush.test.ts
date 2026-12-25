import { afterEach, describe, expect, it, vi } from 'vitest';

const send = vi.hoisted(() => vi.fn<(message: Record<string, any>) => Promise<string>>(async () => 'message-id'));
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ send }) }));
vi.mock('./firebaseAdmin.js', async original => ({
  ...(await original<typeof import('./firebaseAdmin.js')>()),
  hasAdminCredentials: () => true,
  getAdminApp: () => ({}),
}));

import { notifyCustomerOfStatusChange, sendOrderStatusPush } from './emailService.js';
import { getFirestore } from './firebaseAdmin.js';

const order = (userId: string) => ({ id: 'order-1', userId, invoiceNo: 'RW260001', quantity: 60, location: 'Menara Contoh', lang: 'bm' });
afterEach(() => send.mockClear());

describe('sendOrderStatusPush', () => {
  it('sends the web and Hub app a message that Android shows by itself, as before', async () => {
    await getFirestore().collection('users').doc('push-hub').set({ fcmToken: 'hub-device-token' });
    expect(await sendOrderStatusPush(order('push-hub'), 'delivered')).toBe(true);
    const message = send.mock.calls[0][0];
    expect(message.token).toBe('hub-device-token');
    expect(message.notification.title).toBe('Tempahan dihantar!');
    expect(message.android.notification.channelId).toBe('order_status');
    expect(Object.keys(message.data).sort()).toEqual(['invoiceNo', 'notificationIcon', 'orderId', 'status', 'timestamp', 'type']);
  });

  it('sends PakHub one data-only message, so that it can draw the progress bar', async () => {
    await getFirestore().collection('users').doc('push-pakhub').set({ fcmToken: 'pakhub-device-token', fcmApp: 'pakhub' });
    expect(await sendOrderStatusPush(order('push-pakhub'), 'in_transit')).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0][0];
    expect(message.notification).toBeUndefined();
    expect(message.android).toEqual({ priority: 'high' });
    expect(message.data).toMatchObject({ type: 'order_status', status: 'in_transit', orderId: 'order-1', pax: '60', location: 'Menara Contoh' });
    expect(Object.values(message.data).every(value => typeof value === 'string')).toBe(true);
  });
});

describe('notifyCustomerOfStatusChange', () => {
  const notify = async (status: string) => {
    await getFirestore().collection('users').doc('push-news').set({ fcmToken: 'news-device-token' });
    const sendMail = vi.fn(async () => ({}));
    await notifyCustomerOfStatusChange({ sendMail } as never, { ...order('push-news'), email: 'customer@example.invalid' },
      status, 'restaurant@example.invalid', 'user', 'pass');
    return sendMail;
  };

  it.each([['in_transit', 'Dalam perjalanan'], ['delivered', 'Tempahan dihantar!']])('sends %s as a notification only', async (status, title) => {
    expect(await notify(status)).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].notification.title).toBe(title);
    expect(send.mock.calls[0][0].notification.body).not.toContain('in_transit');
  });

  it('still emails the other statuses', async () => {
    expect(await notify('approved')).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  const answerCancellation = async (status: string, extra: object = {}) => {
    await getFirestore().collection('users').doc('push-news').set({ fcmToken: 'news-device-token' });
    const sendMail = vi.fn<(message: { subject: string; html: string }) => Promise<object>>(async () => ({}));
    await notifyCustomerOfStatusChange({ sendMail } as never, { ...order('push-news'), email: 'customer@example.invalid', ...extra },
      status, 'restaurant@example.invalid', 'user', 'pass', 'cancel_requested');
    return { mail: sendMail.mock.calls[0][0], push: send.mock.calls[0][0].notification };
  };

  it.each(['pending', 'approved', 'billed'])('tells the customer that the booking goes on when a cancellation is turned down (%s)', async status => {
    const { mail, push } = await answerCancellation(status);
    expect(mail.html).toContain('Tempahan Anda Diteruskan');
    expect(push.title).toBe('Tempahan anda diteruskan');
    expect(mail.html).not.toContain('diluluskan');
  });

  it('names the charge only when there is one', async () => {
    expect((await answerCancellation('cancelled', { cancellationCharge: 150 })).mail.html).toContain('RM 150.00');
    send.mockClear();
    expect((await answerCancellation('cancelled')).mail.html).not.toContain('RM ');
  });

  it('says that the price is set only when it is', async () => {
    const approve = async (extra: object) => {
      const sendMail = vi.fn<(message: { html: string }) => Promise<object>>(async () => ({}));
      await notifyCustomerOfStatusChange({ sendMail } as never, { ...order('push-news'), email: 'customer@example.invalid', ...extra },
        'approved', 'restaurant@example.invalid', 'user', 'pass');
      return sendMail.mock.calls[0][0].html;
    };
    expect(await approve({ prices: { lunch: 15 }, totalAmount: 900 })).toContain('harga telah ditetapkan');
    const unpriced = await approve({});
    expect(unpriced).not.toContain('harga telah ditetapkan');
    expect(unpriced).toContain('Kami akan maklumkan harga kemudian');
  });
});
