import { DEFAULT_MENU_ITEMS } from './menu.ts';

/**
 * Dish text the app once shipped, copied into the live menu, and has corrected since.
 * Only these exact words are replaced on reading: anything an admin wrote stays.
 */
const RETIRED_TEXT = new Map<string, { descBm?: string; descEn?: string }>([
  ['mee_kari_sarapan', {
    descBm: 'Mi kuning dalam kuah kari santan pekat bersama tauhu pok, kerang & telur',
    descEn: 'Yellow noodles in rich curry gravy with tofu puffs, cockles & egg',
  }],
  ['mee_kari_petang', {
    descBm: 'Mi kari berkuah pekat santan bersama tauhu pok dan telur',
    descEn: 'Rich coconut curry noodles with bean curd puffs, fishcake & egg',
  }],
  ['pisang_goreng_crisp', { descBm: 'Pisang goreng bertepung rangup rangup manis keemasan' }],
  ['kuih_muih_campur_sarapan', { descEn: 'Assorted traditional Malay sweet and savory hand-crafted kuih (2 pcs)' }],
]);

export function correctRetiredMenuText<T extends { id: string; descBm?: unknown; descEn?: unknown }>(item: T): T {
  const retired = RETIRED_TEXT.get(item.id);
  const current = retired && DEFAULT_MENU_ITEMS.find((entry) => entry.id === item.id);
  if (!retired || !current) return item;
  const isOldBm = retired.descBm !== undefined && item.descBm === retired.descBm;
  const isOldEn = retired.descEn !== undefined && item.descEn === retired.descEn;
  if (!isOldBm && !isOldEn) return item;
  return {
    ...item,
    ...(isOldBm ? { descBm: current.descBm } : {}),
    ...(isOldEn ? { descEn: current.descEn } : {}),
  };
}
