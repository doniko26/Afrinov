import type { Prisma, User } from '@prisma/client';
import { maskPhone } from '../common/utils/text.util';
import { realEmail } from '../common/utils/pin.util';
import { computeTrust } from '../trust/trust.logic';

export const USER_PUBLIC_SELECT = {
  id: true,
  displayName: true,
  avatarUrl: true,
  accountType: true,
  ratingAvg: true,
  ratingCount: true,
  identityStatus: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  createdAt: true,
  lastSeenAt: true,
  city: { select: { id: true, name: true } },
  countryCode: true,
  shop: { select: { id: true, name: true, slug: true, logoUrl: true, isVerified: true } },
} satisfies Prisma.UserSelect;

export type PublicUserRow = Prisma.UserGetPayload<{ select: typeof USER_PUBLIC_SELECT }>;

/** Carte vendeur publique : jamais d'e-mail ni de téléphone en clair. */
export function toPublicUser(u: PublicUserRow) {
  return {
    id: u.id,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    accountType: u.accountType,
    rating: { average: Math.round(u.ratingAvg * 10) / 10, count: u.ratingCount },
    badges: {
      identityVerified: u.identityStatus === 'VERIFIED',
      emailVerified: Boolean(u.emailVerifiedAt),
      phoneVerified: Boolean(u.phoneVerifiedAt),
      proShop: Boolean(u.shop?.isVerified),
    },
    city: u.city,
    countryCode: u.countryCode,
    shop: u.shop,
    memberSince: u.createdAt,
    lastSeenAt: u.lastSeenAt,
    trust: computeTrust({
      identityVerified: u.identityStatus === 'VERIFIED',
      phoneVerified: Boolean(u.phoneVerifiedAt),
      emailVerified: Boolean(u.emailVerifiedAt),
      proShopVerified: Boolean(u.shop?.isVerified),
      ratingAvg: u.ratingAvg,
      ratingCount: u.ratingCount,
      createdAt: u.createdAt,
      lastSeenAt: u.lastSeenAt,
    }),
  };
}

type PrivateUser = User & {
  roles?: { role: { key: string; name?: string } }[];
  city?: { id: string; name: string } | null;
  shop?: { id: string; name: string; slug: string; logoUrl: string | null; isVerified: boolean } | null;
};

/** Profil complet de l'utilisateur connecté. */
export function toPrivateUser(u: PrivateUser) {
  return {
    id: u.id,
    // compte créé avec le seul numéro : pas d'e-mail (l'adresse interne de remplacement ne sort jamais)
    email: realEmail(u.email),
    hasEmail: Boolean(realEmail(u.email)),
    // sans e-mail, le numéro vérifié par WhatsApp tient lieu de confirmation : l'application n'a pas d'adresse à faire confirmer
    emailVerified: Boolean(u.emailVerifiedAt) || (!realEmail(u.email) && Boolean(u.phoneVerifiedAt)),
    hasPin: Boolean(u.pinHash),
    phone: u.phone,
    phoneMasked: maskPhone(u.phone),
    phoneVerified: Boolean(u.phoneVerifiedAt),
    whatsappNumber: u.whatsappNumber,
    firstName: u.firstName,
    lastName: u.lastName,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    bio: u.bio,
    jobTitle: u.jobTitle,
    addressLine: u.addressLine,
    neighborhood: u.neighborhood,
    postalCode: u.postalCode,
    accountType: u.accountType,
    status: u.status,
    locale: u.locale,
    preferredCurrencyCode: u.preferredCurrencyCode,
    countryCode: u.countryCode,
    cityId: u.cityId,
    showPhone: u.showPhone,
    identityStatus: u.identityStatus,
    rating: { average: Math.round(u.ratingAvg * 10) / 10, count: u.ratingCount },
    hasPassword: Boolean(u.passwordHash),
    googleLinked: Boolean(u.googleId),
    roles: u.roles?.map((r) => r.role.key) ?? [],
    roleDetails: u.roles?.map((r) => ({ key: r.role.key, name: r.role.name ?? r.role.key })) ?? [],
    city: u.city ?? null,
    lastLoginAt: u.lastLoginAt,
    shop: u.shop ?? null,
    createdAt: u.createdAt,
    trust: computeTrust({
      identityVerified: u.identityStatus === 'VERIFIED',
      phoneVerified: Boolean(u.phoneVerifiedAt),
      emailVerified: Boolean(u.emailVerifiedAt),
      proShopVerified: Boolean(u.shop?.isVerified),
      ratingAvg: u.ratingAvg,
      ratingCount: u.ratingCount,
      createdAt: u.createdAt,
      lastSeenAt: u.lastSeenAt ?? u.lastLoginAt,
    }),
  };
}
