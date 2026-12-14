import { Injectable } from '@nestjs/common';
import { ApplicationStatus, AttributeType, CategoryAttribute, ListingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PacksService } from '../packs/packs.service';
import { CategoriesService } from '../categories/categories.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { E } from '../common/errors';
import { paginate } from '../common/dto/pagination.dto';
import type { Lang } from '../common/types';
import { distanceKm, LISTING_CARD_INCLUDE, ListingPresenter } from './listing.presenter';
import { SearchListingsDto } from './dto/listings.dto';

const NEAREST_CANDIDATES = 600;

/**
 * Moteur de recherche des annonces :
 * texte, catégorie (+ sous-catégories), type, pays/région/ville, prix multi-devise,
 * rayon GPS, attributs dynamiques, état, vendeur pro/particulier, tri.
 */
@Injectable()
export class ListingsSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoriesService,
    private readonly currencies: CurrenciesService,
    private readonly presenter: ListingPresenter,
    private readonly packs: PacksService,
  ) {}

  async buildWhere(q: SearchListingsDto, defaultCurrency?: string): Promise<Prisma.ListingWhereInput> {
    const and: Prisma.ListingWhereInput[] = [
      { status: ListingStatus.ACTIVE, deletedAt: null },
      { seller: { status: { in: ['ACTIVE', 'PENDING_VERIFICATION'] } } },
    ];

    if (q.q) {
      const terms = q.q.trim().split(/\s+/).filter((t) => t.length > 1).slice(0, 6);
      for (const t of terms) {
        and.push({
          OR: [
            { title: { contains: t, mode: 'insensitive' } },
            { description: { contains: t, mode: 'insensitive' } },
            { reference: { equals: t.toUpperCase() } },
          ],
        });
      }
    }

    let attributeDefs: CategoryAttribute[] = [];
    if (q.category) {
      const cat = await this.categories.getBySlug(q.category).catch(() => this.categories.getById(q.category!));
      and.push({ categoryId: { in: await this.categories.descendantIds(cat.id) } });
      attributeDefs = await this.categories.attributesFor(cat.id);
    }

    if (q.type) and.push({ type: q.type });
    if (q.countryCode) and.push({ countryCode: q.countryCode.toUpperCase() });
    if (q.cityId) and.push({ cityId: q.cityId });
    if (q.regionId) and.push({ city: { regionId: q.regionId } });
    if (q.sellerId) and.push({ sellerId: q.sellerId });
    if (q.shopId) and.push({ shopId: q.shopId });
    if (q.condition?.length) and.push({ condition: { in: q.condition } });
    if (q.sellerType) and.push({ seller: { accountType: q.sellerType } });
    if (q.deliveryAvailable) and.push({ deliveryAvailable: true });
    if (q.negotiable) and.push({ isNegotiable: true });
    if (q.urgent) and.push({ urgentUntil: { gt: new Date() } });

    // prix : bornes converties dans la devise pivot → comparables entre XOF, GNF, NGN…
    if (q.minPrice !== undefined || q.maxPrice !== undefined) {
      const cur = (q.priceCurrency ?? defaultCurrency ?? (await this.currencies.pivotCode())).toUpperCase();
      await this.currencies.assertSupported(cur);
      const range: Prisma.DecimalNullableFilter = {};
      if (q.minPrice !== undefined) range.gte = await this.currencies.toPivot(q.minPrice, cur);
      if (q.maxPrice !== undefined) range.lte = await this.currencies.toPivot(q.maxPrice, cur);
      and.push({ priceInPivot: range });
    }

    // rayon : boîte englobante (index lat/lng), distance exacte calculée ensuite
    if (q.lat !== undefined && q.lng !== undefined) {
      const r = q.radiusKm ?? 25;
      const dLat = r / 111;
      const dLng = r / (111 * Math.max(Math.cos((q.lat * Math.PI) / 180), 0.01));
      and.push({
        latitude: { gte: q.lat - dLat, lte: q.lat + dLat },
        longitude: { gte: q.lng - dLng, lte: q.lng + dLng },
      });
    }

    if (q.filters) and.push(...this.attributeFilters(q.filters, attributeDefs));
    return { AND: and };
  }

  private attributeFilters(raw: string, defs: CategoryAttribute[]): Prisma.ListingWhereInput[] {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw E.badRequest('errors.common.validation', undefined, ['filters: JSON invalide']);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
    const out: Prisma.ListingWhereInput[] = [];
    const defByKey = new Map(defs.map((d) => [d.key, d]));
    for (const [key, value] of Object.entries(parsed).slice(0, 20)) {
      if (!/^[a-z][a-z0-9_]{1,40}$/.test(key)) continue;
      const def = defByKey.get(key);
      if (defs.length && (!def || !def.isFilterable)) continue; // seuls les attributs filtrables
      const path = [key];
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const range = value as { min?: number; max?: number };
        if (range.min !== undefined && Number.isFinite(Number(range.min)))
          out.push({ attributes: { path, gte: Number(range.min) } });
        if (range.max !== undefined && Number.isFinite(Number(range.max)))
          out.push({ attributes: { path, lte: Number(range.max) } });
      } else if (Array.isArray(value)) {
        const values = value.filter((v) => ['string', 'number', 'boolean'].includes(typeof v)).slice(0, 20);
        if (!values.length) continue;
        if (def?.type === AttributeType.MULTI_SELECT) {
          out.push({ OR: values.map((v) => ({ attributes: { path, array_contains: [v] } })) });
        } else {
          out.push({ OR: values.map((v) => ({ attributes: { path, equals: v as string | number | boolean } })) });
        }
      } else if (['string', 'number', 'boolean'].includes(typeof value)) {
        if (def?.type === AttributeType.MULTI_SELECT) out.push({ attributes: { path, array_contains: [value as string] } });
        else out.push({ attributes: { path, equals: value as string | number | boolean } });
      }
    }
    return out;
  }

  private orderBy(sort?: string): Prisma.ListingOrderByWithRelationInput[] {
    switch (sort) {
      case 'price_asc':
        return [{ priceInPivot: { sort: 'asc', nulls: 'last' } }, { bumpedAt: 'desc' }];
      case 'price_desc':
        return [{ priceInPivot: { sort: 'desc', nulls: 'last' } }, { bumpedAt: 'desc' }];
      case 'popular':
        return [{ favoriteCount: 'desc' }, { viewCount: 'desc' }, { bumpedAt: 'desc' }];
      default:
        return [{ bumpedAt: 'desc' }, { id: 'desc' }];
    }
  }

  async search(q: SearchListingsDto, ctx: { lang: Lang; currency?: string; userId?: string }) {
    // compte lié à un pays : la recherche ne sort jamais de ce pays, quoi que demande l'appli
    const locked = await this.packs.userLock(ctx.userId);
    if (locked) q = Object.assign(new SearchListingsDto(), q, { countryCode: locked });
    const where = await this.buildWhere(q, ctx.currency);
    const origin = q.lat !== undefined && q.lng !== undefined ? { lat: q.lat, lng: q.lng } : undefined;
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;

    let rows;
    let total: number;
    if (q.sort === 'nearest' && origin) {
      const candidates = await this.prisma.listing.findMany({
        where: { AND: [where, { latitude: { not: null } }] },
        include: LISTING_CARD_INCLUDE,
        orderBy: { bumpedAt: 'desc' },
        take: NEAREST_CANDIDATES,
      });
      const radius = q.radiusKm ?? 25;
      const sorted = candidates
        .map((c) => ({ c, d: distanceKm(origin, { lat: c.latitude!, lng: c.longitude! }) }))
        .filter((x) => x.d <= radius)
        .sort((a, b) => a.d - b.d);
      total = sorted.length;
      rows = sorted.slice((page - 1) * limit, page * limit).map((x) => x.c);
    } else {
      [rows, total] = await Promise.all([
        this.prisma.listing.findMany({
          where,
          include: LISTING_CARD_INCLUDE,
          orderBy: this.orderBy(q.sort),
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.listing.count({ where }),
      ]);
    }

    const favoriteIds = await this.favoriteSet(ctx.userId, rows.map((r) => r.id));
    const applications = await this.applicationMap(ctx.userId, rows.map((r) => r.id));
    const items = await this.presenter.cards(rows, { lang: ctx.lang, currency: ctx.currency, favoriteIds, applications, origin });
    return paginate(items, total, page, limit);
  }

  /** Candidatures en cours du visiteur sur ces annonces (une candidature retirée ne compte plus). */
  async applicationMap(userId: string | undefined, listingIds: string[]): Promise<Map<string, { id: string; status: ApplicationStatus }>> {
    if (!userId || !listingIds.length) return new Map();
    const apps = await this.prisma.jobApplication.findMany({
      where: { applicantId: userId, listingId: { in: listingIds }, status: { not: ApplicationStatus.WITHDRAWN } },
      select: { id: true, listingId: true, status: true },
    });
    return new Map(apps.map((a) => [a.listingId, { id: a.id, status: a.status }]));
  }

  async favoriteSet(userId: string | undefined, listingIds: string[]): Promise<Set<string>> {
    if (!userId || !listingIds.length) return new Set();
    const favs = await this.prisma.favorite.findMany({
      where: { userId, listingId: { in: listingIds } },
      select: { listingId: true },
    });
    return new Set(favs.map((f) => f.listingId));
  }
}
