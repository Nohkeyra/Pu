import { expect, it, vi } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { checkOwnerExceptions } from './ownerExceptionAlerts.js';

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
