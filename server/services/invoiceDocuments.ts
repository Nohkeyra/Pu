import { createHash, randomUUID } from 'node:crypto';
import { getFirestore } from '../firebaseAdmin.js';

const CHUNK_BYTES = 360_000;
const MAX_PDF_BYTES = 5_000_000;
const sha = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
export interface IssuedDocument {
  id: string;
  bytes: Buffer;
  metadata: Record<string, unknown>;
}

/** Stage evidence in the same transaction as the issued invoice, without external side effects. */
export function prepareIssuedDocument(bytes: Buffer, metadata: Record<string, unknown>): IssuedDocument {
  if (!bytes.length || bytes.length > MAX_PDF_BYTES) throw new Error('Issued PDF exceeds the supported evidence size.');
  return { id: randomUUID(), bytes, metadata };
}

export function writeIssuedDocument(tx: FirebaseFirestore.Transaction, document: IssuedDocument) {
  const db = getFirestore();
  const { id, bytes, metadata } = document;
  const count = Math.ceil(bytes.length / CHUNK_BYTES);
  tx.set(db.collection('invoice_documents').doc(id), {
    ...metadata, sha256: sha(bytes), byteLength: bytes.length, chunkCount: count,
  });
  for (let i = 0; i < count; i++) {
    tx.set(db.collection('invoice_document_chunks').doc(`${id}_${i}`), {
      data: bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES).toString('base64'),
    });
  }
}

/** A referenced document must verify; never silently replace damaged evidence by regeneration. */
export async function readIssuedDocument(id: string, invoiceNo: string): Promise<Buffer> {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid issued document reference.');
  const db = getFirestore();
  const meta = (await db.collection('invoice_documents').doc(id).get()).data();
  if (!meta || meta.invoiceNo !== invoiceNo || !Number.isInteger(meta.chunkCount) ||
      meta.chunkCount < 1 || meta.chunkCount > Math.ceil(MAX_PDF_BYTES / CHUNK_BYTES)) {
    throw new Error('Issued document evidence unavailable.');
  }
  const chunks = await db.getAll(...Array.from({ length: meta.chunkCount }, (_, i) =>
    db.collection('invoice_document_chunks').doc(`${id}_${i}`)));
  if (chunks.some(chunk => typeof chunk.data()?.data !== 'string')) throw new Error('Issued document evidence incomplete.');
  const bytes = Buffer.concat(chunks.map(chunk => Buffer.from(chunk.data()!.data, 'base64')));
  if (bytes.length !== meta.byteLength || sha(bytes) !== meta.sha256) throw new Error('Issued document integrity check failed.');
  return bytes;
}

/** Admin-only callers traverse the authoritative order pointer, never arbitrary archive IDs.
 * Bound traversal and fail closed for damaged or cross-order lineage. */
export async function readIndividualRevisionHistory(orderId: string, headId: string, invoiceNo: string) {
  const db = getFirestore();
  const revisions: Array<{ id: string; issuedAt: string; totalCents: number; sha256: string; byteLength: number }> = [];
  const seen = new Set<string>();
  let id: string | null = headId;
  while (id) {
    if (seen.size >= 100 || seen.has(id) || !/^[a-f0-9-]{36}$/.test(id))
      throw new Error('Invalid or excessive invoice revision chain.');
    seen.add(id);
    const meta: FirebaseFirestore.DocumentData | undefined = (await db.collection('invoice_documents').doc(id).get()).data();
    if (!meta || meta.kind !== 'individual' || meta.invoiceNo !== invoiceNo ||
      !Array.isArray(meta.orderIds) || meta.orderIds.length !== 1 || meta.orderIds[0] !== orderId ||
      typeof meta.sha256 !== 'string' || !Number.isSafeInteger(meta.totalCents) ||
      !Number.isSafeInteger(meta.byteLength) || typeof meta.issuedAt !== 'string')
      throw new Error('Invoice revision evidence unavailable.');
    revisions.push({ id, issuedAt: meta.issuedAt, totalCents: meta.totalCents, sha256: meta.sha256, byteLength: meta.byteLength });
    if (meta.previousDocumentId != null && typeof meta.previousDocumentId !== 'string')
      throw new Error('Invalid invoice revision link.');
    id = meta.previousDocumentId || null;
  }
  return revisions;
}
