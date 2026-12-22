import { ListingType, PriceUnit } from '@prisma/client';

/** Ce qui empêche un brouillon d'être publié (mêmes règles que `ListingsService.publish`). */
export type DraftIssue = { code: 'photos'; count: number } | { code: 'price' } | { code: 'attribute'; attr: string };

export interface DraftCheckInput {
  type: ListingType;
  imagesCount: number;
  minImages: number;
  priceRequired: boolean;
  priceAmount: number | null | undefined;
  priceUnit?: PriceUnit | null;
  /** Champs obligatoires de la catégorie (clé + libellé déjà traduit) et valeurs saisies. */
  requiredAttributes?: { key: string; label: string }[];
  attributes?: Record<string, unknown> | null;
}

const PRICED: ListingType[] = [ListingType.SALE, ListingType.RENT];

export function draftIssues(i: DraftCheckInput): DraftIssue[] {
  const out: DraftIssue[] = [];
  // une demande (« je recherche ») n'a pas de bien à photographier
  if (i.type !== ListingType.WANTED && i.imagesCount < i.minImages) out.push({ code: 'photos', count: i.minImages - i.imagesCount });
  if (i.priceRequired && PRICED.includes(i.type) && i.priceUnit !== PriceUnit.ON_QUOTE && (i.priceAmount === null || i.priceAmount === undefined)) out.push({ code: 'price' });
  for (const a of i.requiredAttributes ?? []) {
    const v = (i.attributes ?? {})[a.key];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) out.push({ code: 'attribute', attr: a.label });
  }
  return out;
}

/** Clé de notification (notifications.nudge.<clé>) qui dit au vendeur exactement ce qu'il reste à faire. */
export function draftNudgeKey(issues: DraftIssue[]): { key: string; params: Record<string, string | number> } {
  const first = issues[0];
  if (!first) return { key: 'nudge.draft', params: {} };
  if (first.code === 'photos') return { key: 'nudge.draftPhotos', params: { count: first.count } };
  if (first.code === 'price') return { key: 'nudge.draftPrice', params: {} };
  return { key: 'nudge.draftAttr', params: { attr: first.attr } };
}
