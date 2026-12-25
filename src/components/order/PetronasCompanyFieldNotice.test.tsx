import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PetronasCompanyFieldNotice } from './PetronasCompanyFieldNotice';

const render = (companyValue: string) =>
  renderToStaticMarkup(<PetronasCompanyFieldNotice companyValue={companyValue} language="bm" onSelectCanonical={() => {}} />);

describe('PETRONAS question under the company field', () => {
  it('does not ask a Putrajaya company about an unrelated PETRONAS name', () => {
    expect(render('Putrajaya Homes Sdn Bhd')).toBe('');
    expect(render('Gas District Cooling (Putrajaya) Sdn Bhd')).toBe('');
  });

  it('still asks about a near match, also when only the address says Putrajaya', () => {
    const html = render('KLCC Projeks Sdn Bhd, Level 4, Menara PjH, 62100 Putrajaya');
    expect(html).toContain('petronas-code-candidates');
    expect(html).toContain('KLCC PROJEKS SERVICES SDN. BHD.');
  });

  it('still shows the code of an exact legal name', () => {
    expect(render('KLCC (Holdings) Sdn Bhd')).toContain('petronas-code-verified');
  });
});
