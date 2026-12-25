/**
 * Who an invoice email goes to. The customer may name the finance office of their own
 * department (`financeEmail`): the invoice then goes there, with a copy to the customer.
 * Only invoices use it; every other email keeps going to the customer.
 *
 * The address is typed by a customer and is mailed only after an admin has billed the order.
 */
export const FINANCE_EMAIL_MAX_LENGTH = 150;

// One plain address: no spaces, commas, quotes or angle brackets, so it can never become
// a list of recipients or a display name in the mail header.
const ONE_ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

/** The address in lower case, or '' when it is empty or not exactly one plain address. */
export function normalizeFinanceEmail(value: unknown): string {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  return email.length <= FINANCE_EMAIL_MAX_LENGTH && ONE_ADDRESS.test(email) ? email : '';
}

/** True when something was typed that cannot be used. Empty is fine: the field is optional. */
export function isInvalidFinanceEmail(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'string') return true;
  return Boolean(value.trim()) && !normalizeFinanceEmail(value);
}

export interface InvoiceRecipients {
  /** The order's own email as stored when there is no finance address, exactly as before. */
  to: string;
  /** The customer's copy; '' when the invoice already goes to the customer. */
  cc: string;
}

export function invoiceRecipients(order: { email?: unknown; financeEmail?: unknown }): InvoiceRecipients {
  const customer = typeof order.email === 'string' ? order.email.trim() : '';
  const finance = normalizeFinanceEmail(order.financeEmail);
  if (!finance) return { to: customer, cc: '' };
  const copy = normalizeFinanceEmail(customer);
  return { to: finance, cc: copy === finance ? '' : copy };
}

const companyKey = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().toUpperCase() : '';

export const sameCompany = (a: unknown, b: unknown) => Boolean(companyKey(a)) && companyKey(a) === companyKey(b);

/**
 * The finance address after the customer picks another company. One typed by hand for this
 * order stays. One filled in from the profile or an earlier order belongs to that company
 * only, so another company's invoice never goes to it.
 */
export function financeEmailForCompany(
  company: string,
  current: { financeEmail: string; financeEmailCompany?: string },
): string {
  if (!current.financeEmailCompany) return current.financeEmail;
  return sameCompany(company, current.financeEmailCompany) ? current.financeEmail : '';
}

/**
 * The address to keep in the profile after an order, or null when nothing changes. Like the
 * billing address, an order placed once for another company leaves the profile alone.
 */
export function profileFinanceEmailUpdate(
  orderCompany: unknown,
  orderFinanceEmail: unknown,
  profile: { to?: unknown; financeEmail?: unknown } | null | undefined,
): string | null {
  const email = normalizeFinanceEmail(orderFinanceEmail);
  if (!email || !profile) return null;
  if (companyKey(profile.to) && !sameCompany(profile.to, orderCompany)) return null;
  return normalizeFinanceEmail(profile.financeEmail) === email ? null : email;
}

/**
 * An order on a consolidated invoice, carrying the finance address its fellow orders name when
 * it names none itself. Two different addresses decide nothing: the customer stays the recipient.
 */
export function withBatchFinanceEmail<T extends { invoiceBatchNo?: string; financeEmail?: string }>(order: T, orders: readonly T[]): T {
  if (!order.invoiceBatchNo || order.financeEmail) return order;
  const named = new Set(orders.filter((other) => other.invoiceBatchNo === order.invoiceBatchNo)
    .map((other) => normalizeFinanceEmail(other.financeEmail)).filter(Boolean));
  return named.size === 1 ? { ...order, financeEmail: [...named][0] } : order;
}
