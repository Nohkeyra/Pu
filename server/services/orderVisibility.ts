/** Enable only after all orders have explicit boolean flags. */
export function activeAdminOrders(db: FirebaseFirestore.Firestore): FirebaseFirestore.Query {
  const orders = db.collection('orders');
  return process.env.FIRESTORE_ORDER_VISIBILITY_READY === 'true'
    ? orders.where('deletedByAdmin', '==', false)
    : orders;
}

/** Use only after both visibility and normalized sort migrations verify complete.
 * An explicit ascending key gives an implicit ascending document-ID tie breaker. */
export async function readIndexedAdminPage(db: FirebaseFirestore.Firestore, size: number, lastId?: string) {
  let query = db.collection('orders').where('deletedByAdmin', '==', false).orderBy('adminSortKey', 'asc');
  if (lastId) {
    const cursor = await db.collection('orders').doc(lastId).get();
    if (!cursor.exists || cursor.data()?.deletedByAdmin !== false || !Number.isFinite(cursor.data()?.adminSortKey))
      return { orders: [], hasMore: false, cursorFound: false, documentsReturned: cursor.exists ? 1 : 0 };
    query = query.startAfter(cursor);
  }
  const snapshot = await query.limit(size + 1).get();
  return { orders: snapshot.docs.slice(0, size).map(doc => ({ ...doc.data(), id: doc.id })),
    hasMore: snapshot.size > size, cursorFound: true, documentsReturned: snapshot.size + (lastId ? 1 : 0) };
}
