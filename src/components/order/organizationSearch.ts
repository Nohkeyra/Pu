import type { PetronasCompany } from '@/constants/petronasCompanyCodes';

export interface OrganizationOption {
  /** The value stored in the order, unchanged from the previous select. */
  value: string;
  title: string;
  detail?: string;
  code?: string;
  group: 'panel' | 'petronas';
}

/**
 * Saved panels are stored as "Name, address"; PETRONAS entities carry a
 * 4-character code. A saved panel gets a code only from `verifiedCode`, the
 * same strict exact-entity check the order uses, so a search by code never
 * suggests a code the order would not keep.
 */
export function buildOrganizationOptions(
  panels: readonly string[],
  petronas: readonly PetronasCompany[],
  verifiedCode: (value: string) => string = () => '',
): OrganizationOption[] {
  return [
    ...panels.map((value): OrganizationOption => {
      const [title, ...address] = value.split(', ');
      return { value, title, detail: address.join(', ') || undefined, code: verifiedCode(value) || undefined, group: 'panel' };
    }),
    ...petronas.map((entity): OrganizationOption => ({
      value: entity.name,
      title: entity.name,
      code: entity.code,
      group: 'petronas',
    })),
  ];
}

/** Lower case, no accents, and punctuation treated as spaces, so "sdn. bhd" finds "Sdn Bhd". */
export function normaliseSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Keeps the options that contain every typed word in their name, address or
 * code, in their original order. An empty query keeps every option.
 */
export function filterOrganizationOptions(
  options: readonly OrganizationOption[],
  query: string,
): OrganizationOption[] {
  const words = normaliseSearchText(query).split(' ').filter(Boolean);
  if (words.length === 0) return [...options];
  return options.filter((option) => {
    const haystack = normaliseSearchText([option.title, option.detail, option.code].filter(Boolean).join(' '));
    return words.every((word) => haystack.includes(word));
  });
}
