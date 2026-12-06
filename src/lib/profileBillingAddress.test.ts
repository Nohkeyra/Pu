import { describe, expect, it } from 'vitest';
import { BILLING_ADDRESS_MAX_LENGTH, normalizeBillingAddress, profileBillingAddressUpdate } from './profileBillingAddress';

const KPS = 'KLCC PROJEKS SERVICES SDN. BHD.';

describe('normalizeBillingAddress', () => {
  it('keeps one tidy line per address line', () => {
    expect(normalizeBillingAddress('  Level 4,  City Point \n\n Kompleks Dayabumi \n 50050 Kuala Lumpur ')).toBe(
      'Level 4, City Point\nKompleks Dayabumi\n50050 Kuala Lumpur',
    );
  });

  it('returns empty for non-strings and caps the length', () => {
    expect(normalizeBillingAddress(undefined)).toBe('');
    expect(normalizeBillingAddress({ line: 'x' })).toBe('');
    expect(normalizeBillingAddress('A'.repeat(2000))).toHaveLength(BILLING_ADDRESS_MAX_LENGTH);
  });
});

describe('profileBillingAddressUpdate', () => {
  it('saves the first address for the profile company', () => {
    expect(profileBillingAddressUpdate(KPS, 'Alamat penuh', { to: KPS })).toBe('Alamat penuh');
  });

  it('saves when the profile has no company yet', () => {
    expect(profileBillingAddressUpdate(KPS, 'Alamat penuh', {})).toBe('Alamat penuh');
  });

  it('matches company names regardless of case and spacing', () => {
    expect(profileBillingAddressUpdate('klcc projeks  services sdn. bhd.', 'Alamat baru', { to: KPS, billingAddress: 'Alamat lama' })).toBe('Alamat baru');
  });

  it('never overwrites the saved address with an order for another company', () => {
    expect(profileBillingAddressUpdate('SYARIKAT LAIN SDN. BHD.', 'Alamat lain', { to: KPS, billingAddress: 'Alamat KPS' })).toBeNull();
  });

  it('skips unchanged, blank or missing data', () => {
    expect(profileBillingAddressUpdate(KPS, ' Alamat  penuh ', { to: KPS, billingAddress: 'Alamat penuh' })).toBeNull();
    expect(profileBillingAddressUpdate(KPS, '   ', { to: KPS })).toBeNull();
    expect(profileBillingAddressUpdate(KPS, 'Alamat penuh', null)).toBeNull();
  });
});
