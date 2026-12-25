/**
 * Contact details typed in the order form, kept for this browser tab only.
 *
 * The event and menu draft lives in localStorage; these personal fields deliberately do
 * not (see getStorageSafeDraftState in OrderForm). But a phone often reloads the page
 * while the customer is in the mail app or Google's sign-in window, and losing them at
 * the last step means typing everything again. sessionStorage survives that reload and
 * is gone when the tab closes, so a shared office computer keeps nothing.
 */
const KEY = 'wawasan_order_contact_draft';
const MAX_LENGTH = 1000;

const FIELDS = ['name', 'contact', 'email', 'financeEmail', 'billingAddress', 'attn'] as const;
export type OrderContactDraft = Record<(typeof FIELDS)[number], string>;

export function saveOrderContactDraft(state: OrderContactDraft): void {
  try {
    const draft = Object.fromEntries(FIELDS.map((field) => [field, state[field] || '']));
    if (Object.values(draft).some(Boolean)) sessionStorage.setItem(KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked or full: the form still holds everything while it stays open.
  }
}

/** Only known text fields come back; anything else in storage is ignored. */
export function readOrderContactDraft(): Partial<OrderContactDraft> {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    const draft: Partial<OrderContactDraft> = {};
    for (const field of FIELDS) {
      const value = record[field];
      if (typeof value === 'string' && value) draft[field] = value.slice(0, MAX_LENGTH);
    }
    return draft;
  } catch {
    return {};
  }
}

export function clearOrderContactDraft(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}
