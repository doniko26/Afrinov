import { Injectable } from '@nestjs/common';
import { ApplicationStatus, AttributeType, CategoryAttribute, Prisma } from '@prisma/client';
import { CategoriesService } from '../categories/categories.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { localize } from '../common/utils/text.util';
import { toNumber } from '../common/utils/decimal.util';
import type { Lang } from '../common/types';
import { USER_PUBLIC_SELECT, toPublicUser } from '../users/user.mapper';
import { IN_PROGRESS_STATUSES, availabilityOf } from '../orders/order.logic';

export const LISTING_CARD_INCLUDE = {
  images: { orderBy: { position: 'asc' }, take: 1 },
  _count: { select: { images: true } },
  orders: { where: { status: { in: IN_PROGRESS_STATUSES } }, select: { id: true }, take: 1 },
  city: { select: { id: true, name: true } },
  category: { select: { id: true, slug: true, name: true, color: true, icon: true } },
  seller: {
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
      accountType: true,
      ratingAvg: true,
      ratingCount: true,
      identityStatus: true,
      phoneVerifiedAt: true,
    },
  },
} satisfies Prisma.ListingInclude;

export const LISTING_DETAIL_INCLUDE = {
  images: { orderBy: { position: 'asc' } },
  orders: { where: { status: { in: IN_PROGRESS_STATUSES } }, select: { id: true }, take: 1 },
  city: { select: { id: true, name: true, region: { select: { id: true, name: true } } } },
  country: { select: { code: true, name: true, flag: true } },
  category: true,
  seller: { select: { ...USER_PUBLIC_SELECT, phone: true, whatsappNumber: true, status: true } },
} satisfies Prisma.ListingInclude;

export type ListingCardRow = Prisma.ListingGetPayload<{ include: typeof LISTING_CARD_INCLUDE }>;
export type ListingDetailRow = Prisma.ListingGetPayload<{ include: typeof LISTING_DETAIL_INCLUDE }>;

export interface PresentContext {
  lang: Lang;
  currency?: string;
  favoriteIds?: Set<string>;
  /** Candidatures actives du visiteur (offres d'emploi), par annonce. */
  applications?: Map<string, { id: string; status: ApplicationStatus }>;
  origin?: { lat: number; lng: number };
}

interface AttrOption {
  value: string;
  label: Record<string, string>;
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/** Transforme les lignes Prisma en objets prêts pour les cartes animées et la fiche annonce. */
@Injectable()
export class ListingPresenter {
  constructor(
    private readonly categories: CategoriesService,
    private readonly currencies: CurrenciesService,
  ) {}

  private price(amount: Prisma.Decimal | null, currency: string, ctx: PresentContext) {
    const n = toNumber(amount);
    if (n === null) return { price: null, displayPrice: null };
    const display =
      ctx.currency && ctx.currency !== currency ? this.currencies.convertSync(n, currency, ctx.currency) : null;
    return {
      price: { amount: n, currency },
      displayPrice: display !== null ? { amount: display, currency: ctx.currency!, approximate: true } : null,
    };
  }

  formatAttributes(values: Prisma.JsonValue, defs: CategoryAttribute[], lang: Lang, onlyCard = false) {
    const obj = (values ?? {}) as Record<string, unknown>;
    return defs
      .filter((d) => obj[d.key] !== undefined && (!onlyCard || d.showOnCard))
      .map((d) => {
        const raw = obj[d.key];
        const options = (d.options as AttrOption[] | null) ?? [];
        let display: string;
        if (d.type === AttributeType.SELECT) display = localize(options.find((o) => o.value === raw)?.label, lang) || String(raw);
        else if (d.type === AttributeType.MULTI_SELECT)
          display = (raw as string[]).map((v) => localize(options.find((o) => o.value === v)?.label, lang) || v).join(', ');
        else if (d.type === AttributeType.BOOLEAN) display = raw ? '✓' : '✗';
        else display = `${raw}${d.unit ? ` ${d.unit}` : ''}`;
        return { key: d.key, label: localize(d.label, lang), value: raw, display, type: d.type };
      });
  }

  async cards(rows: ListingCardRow[], ctx: PresentContext) {
    await this.currencies.warm();
    return Promise.all(rows.map((r) => this.card(r, ctx)));
  }

  async card(l: ListingCardRow, ctx: PresentContext) {
    const now = new Date();
    const defs = await this.categories.attributesFor(l.categoryId).catch(() => []);
    const cover = l.images[0];
    return {
      id: l.id,
      reference: l.reference,
      type: l.type,
      status: l.status,
      availability: availabilityOf(l.status, l.orders?.length ?? 0),
      title: l.title,
      ...this.price(l.priceAmount, l.currencyCode, ctx),
      priceUnit: l.priceUnit,
      isNegotiable: l.isNegotiable,
      condition: l.condition,
      cover: cover ? { url: cover.url, thumbUrl: cover.thumbUrl, width: cover.width, height: cover.height } : null,
      imagesCount: l._count.images,
      category: { id: l.category.id, slug: l.category.slug, name: localize(l.category.name, ctx.lang), color: l.category.color, icon: l.category.icon },
      city: l.city,
      neighborhood: l.neighborhood,
      highlights: this.formatAttributes(l.attributes, defs, ctx.lang, true),
      badges: {
        featured: Boolean(l.featuredUntil && l.featuredUntil > now),
        urgent: Boolean(l.urgentUntil && l.urgentUntil > now),
        delivery: l.deliveryAvailable,
        pro: l.seller.accountType === 'PROFESSIONAL',
        verifiedSeller: l.seller.identityStatus === 'VERIFIED',
        verifiedPhone: Boolean(l.seller.phoneVerifiedAt),
      },
      seller: {
        id: l.seller.id,
        displayName: l.seller.displayName,
        avatarUrl: l.seller.avatarUrl,
        rating: { average: Math.round(l.seller.ratingAvg * 10) / 10, count: l.seller.ratingCount },
      },
      isFavorite: ctx.favoriteIds?.has(l.id) ?? false,
      myApplication: ctx.applications?.get(l.id) ?? null,
      distanceKm:
        ctx.origin && l.latitude !== null && l.longitude !== null
          ? distanceKm(ctx.origin, { lat: l.latitude, lng: l.longitude })
          : null,
      stats: { views: l.viewCount, favorites: l.favoriteCount },
      publishedAt: l.publishedAt,
      bumpedAt: l.bumpedAt,
      expiresAt: l.expiresAt,
    };
  }

  async detail(
    l: ListingDetailRow,
    ctx: PresentContext & { viewerId?: string; isStaff?: boolean; canModerate?: boolean; myOrder?: { id: string; reference: string; status: string } | null },
  ) {
    await this.currencies.warm();
    const now = new Date();
    const isOwner = ctx.viewerId === l.sellerId;
    const [defs, chain] = await Promise.all([
      this.categories.attributesFor(l.categoryId).catch(() => []),
      this.categories.ancestors(l.categoryId).catch(() => []),
    ]);
    const precise = isOwner || ctx.isStaff;
    // position approximative (~1 km) pour protéger l'adresse exacte du vendeur
    const round = (v: number | null) => (v === null ? null : precise ? v : Math.round(v * 100) / 100);
    const hasPhone = Boolean(l.contactPhone ?? l.seller.phone);
    return {
      id: l.id,
      reference: l.reference,
      type: l.type,
      status: l.status,
      availability: availabilityOf(l.status, l.orders?.length ?? 0),
      /** ma commande sur cette annonce : l'écran propose de la suivre au lieu de racheter */
      myOrder: ctx.myOrder ?? null,
      title: l.title,
      description: l.description,
      ...this.price(l.priceAmount, l.currencyCode, ctx),
      priceUnit: l.priceUnit,
      isNegotiable: l.isNegotiable,
      condition: l.condition,
      quantity: l.quantity,
      attributes: this.formatAttributes(l.attributes, defs, ctx.lang),
      rawAttributes: isOwner ? l.attributes : undefined,
      images: l.images.map((i) => ({
        id: i.id,
        url: i.url,
        thumbUrl: i.thumbUrl,
        width: i.width,
        height: i.height,
        roomLabel: i.roomLabel,
        caption: i.caption,
        position: i.position,
      })),
      category: { id: l.category.id, slug: l.category.slug, name: localize(l.category.name, ctx.lang), color: l.category.color },
      breadcrumb: chain.map((c) => ({ id: c.id, slug: c.slug, name: localize(c.name, ctx.lang) })),
      location: {
        country: { code: l.country.code, name: localize(l.country.name, ctx.lang), flag: l.country.flag },
        city: { id: l.city.id, name: l.city.name },
        region: l.city.region,
        neighborhood: l.neighborhood,
        landmark: l.landmark,
        latitude: round(l.latitude),
        longitude: round(l.longitude),
        approximate: !precise,
      },
      seller: toPublicUser(l.seller),
      contact: {
        allowMessages: l.allowMessages,
        phoneAvailable: l.showPhone && hasPhone,
        whatsappAvailable: l.showPhone && Boolean(l.seller.whatsappNumber),
        contactPhone: isOwner ? l.contactPhone : undefined,
        showPhone: isOwner ? l.showPhone : undefined,
      },
      deliveryAvailable: l.deliveryAvailable,
      badges: {
        featured: Boolean(l.featuredUntil && l.featuredUntil > now),
        urgent: Boolean(l.urgentUntil && l.urgentUntil > now),
      },
      stats: { views: l.viewCount, favorites: l.favoriteCount, contacts: isOwner ? l.contactCount : undefined },
      isOwner,
      canDeleteImages: isOwner || Boolean(ctx.canModerate),
      isFavorite: ctx.favoriteIds?.has(l.id) ?? false,
      myApplication: ctx.applications?.get(l.id) ?? null,
      moderation: isOwner || ctx.isStaff ? { rejectionReason: l.rejectionReason, isFlagged: l.isFlagged, flagReasons: ctx.isStaff ? l.flagReasons : undefined } : undefined,
      publishedAt: l.publishedAt,
      updatedAt: l.updatedAt,
      expiresAt: l.expiresAt,
      soldAt: l.soldAt,
    };
  }
}
