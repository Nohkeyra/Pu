import { isOrderUnpaid, type ReminderOrder } from './paymentReminder';

/** A debt that left the debt list by being deleted, before unpaid invoices were kept. */
export function wasUnpaidWhenDeleted(order: ReminderOrder): boolean {
  return isOrderUnpaid({ ...order, deletedByAdmin: false });
}

/** Debts first; the rest keeps its order, newest first. */
export function sortDeletedOrders<T extends ReminderOrder>(orders: readonly T[]): T[] {
  return [...orders.filter(wasUnpaidWhenDeleted), ...orders.filter(order => !wasUnpaidWhenDeleted(order))];
}

export function batchDeleteMessage({ deleted, unpaid, failed }: { deleted: number; unpaid: number; failed: number }, bm: boolean): string {
  return [
    bm ? `${deleted} tempahan dipadam.` : `${deleted} ${deleted === 1 ? 'order' : 'orders'} deleted.`,
    unpaid > 0 && (bm ? `${unpaid} disimpan kerana belum dibayar.` : `${unpaid} kept because ${unpaid === 1 ? 'it is' : 'they are'} unpaid.`),
    failed > 0 && (bm ? `${failed} gagal dipadam.` : `${failed} could not be deleted.`),
  ].filter(Boolean).join(' ');
}
