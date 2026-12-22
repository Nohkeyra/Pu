import { describe, expect, it, vi } from 'vitest';

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn(() => new Promise(() => {})) })); // a mail server that never answers

vi.mock('../emailService.js', () => ({
  customerWantsStatusUpdate: vi.fn(async () => true),
  notifyCustomerOfStatusChange: sendMail,
  sendOrderStatusPush: vi.fn(async () => true),
  createBrevoTransporter: vi.fn(() => ({})),
}));
vi.mock('../firebaseAdmin.js', () => ({ sendDataToTopic: vi.fn(async () => undefined) }));

import { announceAdminStatusChange } from './adminStatusEffects';

describe('admin status change (audit L4)', () => {
  it('returns while the status email is still being sent', async () => {
    const started = Date.now();
    const result = await Promise.race([
      announceAdminStatusChange('order_1', { status: 'pending', lang: 'bm' } as never, { status: 'approved' }).then(() => 'returned'),
      new Promise((done) => setTimeout(() => done('waited on the mail server'), 1000)),
    ]);
    expect(result).toBe('returned');
    expect(Date.now() - started).toBeLessThan(1000);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});
