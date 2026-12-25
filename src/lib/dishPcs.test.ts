import { describe, expect, it } from 'vitest';
import { DEFAULT_MENU_ITEMS } from '@/constants/menu';
import { orderMenuGroups } from './customerOrderDetails';
import { MAX_PCS, splitPcs, startPcs, withPcs } from './dishPcs';
import { buildMenuByMeal } from './menuByMeal';
import { restoreReorderMenu } from './reorderRestoration';

const kuih = DEFAULT_MENU_ITEMS.find((item) => item.id === 'kuih_muih_campur_sarapan')!;
const plain = DEFAULT_MENU_ITEMS.find((item) => item.id === 'nasi_lemak_biasa')!;

describe('pieces per person', () => {
  it('writes the number into the name and reads it back', () => {
    expect(withPcs('Kuih Muih Campur', 4)).toBe('Kuih Muih Campur (4 pcs per pax)');
    expect(splitPcs('Kuih Muih Campur (4 pcs per pax)')).toEqual({ name: 'Kuih Muih Campur', pcs: 4 });
    expect(splitPcs('Nasi Lemak (telur)')).toEqual({ name: 'Nasi Lemak (telur)' });
  });

  it.each([undefined, null, 0, -1, 2.5, MAX_PCS + 1, '4', NaN])('leaves the name alone for %s', (pcs) => {
    expect(withPcs('Kuih Muih Campur', pcs)).toBe('Kuih Muih Campur');
  });

  it('starts at the pieces the price covers, and only for a dish counted by the piece', () => {
    expect(kuih).toMatchObject({ price: 3.5, pricePcs: 2 });
    expect(startPcs(kuih, kuih).pcsPerPax).toBe(2);
    expect(startPcs({ ...kuih, pcsPerPax: 5 }, kuih).pcsPerPax).toBe(5);
    expect(startPcs({ ...kuih, pcsPerPax: 99 }, kuih).pcsPerPax).toBe(2);
    expect(startPcs({ ...plain, pcsPerPax: 5 }, plain)).not.toHaveProperty('pcsPerPax');
  });

  it('stays one dish in every reading of the menu text', () => {
    const menu = 'Sarapan: Nasi Lemak Biasa, Kuih Muih Campur (4 pcs per pax) | Minuman: Teh Tarik';
    expect(orderMenuGroups({ menu, meals: ['breakfast'] })[0].items).toEqual(['Nasi Lemak Biasa', 'Kuih Muih Campur (4 pcs per pax)']);
    expect(buildMenuByMeal({ meals: ['breakfast', 'lunch'], dishes: [{ ...kuih, pcsPerPax: 4 }] })).toEqual({ breakfast: 'Kuih Muih Campur (4 pcs per pax)' });
  });

  it('comes back when the same menu is ordered again; an old order starts at the usual number', () => {
    const again = (menu: string) => restoreReorderMenu({ menu }, DEFAULT_MENU_ITEMS);
    expect(again('Sarapan: Kuih Muih Campur (4 pcs per pax)')).toMatchObject({ dishes: [{ id: kuih.id, pcsPerPax: 4 }], customMenu: '' });
    expect(again('Sarapan: Kuih Muih Campur')).toMatchObject({ dishes: [{ id: kuih.id, pcsPerPax: 2 }], customMenu: '' });
    expect(again('Sarapan: Kuih Lama (4 pcs per pax)')).toEqual({ dishes: [], customMenu: 'Kuih Lama (4 pcs per pax)' });
  });
});
