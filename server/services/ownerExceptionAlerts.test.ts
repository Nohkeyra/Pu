import { expect, it, vi } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { checkOwnerExceptions, ownerAlertRecipients } from './ownerExceptionAlerts.js';

it('does not broadcast, deduplicates persistent exceptions and re-arms after recovery', async () => {
  const db = getFirestore();
  const job = db.collection('invoice_outbox').doc('owner_alert_test');
  const send = vi.fn(async (uid: string) => uid === 'test-owner-uid');
  const now = Date.now();
  expect(await checkOwnerExceptions('', now, send)).toBe('disabled');
  await job.set({ status: 'failed', isPermanent: false });
  expect(await checkOwnerExceptions('test-owner-uid', now, send)).toBe('clear');
  await job.update({ status: 'uncertain' });
  expect(await checkOwnerExceptions('test-owner-uid', now, send)).toBe('accepted');
  expect(await checkOwnerExceptions('test-owner-uid', now + 7 * 3600000, send)).toBe('suppressed');
  expect(send).toHaveBeenCalledExactlyOnceWith('test-owner-uid');
  await job.update({ status: 'delivered' });
  expect(await checkOwnerExceptions('test-owner-uid', now + 8 * 3600000, send)).toBe('clear');
  await job.update({ status: 'uncertain' });
  expect(await checkOwnerExceptions('test-owner-uid', now + 9 * 3600000, send)).toBe('accepted');
  expect(send).toHaveBeenCalledTimes(2);
});

it('alerts again for a new failure even while an older one with the same label is still open', async () => {
  const db = getFirestore();
  const send = vi.fn(async () => true);
  const now = Date.now();
  const uid = 'second-failure-owner';
  await db.collection('booking_outbox').doc('owner_alert_first').set({ status: 'failed' });
  expect(await checkOwnerExceptions(uid, now, send)).toBe('accepted');
  expect(await checkOwnerExceptions(uid, now + 7 * 3600000, send)).toBe('suppressed');
  await db.collection('booking_outbox').doc('owner_alert_second').set({ status: 'failed' });
  expect(await checkOwnerExceptions(uid, now + 8 * 3600000, send)).toBe('accepted');
  expect(send).toHaveBeenCalledTimes(2);
  await db.collection('booking_outbox').doc('owner_alert_first').update({ status: 'completed' });
  await db.collection('booking_outbox').doc('owner_alert_second').update({ status: 'completed' });
});

it('falls back to the admins of ADMIN_EMAILS when no owner UID is configured', async () => {
  vi.stubEnv('OPERATIONS_OWNER_UID', '');
  expect(await ownerAlertRecipients(async () => ['noh_uid'])).toEqual(['noh_uid']);
  vi.stubEnv('OPERATIONS_OWNER_UID', 'configured_uid');
  expect(await ownerAlertRecipients(async () => ['noh_uid'])).toEqual(['configured_uid']);
  vi.unstubAllEnvs();
});
