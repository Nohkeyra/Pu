import { describe, expect, it } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { DEFAULT_MENU_ITEMS } from '../../src/constants/menu.js';
import { RETIRED_MENU_IDS, removeRetiredMenuItems } from './retiredMenuItems.js';

describe('retired menu items', () => {
  it('deletes the breakfast Laksa Johor from the live menu and keeps the rest', async () => {
    const db = getFirestore();
    await db.collection('menu').doc('laksa_johor_sarapan').set({ nameBm: 'Laksa Johor', category: 'hi tea' });
    await db.collection('menu').doc('laksa_johor_petang').set({ nameBm: 'Laksa Johor', category: 'hi tea' });

    expect(await removeRetiredMenuItems(db as never)).toEqual(['laksa_johor_sarapan']);
    expect((await db.collection('menu').doc('laksa_johor_sarapan').get()).exists).toBe(false);
    expect((await db.collection('menu').doc('laksa_johor_petang').get()).exists).toBe(true);

    // A second start finds nothing left to remove.
    expect(await removeRetiredMenuItems(db as never)).toEqual([]);
  });

  it('never ships a retired item in the code defaults', () => {
    const defaults = new Set(DEFAULT_MENU_ITEMS.map((item) => item.id));
    for (const id of RETIRED_MENU_IDS) expect(defaults.has(id)).toBe(false);
  });
});
