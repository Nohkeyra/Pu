/**
 * Menu items the owner has taken off the menu for good. The live menu is kept in
 * Firestore, so removing an item from the code defaults is not enough: on every
 * start the server deletes these documents if they still exist. Deleting a missing
 * document is a no-op, so this is safe to run each time.
 *
 * Dec 22 2026, Noh: "Tiada laksa johor untuk pagi, buang".
 */
export const RETIRED_MENU_IDS = ['laksa_johor_sarapan'] as const;

export async function removeRetiredMenuItems(db: FirebaseFirestore.Firestore): Promise<string[]> {
  const removed: string[] = [];
  for (const id of RETIRED_MENU_IDS) {
    const ref = db.collection('menu').doc(id);
    const snap = await ref.get();
    if (!snap.exists) continue;
    await ref.delete();
    removed.push(id);
  }
  return removed;
}
