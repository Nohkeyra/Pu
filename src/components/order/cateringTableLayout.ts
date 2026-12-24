/** Presentation-only dimensions in scene units; never used for order quantities. */
export interface CateringPreviewItem {
  id: string;
  name?: string;
  image?: string;
  drink: boolean;
  bowl?: boolean;
}

const PAPER_BOWL_DISHES = new Set([
  'asam_laksa', 'laksa_johor', 'mee_kari', 'mee_rebus', 'mee_soto',
  'mee_soto_ayam', 'soto_ayam', 'soto_ayam_nasi_impit', 'lontong_singapore', 'bubur_ayam',
  'asam_pedas', 'kari_kambing', 'masak_lemak_cili_api', 'ayam_kurma', 'pucuk_paku_masak_lemak',
]);

export function usesPaperBowl({ id, nameBm, nameEn }: { id?: string; nameBm?: string; nameEn?: string }) {
  return [id, nameBm, nameEn].some(value => {
    const key = value?.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/_(sarapan|petang)$/, '');
    return key !== undefined && PAPER_BOWL_DISHES.has(key);
  });
}

export const TABLE_PAGE_SIZE = 6;
export const TABLE_TOP = 0.045;
export const ROW_PITCH = 3.45;
export const COLUMN_PITCH = 3.35;

export function cateringTableLayout(count: number) {
  const visible = Math.max(1, Math.min(TABLE_PAGE_SIZE, count));
  const columns = Math.min(2, visible);
  const rows = Math.ceil(visible / columns);
  const width = columns * COLUMN_PITCH + 1.1;
  const depth = rows * ROW_PITCH + 0.65;
  return {
    width, depth, runnerWidth: width - 0.96,
    positions: Array.from({ length: visible }, (_, i): [number, number, number] => {
      const row = Math.floor(i / columns);
      const inRow = Math.min(columns, visible - row * columns);
      return [(i % columns - (inRow - 1) / 2) * COLUMN_PITCH, TABLE_TOP,
        (row - (rows - 1) / 2) * ROW_PITCH];
    }),
  };
}

export function cateringTablePages(items: readonly CateringPreviewItem[]) {
  const pages: CateringPreviewItem[][] = [];
  for (let i = 0; i < items.length; i += TABLE_PAGE_SIZE) pages.push(items.slice(i, i + TABLE_PAGE_SIZE));
  return pages.length ? pages : [[]];
}
