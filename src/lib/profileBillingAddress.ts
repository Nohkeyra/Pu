/**
 * The customer's billing address is typed once on the order form and kept in
 * their profile (`users/{uid}.billingAddress`), so later orders and the
 * invoice "KEPADA / TO" box use the same full address. Server orders keep
 * their own copy (`orders.billingAddress`), so issued invoices never change
 * when the profile does.
 */
export const BILLING_ADDRESS_MAX_LENGTH = 1000;

export function normalizeBillingAddress(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, BILLING_ADDRESS_MAX_LENGTH)
    .trim();
}

const companyKey = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().toUpperCase() : '';

/**
 * Save the address only when it belongs to the profile's own company (or the
 * profile has no company yet), and only when it actually changed. An order
 * placed once for another company must not overwrite the saved address.
 */
export function profileBillingAddressUpdate(
  orderCompany: unknown,
  orderBillingAddress: unknown,
  profile: { to?: unknown; billingAddress?: unknown } | null | undefined,
): string | null {
  const address = normalizeBillingAddress(orderBillingAddress);
  if (!address || !profile) return null;
  const profileCompany = companyKey(profile.to);
  if (profileCompany && profileCompany !== companyKey(orderCompany)) return null;
  if (normalizeBillingAddress(profile.billingAddress) === address) return null;
  return address;
}
