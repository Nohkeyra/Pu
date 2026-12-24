import { describe, expect, it } from 'vitest';
import { SAVED_COMPANIES } from '@/constants/companies';
import { billingAddressForCompany, savedCompanyAddress } from './orderBillingAddress';

const withAddress = SAVED_COMPANIES.filter((name) => name.includes(','));
const withoutAddress = SAVED_COMPANIES.find((name) => !name.includes(','))!;

describe('billingAddressForCompany', () => {
  it('keeps an address typed by hand, whichever company is picked', () => {
    const typed = { companyName: '', billingAddress: 'Aras 5, Menara Contoh', billingAddressEdited: true };
    for (const company of [withAddress[0], withoutAddress, 'other', 'PETRONAS Carigali Sdn. Bhd.']) {
      expect(billingAddressForCompany(company, typed)).toBe('Aras 5, Menara Contoh');
    }
  });

  it('fills the address of a saved company and follows a change of company', () => {
    const first = billingAddressForCompany(withAddress[0], { companyName: '', billingAddress: '' });
    expect(first).toBe(savedCompanyAddress(withAddress[0]));
    expect(first).not.toBe('');
    const filled = { companyName: withAddress[0], billingAddress: first };
    expect(billingAddressForCompany(withAddress[1], filled)).toBe(savedCompanyAddress(withAddress[1]));
    expect(billingAddressForCompany(withoutAddress, filled)).toBe('');
    // The first company's address must not stay on another company's invoice.
    expect(billingAddressForCompany('other', filled)).toBe('');
  });

  it('keeps a profile address when the company is not a saved one', () => {
    const profile = { companyName: '', billingAddress: 'Alamat profil' };
    expect(billingAddressForCompany('other', profile)).toBe('Alamat profil');
  });

  it('treats an emptied field as not typed', () => {
    const emptied = { companyName: '', billingAddress: ' ', billingAddressEdited: true };
    expect(billingAddressForCompany(withAddress[0], emptied)).toBe(savedCompanyAddress(withAddress[0]));
  });
});
