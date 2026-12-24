import { Injectable, Logger } from '@nestjs/common';
import { perceptualHash, hashBands } from '../moderation/image-hash';
import { AccountType, ListingStatus, ListingType, NotificationType, OrderStatus, Prisma, PriceUnit, RentalBookingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { GeoService } from '../geo/geo.service';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';
import { ModerationService } from '../moderation/moderation.service';
import { VerificationService } from '../verification/verification.service';
import { BillingService } from '../billing/billing.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { StatsService } from '../stats/stats.service';
import { E } from '../common/errors';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { IN_PROGRESS_STATUSES } from '../orders/order.logic';
import { rejectPendingOrders } from '../orders/pending-orders';
import { humanReference } from '../common/utils/crypto.util';
import { localize, normalizePhone } from '../common/utils/text.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser, Lang } from '../common/types';
import { PacksService } from '../packs/packs.service';
import { canModerateListings } from './listing.permissions';
import { draftIssues, draftNudgeKey, type DraftIssue } from './draft-issues';
import { LISTING_CARD_INCLUDE, LISTING_DETAIL_INCLUDE, ListingPresenter } from './listing.presenter';
import { ListingsSearchService } from './listings-search.service';
import { SavedSearchesService } from './saved-searches.service';
import { offerSignal } from './wanted.logic';
import { CreateListingDto, MyListingsDto, ReorderImagesDto, UpdateImageDto, UpdateListingDto } from './dto/listings.dto';

const EDITABLE: ListingStatus[] = [
  ListingStatus.DRAFT,
  ListingStatus.ACTIVE,
  ListingStatus.PENDING_REVIEW,
  ListingStatus.REJECTED,
  ListingStatus.EXPIRED,
];
const PRICED_TYPES: ListingType[] = [ListingType.SALE, ListingType.RENT];
import { sellerReplyHours } from './reply-time';

@Injectable()
export class ListingsService {
  private readonly logger = new Logger(ListingsService.name);
  /** anti-gonflement des vues : une vue par visiteur et par annonce et par heure */
  private viewKeys = new Set<string>();
  private viewKeysResetAt = Date.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoriesService,
    private readonly currencies: CurrenciesService,
    private readonly geo: GeoService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
    private readonly moderation: ModerationService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly presenter: ListingPresenter,
    private readonly search: ListingsSearchService,
    private readonly saved: SavedSearchesService,
    private readonly verification: VerificationService,
    private readonly billing: BillingService,
    private readonly stats: StatsService,
    private readonly packs: PacksService,
    private readonly realtime: RealtimeGateway,
  ) {}

  // ================================================================ lecture
  async detail(idOrRef: string, viewer: AuthUser | undefined, lang: Lang, currency?: string, viewerKey?: string, countViews = true) {
    const listing = await this.prisma.listing.findFirst({
      where: { OR: [{ id: idOrRef }, { reference: idOrRef.toUpperCase() }], deletedAt: null },
      include: LISTING_DETAIL_INCLUDE,
    });
    if (!listing) throw E.notFound('errors.listing.notFound');
    const isOwner = viewer?.id === listing.sellerId;
    const isStaff = Boolean(viewer?.permissions.length);
    const publicStatuses: ListingStatus[] = [ListingStatus.ACTIVE, ListingStatus.SOLD];
    if (!publicStatuses.includes(listing.status) && !isOwner && !isStaff) throw E.notFound('errors.listing.notFound');
    if (listing.seller.status === 'BANNED' && !isStaff) throw E.notFound('errors.listing.notFound');
    // annonce d'un autre pays : masquée, sauf si le compte a déjà un échange avec elle (message, commande, candidature)
    if (viewer && !isOwner && !isStaff) {
      const locked = await this.packs.userLock(viewer.id);
      if (locked && locked !== listing.countryCode && !(await this.hasHistory(viewer.id, listing.id))) throw E.notFound('errors.geo.otherCountry');
    }

    if (countViews && !isOwner && listing.status === ListingStatus.ACTIVE) await this.countView(listing.id, viewer?.id ?? viewerKey);
    const favoriteIds = await this.search.favoriteSet(viewer?.id, [listing.id]);
    const applications = await this.search.applicationMap(viewer?.id, [listing.id]);
    const myOrder = viewer && !isOwner
      ? await this.prisma.order.findFirst({
          where: { listingId: listing.id, buyerId: viewer.id, status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REJECTED] } },
          orderBy: { createdAt: 'desc' },
          select: { id: true, reference: true, status: true },
        })
      : null;
    const replyHours = isOwner ? null : await sellerReplyHours(this.prisma, listing.sellerId);
    const detail = await this.presenter.detail(listing, { lang, currency, favoriteIds, applications, myOrder, viewerId: viewer?.id, isStaff, canModerate: Boolean(viewer && canModerateListings(viewer)) });
    return { ...detail, sellerReplyHours: replyHours };
  }

  /** Plan du site : annonces en ligne (références + date de mise à jour) pour le référencement Google. */
  async sitemap(limit = 5000) {
    const rows = await this.prisma.listing.findMany({
      where: { status: ListingStatus.ACTIVE, deletedAt: null, seller: { status: { not: 'BANNED' } } },
      select: { reference: true, updatedAt: true },
      orderBy: { bumpedAt: 'desc' },
      take: Math.min(limit, 10000),
    });
    return rows.map((r) => ({ ref: r.reference, updatedAt: r.updatedAt }));
  }

  /**
   * Pages « ville + catégorie » du site public (ex. « Locations à Conakry ») : combinaisons qui ont au moins une annonce en ligne.
   * Chaque annonce compte aussi pour les catégories parentes ; un plan du site n'indique donc jamais de page vide.
   */
  async sitemapCombos(limit = 4000) {
    const groups = await this.prisma.listing.groupBy({
      by: ['countryCode', 'cityId', 'categoryId'],
      where: { status: ListingStatus.ACTIVE, deletedAt: null, seller: { status: { not: 'BANNED' } } },
      _count: { _all: true },
    });
    if (!groups.length) return [];
    const cities = await this.prisma.city.findMany({
      where: { id: { in: [...new Set(groups.map((g) => g.cityId))] } },
      select: { id: true, slug: true, name: true },
    });
    const cityById = new Map(cities.map((c) => [c.id, c]));
    const totals = new Map<string, { cc: string; city: string; cityName: string; category: string; count: number }>();
    for (const g of groups) {
      const city = cityById.get(g.cityId);
      if (!city) continue;
      const chain = await this.categories.ancestors(g.categoryId).catch(() => []);
      for (const cat of chain) {
        const key = `${g.countryCode}|${city.slug}|${cat.slug}`;
        const row = totals.get(key) ?? { cc: g.countryCode.toLowerCase(), city: city.slug, cityName: city.name, category: cat.slug, count: 0 };
        row.count += g._count._all;
        totals.set(key, row);
      }
    }
    return [...totals.values()].sort((a, b) => b.count - a.count).slice(0, Math.min(limit, 8000));
  }

  private async countView(listingId: string, key?: string): Promise<void> {
    if (Date.now() - this.viewKeysResetAt > 3_600_000 || this.viewKeys.size > 200_000) {
      this.viewKeys.clear();
      this.viewKeysResetAt = Date.now();
    }
    const k = `${listingId}:${key ?? 'anon'}`;
    if (key && this.viewKeys.has(k)) return;
    this.viewKeys.add(k);
    await this.prisma.listing.update({ where: { id: listingId }, data: { viewCount: { increment: 1 } } }).catch(() => undefined);
    this.stats.track(listingId, 'views');
  }

  async similar(id: string, lang: Lang, currency?: string, userId?: string) {
    const base = await this.prisma.listing.findUnique({ where: { id }, select: { categoryId: true, countryCode: true, cityId: true, type: true } });
    if (!base) throw E.notFound('errors.listing.notFound');
    const locked = await this.packs.userLock(userId);
    if (locked && locked !== base.countryCode) return [];
    const rows = await this.prisma.listing.findMany({
      // on ne mélange pas les offres et les demandes
      where: { categoryId: base.categoryId, countryCode: base.countryCode, type: base.type === ListingType.WANTED ? ListingType.WANTED : { not: ListingType.WANTED }, status: ListingStatus.ACTIVE, deletedAt: null, NOT: { id } },
      include: LISTING_CARD_INCLUDE,
      orderBy: [{ bumpedAt: 'desc' }],
      take: 12,
    });
    rows.sort((a, b) => Number(b.cityId === base.cityId) - Number(a.cityId === base.cityId));
    const favoriteIds = await this.search.favoriteSet(userId, rows.map((r) => r.id));
    const applications = await this.search.applicationMap(userId, rows.map((r) => r.id));
    return this.presenter.cards(rows, { lang, currency, favoriteIds, applications });
  }

  async featured(lang: Lang, currency?: string, countryCode?: string, userId?: string) {
    countryCode = (await this.packs.userLock(userId)) ?? countryCode;
    const rows = await this.prisma.listing.findMany({
      where: {
        status: ListingStatus.ACTIVE,
        deletedAt: null,
        featuredUntil: { gt: new Date() },
        ...(countryCode ? { countryCode: countryCode.toUpperCase() } : {}),
      },
      include: LISTING_CARD_INCLUDE,
      orderBy: { bumpedAt: 'desc' },
      take: 20,
    });
    const favoriteIds = await this.search.favoriteSet(userId, rows.map((r) => r.id));
    const applications = await this.search.applicationMap(userId, rows.map((r) => r.id));
    return this.presenter.cards(rows, { lang, currency, favoriteIds, applications });
  }

  async mine(userId: string, q: MyListingsDto, lang: Lang) {
    const where: Prisma.ListingWhereInput = { sellerId: userId, deletedAt: null, ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.listing.findMany({ where, include: LISTING_CARD_INCLUDE, orderBy: { updatedAt: 'desc' }, ...skipTake(q) }),
      this.prisma.listing.count({ where }),
    ]);
    return paginate(await this.presenter.cards(rows, { lang }), total, q.page, q.limit);
  }

  /** Offres correspondant à une demande (réservé à son auteur). */
  async matches(userId: string, id: string, lang: Lang, currency?: string) {
    const wanted = await this.owned(userId, id);
    if (wanted.type !== ListingType.WANTED) throw E.badRequest('errors.listing.typeNotAllowed');
    const locked = await this.packs.userLock(userId);
    const match = await this.saved.matchWhere(wanted);
    const where: Prisma.ListingWhereInput = locked ? { AND: [match, { countryCode: locked }] } : match;
    const [rows, total] = await Promise.all([
      this.prisma.listing.findMany({ where, include: LISTING_CARD_INCLUDE, orderBy: { bumpedAt: 'desc' }, take: 40 }),
      this.prisma.listing.count({ where }),
    ]);
    const favoriteIds = await this.search.favoriteSet(userId, rows.map((r) => r.id));
    return { total, items: await this.presenter.cards(rows, { lang, currency, favoriteIds }) };
  }

  // ================================================================ écriture
  async create(user: AuthUser, dto: CreateListingDto, lang: Lang) {
    await this.billing.assertCanPostJob(user, dto.type);
    const category = await this.categories.assertPublishable(dto.categoryId, dto.type);
    const city = await this.geo.getCity(dto.cityId);
    const country = await this.geo.getCountry(city.countryCode);
    await this.packs.assertSameCountry(user.id, city.countryCode);
    const currencyCode = (dto.currencyCode ?? country.currencyCode).toUpperCase();
    await this.currencies.assertSupported(currencyCode);
    this.assertPrice(category.priceRequired, dto.type, dto.priceAmount, dto.priceUnit);
    const attributes = await this.categories.validateAttributes(category.id, dto.attributes, lang);
    const shop = await this.prisma.shop.findUnique({ where: { ownerId: user.id }, select: { id: true } });

    const data: Prisma.ListingUncheckedCreateInput = {
      reference: await this.uniqueReference(),
      sellerId: user.id,
      shopId: shop?.id,
      categoryId: category.id,
      type: dto.type,
      status: ListingStatus.DRAFT,
      title: dto.title.trim(),
      description: dto.description.trim(),
      priceAmount: dto.priceAmount ?? null,
      currencyCode,
      priceInPivot: dto.priceAmount !== undefined ? await this.currencies.toPivot(dto.priceAmount, currencyCode) : null,
      priceUnit: dto.priceUnit ?? (dto.type === ListingType.RENT ? PriceUnit.PER_MONTH : PriceUnit.TOTAL),
      isNegotiable: dto.isNegotiable ?? false,
      condition: dto.condition,
      attributes: attributes as Prisma.InputJsonValue,
      quantity: dto.quantity ?? 1,
      countryCode: city.countryCode,
      cityId: city.id,
      neighborhood: dto.neighborhood?.trim(),
      landmark: dto.landmark?.trim(),
      latitude: dto.latitude ?? city.latitude,
      longitude: dto.longitude ?? city.longitude,
      contactPhone: dto.contactPhone ? normalizePhone(dto.contactPhone, country.dialCode) : undefined,
      showPhone: dto.showPhone ?? false,
      allowMessages: dto.allowMessages ?? true,
      deliveryAvailable: dto.deliveryAvailable ?? false,
    };
    const listing = await this.prisma.listing.create({ data });
    return { id: listing.id, reference: listing.reference, status: listing.status };
  }

  async update(user: AuthUser, id: string, dto: UpdateListingDto, lang: Lang) {
    const listing = await this.owned(user.id, id);
    if (!EDITABLE.includes(listing.status)) throw E.badRequest('errors.listing.notEditable');

    const categoryId = dto.categoryId ?? listing.categoryId;
    const type = dto.type ?? listing.type;
    const category = await this.categories.assertPublishable(categoryId, type);
    const data: Prisma.ListingUncheckedUpdateInput = {};

    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.description !== undefined) data.description = dto.description.trim();
    if (dto.categoryId !== undefined) data.categoryId = categoryId;
    if (dto.type !== undefined) data.type = type;
    for (const key of ['priceUnit', 'isNegotiable', 'condition', 'quantity', 'neighborhood', 'landmark', 'latitude', 'longitude', 'showPhone', 'allowMessages', 'deliveryAvailable'] as const) {
      if (dto[key] !== undefined) (data as Record<string, unknown>)[key] = dto[key];
    }

    if (dto.cityId) {
      const city = await this.geo.getCity(dto.cityId);
      if (city.id !== listing.cityId) await this.packs.assertSameCountry(user.id, city.countryCode);
      data.cityId = city.id;
      data.countryCode = city.countryCode;
      if (dto.latitude === undefined) data.latitude = city.latitude;
      if (dto.longitude === undefined) data.longitude = city.longitude;
    }
    if (dto.contactPhone !== undefined) {
      // même indicatif qu'à la création : sans lui, un numéro saisi au format local ne serait plus reconnu
      const dialCode = dto.contactPhone ? (await this.geo.getCountry((data.countryCode as string | undefined) ?? listing.countryCode)).dialCode : undefined;
      data.contactPhone = dto.contactPhone ? normalizePhone(dto.contactPhone, dialCode) : null;
    }

    const currencyCode = (dto.currencyCode ?? listing.currencyCode).toUpperCase();
    if (dto.currencyCode) await this.currencies.assertSupported(currencyCode);
    const priceAmount = dto.priceAmount !== undefined ? dto.priceAmount : listing.priceAmount === null ? null : Number(listing.priceAmount);
    this.assertPrice(category.priceRequired, type, priceAmount ?? undefined, dto.priceUnit ?? listing.priceUnit);
    if (dto.priceAmount !== undefined || dto.currencyCode !== undefined) {
      data.currencyCode = currencyCode;
      data.priceAmount = priceAmount;
      data.priceInPivot = priceAmount === null ? null : await this.currencies.toPivot(priceAmount, currencyCode);
    }

    if (dto.attributes !== undefined || dto.categoryId !== undefined) {
      const merged = { ...((listing.attributes as Record<string, unknown>) ?? {}), ...(dto.attributes ?? {}) };
      data.attributes = (await this.categories.validateAttributes(categoryId, merged, lang)) as Prisma.InputJsonValue;
    }

    // re-modération si le contenu visible change sur une annonce en ligne
    const contentChanged = dto.title !== undefined || dto.description !== undefined;
    if (contentChanged && listing.status === ListingStatus.ACTIVE) {
      const res = await this.moderation.check(dto.title ?? listing.title, dto.description ?? listing.description);
      if (res.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, res.matches);
      const extra = await this.moderation.autoFlags({ id, sellerId: listing.sellerId, title: dto.title ?? listing.title, description: dto.description ?? listing.description, categoryId });
      extra.push(...(await this.moderation.mediaFlags({ id, sellerId: listing.sellerId, categoryId, type: listing.type, countryCode: listing.countryCode, priceInPivot: data.priceInPivot ?? listing.priceInPivot })));
      const pre = (await this.settings.get<string>('moderation.mode')) === 'PRE';
      const flagged = res.action === 'FLAG' || extra.length > 0;
      if (flagged || pre) {
        data.status = ListingStatus.PENDING_REVIEW;
        data.isFlagged = flagged;
        data.flagReasons = [...res.matches.map((m) => `term:${m}`), ...extra];
      }
    }

    await this.prisma.listing.update({ where: { id }, data });
    return this.detail(id, user, lang);
  }

  async publish(user: AuthUser, id: string, lang: Lang) {
    const listing = await this.owned(user.id, id, { _count: { select: { images: true } } });
    const allowed: ListingStatus[] = [ListingStatus.DRAFT, ListingStatus.REJECTED, ListingStatus.EXPIRED, ListingStatus.ARCHIVED];
    if (!allowed.includes(listing.status)) throw E.badRequest('errors.listing.invalidStatus');

    const category = await this.categories.assertPublishable(listing.categoryId, listing.type);
    const images = (listing as unknown as { _count: { images: number } })._count.images;
    // une demande (« je recherche ») n'a pas de bien à photographier
    if (listing.type !== ListingType.WANTED && images < category.minImages) throw E.badRequest('errors.listing.minImages', { count: category.minImages });
    await this.categories.validateAttributes(category.id, listing.attributes as Record<string, unknown>, lang);
    this.assertPrice(category.priceRequired, listing.type, listing.priceAmount === null ? undefined : Number(listing.priceAmount), listing.priceUnit);

    if (await this.settings.bool('listing.requireVerifiedPhone')) {
      const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phoneVerifiedAt: true } });
      if (!u.phoneVerifiedAt) throw E.forbidden('errors.auth.phoneNotVerified');
    }
    await this.assertActiveQuota(user);
    await this.billing.assertCanPostJob(user, listing.type);
    // anti-arnaque : pièce d'identité + selfie obligatoires (annonce retenue tant que le staff n'a pas validé)
    await this.packs.assertListingAllowed(listing.countryCode);
    await this.packs.assertSameCountry(user.id, listing.countryCode);
    const { awaitingIdentity } = await this.verification.assertCanPublish(user, listing.countryCode);

    const res = await this.moderation.check(listing.title, listing.description);
    if (res.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, res.matches);
    const extra = await this.moderation.autoFlags({ id, sellerId: listing.sellerId, title: listing.title, description: listing.description, categoryId: listing.categoryId });
    extra.push(...(await this.moderation.mediaFlags({ id, sellerId: listing.sellerId, categoryId: listing.categoryId, type: listing.type, countryCode: listing.countryCode, priceInPivot: listing.priceInPivot })));
    const flagged = res.action === 'FLAG' || extra.length > 0;
    const pre = (await this.settings.get<string>('moderation.mode')) === 'PRE';
    // déjà refusée par la modération : la nouvelle version repasse par une relecture
    const goesLive = !pre && !flagged && !awaitingIdentity && !listing.rejectionReason && listing.status !== ListingStatus.REJECTED;
    const days = await this.settings.number('listing.durationDays');
    const now = new Date();

    const updated = await this.prisma.listing.update({
      where: { id },
      data: {
        status: goesLive ? ListingStatus.ACTIVE : ListingStatus.PENDING_REVIEW,
        isFlagged: flagged,
        flagReasons: [...res.matches.map((m) => `term:${m}`), ...extra],
        awaitingIdentity,
        rejectionReason: goesLive ? null : listing.rejectionReason,
        publishedAt: goesLive ? now : listing.publishedAt,
        bumpedAt: now,
        expiresAt: new Date(now.getTime() + days * 86_400_000),
      },
    });
    if (goesLive && listing.type !== ListingType.WANTED) offerSignal.pending = true;
    // demande : alerte automatique dès qu'une offre correspond (un échec ne bloque jamais la publication)
    if (listing.type === ListingType.WANTED) await this.quietly(this.saved.ensureWantedAlert(user.id, listing));
    return { id: updated.id, reference: updated.reference, status: updated.status, expiresAt: updated.expiresAt, awaitingIdentity };
  }

  async markSold(user: AuthUser, id: string) {
    const listing = await this.owned(user.id, id);
    if (listing.status !== ListingStatus.ACTIVE) throw E.badRequest('errors.listing.invalidStatus');
    await this.prisma.listing.update({ where: { id }, data: { status: ListingStatus.SOLD, soldAt: new Date() } });
    await this.quietly(this.saved.removeWantedAlert(user.id, id));
    await this.closeSales(id);
    return { status: ListingStatus.SOLD };
  }

  /** Remet en ligne une annonce expirée / archivée / vendue (nouvelle durée de vie). */
  async renew(user: AuthUser, id: string, lang: Lang) {
    const listing = await this.owned(user.id, id);
    await this.packs.assertSameCountry(user.id, listing.countryCode);
    const renewable: ListingStatus[] = [ListingStatus.EXPIRED, ListingStatus.ARCHIVED, ListingStatus.SOLD];
    if (listing.status === ListingStatus.ACTIVE) {
      const days = await this.settings.number('listing.durationDays');
      const updated = await this.prisma.listing.update({
        where: { id },
        data: { expiresAt: new Date(Date.now() + days * 86_400_000) },
      });
      return { status: updated.status, expiresAt: updated.expiresAt };
    }
    if (!renewable.includes(listing.status)) throw E.badRequest('errors.listing.invalidStatus');
    // réservée par un acheteur : la remettre en vente reviendrait à la vendre deux fois
    await this.assertNoOrderInProgress(id);
    // une annonce « vendue » remise en ligne redevient disponible
    await this.prisma.listing.update({ where: { id }, data: { status: ListingStatus.EXPIRED, soldAt: null, ...(listing.quantity < 1 ? { quantity: 1 } : {}) } });
    return this.publish(user, id, lang);
  }

  async archive(user: AuthUser, id: string) {
    const listing = await this.owned(user.id, id);
    // archiver puis « remettre en ligne » aurait levé une suspension décidée par la modération
    if (listing.status === ListingStatus.SUSPENDED) throw E.badRequest('errors.listing.invalidStatus');
    await this.assertNoOrderInProgress(id);
    await this.assertNoUpcomingRental(id);
    await this.prisma.listing.update({ where: { id }, data: { status: ListingStatus.ARCHIVED } });
    await this.quietly(this.saved.removeWantedAlert(user.id, id));
    await this.closeSales(id);
    return { status: ListingStatus.ARCHIVED };
  }

  async remove(user: AuthUser, id: string) {
    await this.owned(user.id, id);
    await this.assertNoOrderInProgress(id);
    await this.assertNoUpcomingRental(id);
    await this.prisma.listing.update({ where: { id }, data: { status: ListingStatus.ARCHIVED, deletedAt: new Date() } });
    await this.quietly(this.saved.removeWantedAlert(user.id, id));
    await this.closeSales(id);
    return { success: true };
  }

  // ================================================================ photos
  async addImages(user: AuthUser, id: string, files: Express.Multer.File[], roomLabelsRaw?: string) {
    const listing = await this.owned(user.id, id, { images: true });
    if (!EDITABLE.includes(listing.status)) throw E.badRequest('errors.listing.notEditable');
    if (!files?.length) throw E.badRequest('errors.upload.missing');
    const existing = (listing as unknown as { images: { position: number }[] }).images;
    const max = await this.settings.number('listing.maxImages');
    if (existing.length + files.length > max) throw E.badRequest('errors.listing.maxImages', { count: max });

    const labels = await this.parseRoomLabels(roomLabelsRaw);
    let position = existing.reduce((m, i) => Math.max(m, i.position), -1) + 1;
    const created = [];
    for (const [index, file] of files.entries()) {
      const img = await this.storage.saveImage(file.buffer, `listings/${id}`);
      const phash = await perceptualHash(file.buffer); // empreinte pour repérer les photos reprises d'une autre annonce
      created.push(
        await this.prisma.listingImage.create({
          data: {
            listingId: id,
            url: img.url,
            thumbUrl: img.thumbUrl,
            storageKey: img.key,
            width: img.width,
            height: img.height,
            position: position++,
            roomLabel: labels[index] ?? null,
            ...(phash ? { phash, phashBands: hashBands(phash) } : {}),
          },
        }),
      );
    }
    return created;
  }

  async updateImage(user: AuthUser, id: string, imageId: string, dto: UpdateImageDto) {
    await this.owned(user.id, id);
    const img = await this.prisma.listingImage.findFirst({ where: { id: imageId, listingId: id } });
    if (!img) throw E.notFound();
    if (dto.roomLabel) {
      const allowed = (await this.settings.get<string[]>('listing.roomLabels')) ?? [];
      if (allowed.length && !allowed.includes(dto.roomLabel)) throw E.badRequest('errors.common.validation');
    }
    return this.prisma.listingImage.update({ where: { id: imageId }, data: dto });
  }

  /** Suppression d'une photo : par l'auteur de l'annonce, ou par la modération (photo déplacée) — journalisée. */
  async removeImage(user: AuthUser, id: string, imageId: string) {
    const listing = await this.prisma.listing.findFirst({ where: { id, deletedAt: null }, select: { sellerId: true } });
    if (!listing) throw E.notFound('errors.listing.notFound');
    const isOwner = listing.sellerId === user.id;
    if (!isOwner && !canModerateListings(user)) throw E.forbidden();

    const img = await this.prisma.listingImage.findFirst({ where: { id: imageId, listingId: id } });
    if (!img) throw E.notFound();
    await this.prisma.listingImage.delete({ where: { id: imageId } });
    await this.storage.deleteImage(img.storageKey);
    if (!isOwner) {
      await this.audit.log({
        actorId: user.id,
        action: 'listing.image.delete',
        entityType: 'Listing',
        entityId: id,
        metadata: { imageId, sellerId: listing.sellerId, storageKey: img.storageKey },
      });
    }
    return { success: true };
  }

  async reorderImages(user: AuthUser, id: string, dto: ReorderImagesDto) {
    await this.owned(user.id, id);
    const images = await this.prisma.listingImage.findMany({ where: { listingId: id }, select: { id: true } });
    const known = new Set(images.map((i) => i.id));
    const ordered = dto.imageIds.filter((i) => known.has(i));
    await this.prisma.$transaction(ordered.map((imageId, position) => this.prisma.listingImage.update({ where: { id: imageId }, data: { position } })));
    return this.prisma.listingImage.findMany({ where: { listingId: id }, orderBy: { position: 'asc' } });
  }

  // ================================================================ contact
  /** Affiche le numéro du vendeur (compte requis, limite quotidienne, journalisé). */
  async revealPhone(user: AuthUser, id: string) {
    const listing = await this.prisma.listing.findFirst({
      where: { id, status: ListingStatus.ACTIVE, deletedAt: null },
      include: { seller: { select: { phone: true, phoneVerifiedAt: true, whatsappNumber: true } } },
    });
    if (!listing) throw E.notFound('errors.listing.notFound');
    const phone = listing.contactPhone ?? listing.seller.phone;
    if (!listing.showPhone || !phone) throw E.forbidden('errors.listing.phoneHidden');
    if (listing.sellerId !== user.id && !(await this.hasHistory(user.id, listing.id))) await this.packs.assertSameCountry(user.id, listing.countryCode);

    if (listing.sellerId !== user.id) {
      const limit = await this.settings.number('listing.phoneRevealDailyLimit');
      const since = new Date(Date.now() - 86_400_000);
      const count = await this.prisma.phoneReveal.count({ where: { userId: user.id, createdAt: { gte: since } } });
      if (count >= limit) throw E.tooMany();
      await this.prisma.$transaction([
        this.prisma.phoneReveal.create({ data: { listingId: id, userId: user.id } }),
        this.prisma.listing.update({ where: { id }, data: { contactCount: { increment: 1 } } }),
      ]);
      this.stats.track(id, 'contacts');
      this.stats.track(id, 'phoneReveals');
    }
    const wa = listing.seller.whatsappNumber;
    return {
      phone,
      // l'annonce peut afficher un autre numéro que celui que le vendeur a prouvé
      verified: Boolean(listing.seller.phoneVerifiedAt && phone === listing.seller.phone),
      whatsapp: wa,
      whatsappUrl: wa ? `https://wa.me/${wa.replace(/\D/g, '')}?text=${encodeURIComponent(`Occa’Z Market ${listing.reference} — ${listing.title}`)}` : null,
    };
  }

  // ================================================================ favoris
  async addFavorite(userId: string, id: string) {
    const listing = await this.prisma.listing.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!listing) throw E.notFound('errors.listing.notFound');
    const exists = await this.prisma.favorite.findUnique({ where: { userId_listingId: { userId, listingId: id } } });
    if (!exists) {
      await this.prisma.$transaction([
        this.prisma.favorite.create({ data: { userId, listingId: id } }),
        this.prisma.listing.update({ where: { id }, data: { favoriteCount: { increment: 1 } } }),
      ]);
      this.stats.track(id, 'favorites');
    }
    return { isFavorite: true };
  }

  async removeFavorite(userId: string, id: string) {
    const res = await this.prisma.favorite.deleteMany({ where: { userId, listingId: id } });
    if (res.count) await this.prisma.listing.update({ where: { id }, data: { favoriteCount: { decrement: 1 } } }).catch(() => undefined);
    return { isFavorite: false };
  }

  async favorites(userId: string, page: number, limit: number, lang: Lang, currency?: string) {
    const locked = await this.packs.userLock(userId);
    const where: Prisma.FavoriteWhereInput = { userId, listing: { deletedAt: null, ...(locked ? { countryCode: locked } : {}) } };
    const [rows, total] = await Promise.all([
      this.prisma.favorite.findMany({
        where,
        include: { listing: { include: LISTING_CARD_INCLUDE } },
        orderBy: { createdAt: 'desc' },
        ...skipTake({ page, limit }),
      }),
      this.prisma.favorite.count({ where }),
    ]);
    const ids = new Set(rows.map((r) => r.listingId));
    const applications = await this.search.applicationMap(userId, rows.map((r) => r.listingId));
    const items = await this.presenter.cards(rows.map((r) => r.listing), { lang, currency, favoriteIds: ids, applications });
    return paginate(items, total, page, limit);
  }

  // ================================================================ admin
  /** Détail complet pour la modération (n'incrémente pas les vues, voit tous les statuts). */
  async adminDetail(actor: AuthUser, id: string, lang: Lang) {
    const listing = await this.prisma.listing.findFirst({
      where: { OR: [{ id }, { reference: id.toUpperCase() }], deletedAt: null },
      include: LISTING_DETAIL_INCLUDE,
    });
    if (!listing) throw E.notFound('errors.listing.notFound');
    const [detail, reportCount, openReports] = await Promise.all([
      this.presenter.detail(listing, { lang, favoriteIds: new Set<string>(), viewerId: actor.id, isStaff: true }),
      this.prisma.report.count({ where: { listingId: listing.id } }),
      this.prisma.report.count({ where: { listingId: listing.id, status: { in: ['OPEN', 'IN_REVIEW'] } } }),
    ]);
    return {
      ...detail,
      isOwner: false,
      moderation: {
        rejectionReason: listing.rejectionReason,
        isFlagged: listing.isFlagged,
        flagReasons: listing.flagReasons,
        reportCount,
        openReports,
        ...(listing.status === ListingStatus.DRAFT ? { draftIssues: await this.draftIssuesOf(listing, listing.images.length, lang) } : {}),
      },
    };
  }

  /** Ce qui manque encore à un brouillon pour pouvoir être publié (vide : le vendeur n'a simplement pas appuyé sur « Publier »). */
  private async draftIssuesOf(
    l: { categoryId: string; type: ListingType; priceAmount: Prisma.Decimal | number | null; priceUnit: PriceUnit | null; attributes: Prisma.JsonValue },
    imagesCount: number,
    lang: Lang,
  ): Promise<DraftIssue[]> {
    const cat = await this.categories.getById(l.categoryId).catch(() => null);
    if (!cat) return [];
    const defs = await this.categories.attributesFor(cat.id);
    return draftIssues({
      type: l.type,
      imagesCount,
      minImages: cat.minImages,
      priceRequired: cat.priceRequired,
      priceAmount: l.priceAmount === null ? null : Number(l.priceAmount),
      priceUnit: l.priceUnit,
      requiredAttributes: defs.filter((d) => d.isRequired).map((d) => ({ key: d.key, label: localize(d.label, lang) })),
      attributes: (l.attributes as Record<string, unknown> | null) ?? {},
    });
  }

  /** Relance manuelle d'un brouillon par le staff : le vendeur reçoit ce qu'il lui reste à faire. Une seule fois par jour et par annonce. */
  async remindDraft(actor: AuthUser, id: string) {
    const listing = await this.prisma.listing.findFirst({ where: { id, deletedAt: null }, include: { _count: { select: { images: true } } } });
    if (!listing) throw E.notFound('errors.listing.notFound');
    if (listing.status !== ListingStatus.DRAFT) throw E.badRequest('errors.listing.invalidStatus');
    const seller = await this.prisma.user.findUnique({ where: { id: listing.sellerId }, select: { locale: true } });
    const issues = await this.draftIssuesOf(listing, listing._count.images, (seller?.locale as Lang) ?? 'fr');
    try {
      await this.prisma.nudgeLog.create({ data: { userId: listing.sellerId, kind: 'draftRemind', key: `${id}:${new Date().toISOString().slice(0, 10)}` } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw E.badRequest('errors.listing.remindAlready');
      throw e;
    }
    const { key, params } = draftNudgeKey(issues);
    await this.notifications.notify({
      userId: listing.sellerId,
      type: NotificationType.LISTING,
      key,
      params: { listing: listing.title || '—', ...params },
      data: { listingId: id },
    });
    await this.audit.log({ actorId: actor.id, action: 'listing.remindDraft', entityType: 'Listing', entityId: id, metadata: { issues: issues.map((x) => x.code) } });
    return { sent: true, issues };
  }

  async adminList(q: { status?: ListingStatus; flagged?: boolean; q?: string; sellerId?: string; countryCode?: string; page: number; limit: number }, lang: Lang) {
    const where: Prisma.ListingWhereInput = {
      deletedAt: null,
      ...(q.status ? { status: q.status } : {}),
      ...(q.flagged !== undefined ? { isFlagged: q.flagged } : {}),
      ...(q.sellerId ? { sellerId: q.sellerId } : {}),
      ...(q.countryCode ? { countryCode: q.countryCode.toUpperCase() } : {}),
      ...(q.q
        ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { reference: q.q.toUpperCase() }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.listing.findMany({ where, include: LISTING_CARD_INCLUDE, orderBy: [{ reportCount: 'desc' }, { updatedAt: 'desc' }], ...skipTake(q) }),
      this.prisma.listing.count({ where }),
    ]);
    const cards = await this.presenter.cards(rows, { lang });
    const items = await Promise.all(
      cards.map(async (c, i) => ({
        ...c,
        isFlagged: rows[i].isFlagged,
        reportCount: rows[i].reportCount,
        rejectionReason: rows[i].rejectionReason,
        ...(rows[i].status === ListingStatus.DRAFT ? { draftIssues: await this.draftIssuesOf(rows[i], rows[i]._count.images, lang) } : {}),
      })),
    );
    return paginate(items, total, q.page, q.limit);
  }

  async moderate(actor: AuthUser, id: string, action: 'approve' | 'reject' | 'suspend' | 'restore', reason?: string) {
    const listing = await this.prisma.listing.findUnique({ where: { id } });
    if (!listing || listing.deletedAt) throw E.notFound('errors.listing.notFound');
    const now = new Date();
    let data: Prisma.ListingUpdateInput;
    let notifKey: string | null = null;
    switch (action) {
      case 'approve':
      case 'restore': {
        if (listing.awaitingIdentity) throw E.badRequest('errors.identity.listingAwaiting');
        const days = await this.settings.number('listing.durationDays');
        data = {
          status: ListingStatus.ACTIVE,
          isFlagged: false,
          rejectionReason: null,
          publishedAt: listing.publishedAt ?? now,
          expiresAt: listing.expiresAt && listing.expiresAt > now ? listing.expiresAt : new Date(now.getTime() + days * 86_400_000),
          ...(action === 'restore' ? { reportCount: 0 } : {}),
        };
        notifKey = 'listing.approved';
        break;
      }
      case 'reject':
        data = { status: ListingStatus.REJECTED, rejectionReason: reason ?? null };
        notifKey = 'listing.rejected';
        break;
      case 'suspend':
        data = { status: ListingStatus.SUSPENDED, rejectionReason: reason ?? null };
        notifKey = 'listing.suspended';
        break;
    }
    const updated = await this.prisma.listing.update({
      where: { id },
      data: { ...data, moderatedById: actor.id, moderatedAt: now },
    });
    if (updated.status === ListingStatus.ACTIVE) offerSignal.pending = true;
    // retirée par la modération : personne ne doit rester à attendre une réponse sur cette annonce
    if (updated.status === ListingStatus.SUSPENDED || updated.status === ListingStatus.REJECTED) await this.closeSales(id);
    await this.audit.log({ actorId: actor.id, action: `listing.${action}`, entityType: 'Listing', entityId: id, metadata: { reason } });
    if (notifKey) {
      await this.notifications.notify({
        userId: listing.sellerId,
        type: NotificationType.LISTING,
        key: notifKey,
        params: { listing: listing.title, reason: reason ?? '' },
        data: { listingId: id },
      });
    }
    return { id: updated.id, status: updated.status };
  }

  async adminDelete(actor: AuthUser, id: string) {
    const listing = await this.prisma.listing.update({ where: { id }, data: { deletedAt: new Date(), status: ListingStatus.ARCHIVED } });
    await this.audit.log({ actorId: actor.id, action: 'listing.delete', entityType: 'Listing', entityId: id });
    await this.closeSales(id);
    // le vendeur est prévenu (un échec de notification ne doit jamais empêcher la suppression)
    if (listing.sellerId !== actor.id) {
      await this.notifications
        .notify({ userId: listing.sellerId, type: NotificationType.LISTING, key: 'listing.removed', params: { listing: listing.title } })
        .catch(() => undefined);
    }
    return { success: true };
  }

  // ================================================================ helpers
  private async assertNoOrderInProgress(listingId: string): Promise<void> {
    const n = await this.prisma.order.count({ where: { listingId, status: { in: IN_PROGRESS_STATUSES } } });
    if (n) throw E.badRequest('errors.listing.orderInProgress');
  }

  /** Une location confirmée à venir ou en cours : le loueur doit d'abord l'annuler, le locataire est alors prévenu. */
  private async assertNoUpcomingRental(listingId: string): Promise<void> {
    const n = await this.prisma.rentalBooking.count({ where: { listingId, status: RentalBookingStatus.ACCEPTED, endDate: { gt: new Date() } } });
    if (n) throw E.badRequest('errors.listing.rentalUpcoming');
  }

  /** Annonce retirée : les demandes de location sans réponse sont refusées et leurs auteurs prévenus. */
  private async declinePendingRentals(listingId: string): Promise<void> {
    try {
      const rows = await this.prisma.rentalBooking.findMany({ where: { listingId, status: RentalBookingStatus.PENDING }, include: { listing: { select: { title: true } } } });
      for (const r of rows) {
        const res = await this.prisma.rentalBooking.updateMany({ where: { id: r.id, status: RentalBookingStatus.PENDING }, data: { status: RentalBookingStatus.DECLINED, respondedAt: new Date() } });
        if (!res.count) continue;
        await this.notifications.notify({
          userId: r.renterId,
          type: NotificationType.ORDER,
          key: 'rental.declined',
          params: { ref: r.reference, listing: r.listing.title, start: r.startDate.toISOString().slice(0, 10), end: r.endDate.toISOString().slice(0, 10) },
          data: { rentalId: r.id, listingId },
        });
      }
    } catch (e) {
      new Logger('ListingRentals').warn(`Demandes de location non refusées (${listingId}) : ${(e as Error).message}`);
    }
  }

  /** Annonce vendue ou retirée : les demandes en attente sont refusées et les écrans rafraîchis. */
  private async closeSales(listingId: string): Promise<void> {
    await rejectPendingOrders({ prisma: this.prisma, notifications: this.notifications, realtime: this.realtime }, listingId);
    await this.declinePendingRentals(listingId);
    this.realtime.listingChanged(listingId);
  }

  /** Le compte a-t-il déjà un échange autour de cette annonce ? (il garde alors accès à son historique) */
  private async hasHistory(userId: string, listingId: string): Promise<boolean> {
    const [talks, orders, applications] = await Promise.all([
      this.prisma.conversation.count({ where: { listingId, buyerId: userId } }),
      this.prisma.order.count({ where: { listingId, buyerId: userId } }),
      this.prisma.jobApplication.count({ where: { listingId, applicantId: userId } }),
    ]);
    return talks + orders + applications > 0;
  }

  private async owned(userId: string, id: string, include?: Prisma.ListingInclude) {
    const listing = await this.prisma.listing.findFirst({ where: { id, deletedAt: null }, include });
    if (!listing) throw E.notFound('errors.listing.notFound');
    if (listing.sellerId !== userId) throw E.forbidden();
    return listing;
  }

  private async quietly(task: Promise<unknown>) {
    await task.catch((e: Error) => new Logger(ListingsService.name).warn(`Alerte de demande : ${e.message}`));
  }

  private assertPrice(required: boolean, type: ListingType, amount: number | undefined | null, unit?: PriceUnit) {
    if (!required || !PRICED_TYPES.includes(type) || unit === PriceUnit.ON_QUOTE) return;
    if (amount === undefined || amount === null) throw E.badRequest('errors.listing.priceRequired');
  }

  private async assertActiveQuota(user: AuthUser) {
    const max = await this.billing.activeQuota(user);
    const active = await this.prisma.listing.count({
      where: { sellerId: user.id, status: { in: [ListingStatus.ACTIVE, ListingStatus.PENDING_REVIEW] }, deletedAt: null },
    });
    if (active >= max) throw E.badRequest('errors.listing.maxActive', { count: max });
  }

  private async parseRoomLabels(raw?: string): Promise<(string | null)[]> {
    if (!raw) return [];
    let labels: unknown;
    try {
      labels = raw.trim().startsWith('[') ? JSON.parse(raw) : raw.split(',');
    } catch {
      return [];
    }
    if (!Array.isArray(labels)) return [];
    const allowed = (await this.settings.get<string[]>('listing.roomLabels')) ?? [];
    return labels.map((l) => {
      const v = typeof l === 'string' ? l.trim() : '';
      return v && (!allowed.length || allowed.includes(v)) ? v : null;
    });
  }

  private async uniqueReference(): Promise<string> {
    for (let i = 0; i < 6; i++) {
      const ref = humanReference('AFR', 6);
      if (!(await this.prisma.listing.findUnique({ where: { reference: ref }, select: { id: true } }))) return ref;
    }
    return humanReference('AFR', 9);
  }
}
