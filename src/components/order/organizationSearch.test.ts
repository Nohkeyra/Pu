import { describe, expect, it } from 'vitest';
import { SAVED_COMPANIES } from '@/constants/companies';
import { PETRONAS_COMPANIES } from '@/constants/petronasCompanyCodes';
import { resolveVerifiedPetronasCode } from '@/lib/petronasAutofill';
import { buildOrganizationOptions, filterOrganizationOptions, normaliseSearchText } from './organizationSearch';

const options = buildOrganizationOptions(SAVED_COMPANIES, PETRONAS_COMPANIES, (value) => resolveVerifiedPetronasCode(value).companyCode);
const titles = (query: string) => filterOrganizationOptions(options, query).map((option) => option.title);

describe('organization search', () => {
  it('keeps the stored values of every saved panel and PETRONAS entity', () => {
    expect(options).toHaveLength(SAVED_COMPANIES.length + PETRONAS_COMPANIES.length);
    expect(options.map((option) => option.value)).toEqual([...SAVED_COMPANIES, ...PETRONAS_COMPANIES.map((entity) => entity.name)]);
    expect(options[0]).toMatchObject({ title: 'Putrajaya Holdings Sdn Bhd', group: 'panel' });
    expect(options[0].detail).toContain('Suasana PjH');
  });

  it('shows everything for an empty query', () => {
    expect(filterOrganizationOptions(options, '   ')).toHaveLength(options.length);
  });

  it('matches every typed word, in any case and with any punctuation', () => {
    expect(titles('putrajaya holdings')).toEqual(['Putrajaya Holdings Sdn Bhd', 'Putrajaya Holdings Sdn Bhd']);
    expect(titles('KLCC procurement')).toEqual(['KLCC (Holdings) Sdn Bhd']);
    expect(titles('pmsb')).toEqual(['Putrajaya Management Sdn. Bhd (PMSB)']);
    expect(normaliseSearchText('Sdn. Bhd (PMSB)')).toBe('sdn bhd pmsb');
  });

  it('finds a PETRONAS entity by its company code or its name', () => {
    const dagangan = PETRONAS_COMPANIES.find((entity) => entity.code === '0002')!;
    expect(filterOrganizationOptions(options, '0002').map((option) => option.value)).toContain(dagangan.name);
    expect(titles('petronas dagangan')).toContain(dagangan.name);
  });

  it('finds saved panels by their verified PETRONAS code, and never a fuzzy match', () => {
    const klcc = filterOrganizationOptions(options, '0030');
    expect(klcc.filter((option) => option.group === 'panel').map((option) => option.title))
      .toEqual(['KLCC (Holdings) Sdn Bhd', 'KLCC (Holdings) Sdn Bhd', 'KLCC (Holdings) Sdn Bhd']);
    // Lookalikes the rules forbid matching keep no code.
    for (const title of ['Putrajaya Holdings Sdn Bhd', 'KLCC Projects Services Sdn Bhd', 'Gas District Cooling (Putrajaya) Sdn Bhd']) {
      expect(options.filter((option) => option.title === title).every((option) => option.code === undefined)).toBe(true);
    }
  });

  it('returns nothing when no option has every word', () => {
    expect(titles('putrajaya zzz')).toEqual([]);
  });
});
