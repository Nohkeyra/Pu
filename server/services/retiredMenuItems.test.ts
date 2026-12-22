import { describe, expect, it } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { DEFAULT_MENU_ITEMS } from '../../src/constants/menu.js';
import { RETIRED_MENU_IDS, RETIRED_MENU_MARKER, removeRetiredMenuItems } from './retiredMenuItems.js';

describe('retired menu items', () => {
  it('deletes the breakfast Laksa Johor once, keeps the afternoon one, and never runs again', async () => {
    const db = getFirestore();
    await db.collection('menu').doc('laksa_johor_sarapan').set({ nameBm: 'Laksa Johor', category: 'hi tea' });
    await db.collection('menu').doc('laksa_johor_petang').set({ nameBm: 'Laksa Johor', category: 'hi tea' });

    expect(await removeRetiredMenuItems(db as never)).toEqual(['laksa_johor_sarapan']);
    expect((await db.collection('menu').doc('laksa_johor_sarapan').get()).exists).toBe(false);
    expect((await db.collection('menu').doc('laksa_johor_petang').get()).exists).toBe(true);
    expect((await db.collection(RETIRED_MENU_MARKER.collection).doc(RETIRED_MENU_MARKER.id).get()).exists).toBe(true);

    // If the owner adds it back later, a restart must leave it alone.
    await db.collection('menu').doc('laksa_johor_sarapan').set({ nameBm: 'Laksa Johor', category: 'breakfast' });
    expect(await removeRetiredMenuItems(db as never)).toEqual([]);
    expect((await db.collection('menu').doc('laksa_johor_sarapan').get()).exists).toBe(true);
  });

  it('never ships a retired item in the code defaults', () => {
    const defaults = new Set(DEFAULT_MENU_ITEMS.map((item) => item.id));
    for (const id of RETIRED_MENU_IDS) expect(defaults.has(id)).toBe(false);
  });
});
