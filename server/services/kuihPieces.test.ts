import { beforeEach, describe, expect, it } from 'vitest';
import { getFirestore } from '../firebaseAdmin.js';
import { KUIH_IDS, KUIH_MARKER, updateKuihPieces } from './kuihPieces.js';

const db = getFirestore();
const menu = (id: string) => db.collection('menu').doc(id);
const [morning, afternoon] = KUIH_IDS;

describe('kuih counted by the piece', () => {
  beforeEach(async () => {
    await db.collection(KUIH_MARKER.collection).doc(KUIH_MARKER.id).delete();
    for (const id of KUIH_IDS) await menu(id).delete();
  });

  it('raises RM 3.00 to RM 3.50 for 2 pieces, once', async () => {
    for (const id of KUIH_IDS) await menu(id).set({ nameBm: 'Kuih Muih Campur', price: 3, available: true });
    expect(await updateKuihPieces(db as never)).toEqual([...KUIH_IDS]);
    expect((await menu(morning).get()).data()).toMatchObject({ nameBm: 'Kuih Muih Campur', price: 3.5, pricePcs: 2, available: true });

    // An admin who later goes back to RM 3.00 keeps it after a restart.
    await menu(morning).update({ price: 3 });
    expect(await updateKuihPieces(db as never)).toEqual([]);
    expect((await menu(morning).get()).data()?.price).toBe(3);
  });

  it('keeps a price an admin already changed, and brings back no deleted dish', async () => {
    await menu(afternoon).set({ nameBm: 'Kuih Muih Campur', price: 4 });
    expect(await updateKuihPieces(db as never)).toEqual([afternoon]);
    expect((await menu(afternoon).get()).data()).toMatchObject({ price: 4, pricePcs: 2 });
    expect((await menu(morning).get()).exists).toBe(false);
  });
});
