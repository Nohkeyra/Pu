/**
 * One-time removal of a menu item the owner took off the menu. The live menu is kept
 * in Firestore, so removing an item from the code defaults is not enough. The delete
 * runs once: it writes a marker document, so if the owner later adds the item back in
 * Admin > Menu, a restart does not remove it again. Matched by exact document id.
 *
 * Dec 22 2026, Noh: "Tiada laksa johor untuk pagi, buang".
 */
export const RETIRED_MENU_IDS = ['laksa_johor_sarapan'] as const;
export const RETIRED_MENU_MARKER = { collection: 'migrations', id: 'remove-breakfast-laksa-johor' } as const;

export async function removeRetiredMenuItems(db: FirebaseFirestore.Firestore): Promise<string[]> {
  const marker = db.collection(RETIRED_MENU_MARKER.collection).doc(RETIRED_MENU_MARKER.id);
  if ((await marker.get()).exists) return [];
  const removed: string[] = [];
  const batch = db.batch();
  for (const id of RETIRED_MENU_IDS) {
    const ref = db.collection('menu').doc(id);
    if ((await ref.get()).exists) {
      batch.delete(ref);
      removed.push(id);
    }
  }
  batch.set(marker, { ranAt: new Date().toISOString(), removed });
  await batch.commit();
  return removed;
}
