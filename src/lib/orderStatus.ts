export type OrderStatusKey = 'pending' | 'approved' | 'billed' | 'in_transit' | 'delivered' | 'completed' | 'cancel_requested' | 'cancelled' | 'rejected' | 'unknown';

const aliases: Record<string, OrderStatusKey> = {
  menunggu: 'pending', diluluskan: 'approved', dibilkan: 'billed',
  dibatalkan: 'cancelled', ditolak: 'rejected',
};

const statusToneClass = {
  pending: '[--order-status-accent:var(--ui-order-status-pending)]',
  success: '[--order-status-accent:var(--ui-order-status-success)]',
  danger: '[--order-status-accent:var(--ui-order-status-danger)]',
  neutral: '[--order-status-accent:var(--ui-muted)]',
} as const;

const statusSurfaceClass = 'bg-[color-mix(in_srgb,var(--order-status-accent)_9%,var(--ui-surface))] text-[color:var(--ui-ink)] border-[color:color-mix(in_srgb,var(--order-status-accent)_53%,var(--ui-surface))]';

const statuses: Record<OrderStatusKey, { en: string; bm: string; tone: keyof typeof statusToneClass }> = {
  pending: { en: 'Pending', bm: 'Menunggu', tone: 'pending' },
  approved: { en: 'Approved', bm: 'Diluluskan', tone: 'success' },
  billed: { en: 'Billed', bm: 'Dibilkan', tone: 'neutral' },
  in_transit: { en: 'On the way', bm: 'Dalam perjalanan', tone: 'neutral' },
  delivered: { en: 'Delivered', bm: 'Dihantar', tone: 'success' },
  completed: { en: 'Completed', bm: 'Selesai', tone: 'neutral' },
  cancel_requested: { en: 'Cancel requested', bm: 'Minta batal', tone: 'danger' },
  cancelled: { en: 'Cancelled', bm: 'Dibatalkan', tone: 'neutral' },
  rejected: { en: 'Rejected', bm: 'Ditolak', tone: 'danger' },
  unknown: { en: 'Status unavailable', bm: 'Status belum tersedia', tone: 'neutral' },
};

// Rider progress (in_transit, delivered) comes only after billing: an order sent on
// its way before it has an invoice could never be billed (in_transit and delivered
// cannot go back to billed). Rider tracking before billing uses deliveryStage only.
export const VALID_STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['approved', 'billed', 'rejected', 'cancelled', 'cancel_requested'],
  approved: ['billed', 'cancelled', 'cancel_requested'],
  billed: ['approved', 'in_transit', 'delivered', 'completed', 'cancelled', 'cancel_requested'],
  in_transit: ['delivered', 'completed', 'cancelled'],
  delivered: ['completed'],
  cancel_requested: ['cancelled', 'approved', 'billed', 'rejected'],
  completed: [],
  rejected: [],
  cancelled: [],
};

/*
 * Where an order stands, in one place. Compare lower-case stored statuses with these sets; a status
 * list of its own in another file is only for a rule that is none of them.
 */
/** Waiting for its price. */
export const UNPRICED_STATUSES: ReadonlySet<string> = new Set(['pending', 'approved']);
/** Accepted and still to be handed over. Ask getDeliveryStage too: a billed order may be delivered already. */
export const DELIVERY_OPEN_STATUSES: ReadonlySet<string> = new Set(['approved', 'billed', 'in_transit']);
/** Billed, or past billing. */
export const INVOICED_STATUSES: ReadonlySet<string> = new Set(['billed', 'in_transit', 'delivered', 'completed']);
/** Accepted by the restaurant, whatever happened after. */
export const CONFIRMED_STATUSES: ReadonlySet<string> = new Set(['approved', ...INVOICED_STATUSES]);
/** Ended without a meal. */
export const CLOSED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'rejected']);

/** "Ingatkan restoran" is for an order that still waits for the restaurant: an answer, or the invoice. */
export function canRemindRestaurant(status: string | undefined): boolean {
  return UNPRICED_STATUSES.has((status || 'pending').toLowerCase());
}

/** Display metadata only; does not change stored statuses or action eligibility. */
export function getOrderStatus(status: string | undefined, language: 'en' | 'bm') {
  const normalized = status?.trim().toLowerCase() || 'pending';
  const alias = Object.prototype.hasOwnProperty.call(aliases, normalized) ? aliases[normalized] : undefined;
  const key: OrderStatusKey = alias || (Object.prototype.hasOwnProperty.call(statuses, normalized) ? normalized as OrderStatusKey : 'unknown');
  const presentation = statuses[key];
  return { key, label: presentation[language], className: `${statusSurfaceClass} ${statusToneClass[presentation.tone]}` };
}
