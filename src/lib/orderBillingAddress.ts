import { SAVED_COMPANIES } from '../constants/companies.js';

/** Address part of a saved company entry ("Name, address"), or '' when it has none. */
export function savedCompanyAddress(company: string): string {
  if (!SAVED_COMPANIES.includes(company) || !company.includes(',')) return '';
  return company.slice(company.indexOf(',') + 1).trim();
}

/**
 * Billing address after the customer picks a company. An address typed by hand always stays.
 * Otherwise a saved company brings its own address (or clears the last company's), and any
 * other company keeps what is there unless it came from a saved company picked before.
 */
export function billingAddressForCompany(
  company: string,
  current: { companyName: string; billingAddress: string; billingAddressEdited?: boolean },
): string {
  if (current.billingAddressEdited && current.billingAddress.trim()) return current.billingAddress;
  if (SAVED_COMPANIES.includes(company)) return savedCompanyAddress(company);
  const previous = savedCompanyAddress(current.companyName);
  return previous && previous === current.billingAddress.trim() ? '' : current.billingAddress;
}
