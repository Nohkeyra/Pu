/**
 * One-time update of the two Kuih Muih Campur items in the live menu, which is kept in Firestore:
 * their price covers 2 pieces per person, so the order form can ask for the number, and the price
 * goes from RM 3.00 to RM 3.50. A price that is no longer exactly 3.00 was set by an admin and
 * stays. A marker document stops a restart from repeating it over a later edit.
 *
 * Dec 25 2026, Noh: "2 pcs RM3.5 lah".
 */
export const KUIH_IDS = ['kuih_muih_campur_sarapan', 'kuih_muih_campur_petang'] as const;
export const KUIH_MARKER = { collection: 'migrations', id: 'kuih-muih-campur-2-pcs' } as const;

export async function updateKuihPieces(db: FirebaseFirestore.Firestore): Promise<string[]> {
  const marker = db.collection(KUIH_MARKER.collection).doc(KUIH_MARKER.id);
  return db.runTransaction(async (transaction) => {
    if ((await transaction.get(marker)).exists) return [];
    const snaps = await Promise.all(KUIH_IDS.map((id) => transaction.get(db.collection('menu').doc(id))));
    const updated: string[] = [];
    for (const snap of snaps) {
      if (!snap.exists) continue;
      transaction.update(snap.ref, {
        pricePcs: 2,
        ...(snap.data()?.price === 3 ? { price: 3.5 } : {}),
        updatedAt: new Date().toISOString(),
      });
      updated.push(snap.id);
    }
    transaction.set(marker, { ranAt: new Date().toISOString(), updated });
    return updated;
  });
}
