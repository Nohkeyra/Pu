import { describe, it, expect } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { readIndexedAdminPage } from './orderVisibility.js';
import { adminOrderSortKey, sortOrdersByCreatedAt } from '../../src/lib/orderTimestamp.js';

describe('indexed admin paging', () => {
  it('returns stable equal-time pages with bounded result documents and legacy missing-time ordering', async () => {
    const db = getFirestore();
    const rows = Array.from({ length: 205 }, (_, i) => ({
      id: `sort_${String(i).padStart(3,'0')}`, deletedByAdmin: i === 3,
      createdAt: i >= 200 ? 'invalid' : `2026-11-${String(1 + i % 10).padStart(2,'0')}T00:00:00Z`,
    }));
    for (const row of rows) await db.collection('orders').doc(row.id).set({ ...row, adminSortKey: adminOrderSortKey(row.createdAt) });
    const expected = sortOrdersByCreatedAt(rows.filter(row => !row.deletedByAdmin)).map(row => row.id);
    const seen: string[] = [];
    let lastId: string | undefined;
    for (;;) {
      const page = await readIndexedAdminPage(db, 20, lastId);
      expect(page.cursorFound).toBe(true);
      expect(page.documentsReturned).toBeLessThanOrEqual(22);
      seen.push(...page.orders.map(order => order.id));
      if (!page.hasMore) break;
      lastId = page.orders[page.orders.length - 1].id;
    }
    expect(seen).toEqual(expected);
    expect(new Set(seen).size).toBe(expected.length);
    expect((await readIndexedAdminPage(db, 20, 'sort_003')).cursorFound).toBe(false);
  });
});
