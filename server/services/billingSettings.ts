import { FieldValue } from 'firebase-admin/firestore';
import { getFirestore } from '../firebaseAdmin.js';
import { invoiceMatchText } from '../../src/lib/invoiceBatch.js';
import { isBillingMode, type BillingMode } from '../../src/lib/billingMode.js';

/** Admin-only (firestore.rules: app_config documents other than `version`). */
const settingsRef = () => getFirestore().collection('app_config').doc('billing');

export class BillingSettingsError extends Error {}

export interface BillingSettings {
  /** Client keys (normalised company names) billed on consolidated invoices by default. */
  consolidatedClients: string[];
}

export async function readBillingSettings(): Promise<BillingSettings> {
  const data = (await settingsRef().get()).data();
  const list = Array.isArray(data?.consolidatedClients) ? data.consolidatedClients : [];
  return { consolidatedClients: list.filter((key: unknown): key is string => typeof key === 'string' && key.length > 0) };
}

/** Sets the default billing mode for one client (by company name, as on the order). */
export async function setClientBillingMode(clientName: unknown, mode: unknown, actor: string): Promise<BillingSettings> {
  const key = invoiceMatchText(clientName);
  if (!key || key.length > 200) throw new BillingSettingsError('A client company name is required.');
  if (!isBillingMode(mode)) throw new BillingSettingsError('Invalid billing mode.');
  const db = getFirestore();
  await db.runTransaction(async (tx) => {
    const current = (await tx.get(settingsRef())).data();
    const list: string[] = Array.isArray(current?.consolidatedClients) ? current.consolidatedClients : [];
    const next = (mode as BillingMode) === 'consolidated'
      ? [...new Set([...list, key])].sort()
      : list.filter((item) => item !== key);
    tx.set(settingsRef(), { consolidatedClients: next, updatedAt: FieldValue.serverTimestamp(), updatedBy: actor }, { merge: true });
  });
  return readBillingSettings();
}
