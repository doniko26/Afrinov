import { ListingStatus, ListingType, PriceUnit, Prisma } from '@prisma/client';

/** Règles des alertes « demande → offres » (annonces « je recherche »). */
export interface WantedInput {
  sellerId: string;
  countryCode: string;
  cityId: string;
  priceUnit: PriceUnit;
  /** budget converti dans la devise pivot ; null = budget à discuter */
  priceInPivot: Prisma.Decimal | number | null;
  attributes: unknown;
}

export interface AttributeRule {
  key: string;
  type: string;
  isRequired: boolean;
}

/**
 * Levé quand une annonce passe en ligne : les alertes de demandes ne touchent la base qu'à ce moment-là
 * (l'API reste éveillée en continu, une vérification à vide empêcherait Neon de se mettre en veille).
 * Vrai au démarrage pour rattraper ce qui aurait été manqué pendant un redémarrage.
 */
export const offerSignal = { pending: true };

/** Offres qui répondent à la demande : même catégorie, même ville, dans le budget, mêmes critères obligatoires. */
export function wantedMatchWhere(
  wanted: WantedInput,
  categoryIds: string[],
  categoryTypes: ListingType[],
  attributes: AttributeRule[],
): Prisma.ListingWhereInput {
  const and: Prisma.ListingWhereInput[] = [
    { status: ListingStatus.ACTIVE, deletedAt: null },
    { seller: { status: { in: ['ACTIVE', 'PENDING_VERIFICATION'] } } },
    { categoryId: { in: categoryIds } },
    { type: { in: categoryTypes.filter((t) => t !== ListingType.WANTED) } },
    { countryCode: wanted.countryCode, cityId: wanted.cityId },
    { NOT: { sellerId: wanted.sellerId } },
  ];
  // budget : on compare des prix de même unité (loyer mensuel avec loyer mensuel), les « sur devis » restent visibles
  if (wanted.priceInPivot !== null) {
    and.push({
      OR: [
        { priceInPivot: null },
        { priceUnit: PriceUnit.ON_QUOTE },
        { priceUnit: wanted.priceUnit, priceInPivot: { lte: wanted.priceInPivot } },
      ],
    });
  }
  // critères obligatoires à choix unique (type de bien…) ; « autre » ne filtre rien
  const values = (wanted.attributes ?? {}) as Record<string, unknown>;
  for (const a of attributes) {
    const value = values[a.key];
    if (a.isRequired && a.type === 'SELECT' && typeof value === 'string' && value !== 'other') {
      and.push({ attributes: { path: [a.key], equals: value } });
    }
  }
  return { AND: and };
}
