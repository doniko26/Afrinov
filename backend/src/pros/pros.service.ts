import { Injectable } from '@nestjs/common';
import { NotificationType, Prisma, ProProfileStatus, ReviewContext } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import { VerificationService } from '../verification/verification.service';
import { PacksService } from '../packs/packs.service';
import { AuditService } from '../audit/audit.service';
import { I18nService } from '../i18n/i18n.service';
import { E } from '../common/errors';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import { toNumber } from '../common/utils/decimal.util';
import { localize } from '../common/utils/text.util';
import type { AuthUser, Lang } from '../common/types';
import { BioAssistDto, ListProsDto, UpsertProProfileDto } from './dto/pros.dto';
import { TradesService, localizedList } from './trades.service';
import { cleanList, completeness, composeBio, rankScore, responseRate, type CompletenessInput } from './pros.logic';

const CARD_INCLUDE = {
  user: { select: { id: true, displayName: true, avatarUrl: true, identityStatus: true, phoneVerifiedAt: true, createdAt: true, lastSeenAt: true, status: true } },
  primaryTrade: { select: { id: true, key: true, name: true, icon: true } },
  city: { select: { id: true, name: true } },
  photos: { orderBy: { position: 'asc' }, take: 6, select: { id: true, url: true, thumbUrl: true, caption: true } },
} satisfies Prisma.ProProfileInclude;

const FULL_INCLUDE = {
  ...CARD_INCLUDE,
  photos: { orderBy: { position: 'asc' }, select: { id: true, url: true, thumbUrl: true, caption: true, position: true } },
  experiences: { orderBy: [{ position: 'asc' }, { startYear: 'desc' }] },
  certifications: { orderBy: { position: 'asc' } },
} satisfies Prisma.ProProfileInclude;

type CardRow = Prisma.ProProfileGetPayload<{ include: typeof CARD_INCLUDE }>;
type FullRow = Prisma.ProProfileGetPayload<{ include: typeof FULL_INCLUDE }>;

/** Fiches métiers des artisans : annuaire public, fiche personnelle, publication, modération. */
@Injectable()
export class ProsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly trades: TradesService,
    private readonly moderation: ModerationService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly verification: VerificationService,
    private readonly packs: PacksService,
    private readonly audit: AuditService,
    private readonly i18n: I18nService,
  ) {}

  async assertEnabled(): Promise<void> {
    if (!(await this.settings.bool('pros.enabled'))) throw E.forbidden('errors.pros.disabled');
  }

  // ================================================================ annuaire public
  async list(q: ListProsDto, lang: Lang, viewerId?: string) {
    await this.assertEnabled();
    const locked = await this.packs.userLock(viewerId);
    if (locked) q = Object.assign(Object.create(Object.getPrototypeOf(q) as object) as ListProsDto, q, { countryCode: locked });
    const where: Prisma.ProProfileWhereInput = {
      status: ProProfileStatus.PUBLISHED,
      user: { status: 'ACTIVE', ...(q.verifiedOnly ? { identityStatus: 'VERIFIED' } : {}) },
      ...(viewerId ? { userId: { not: viewerId } } : {}),
      ...(q.countryCode ? { countryCode: q.countryCode.toUpperCase() } : {}),
      ...(q.cityId ? { cityId: q.cityId } : {}),
      ...(q.availability ? { availability: q.availability } : {}),
      ...(q.emergency ? { emergency: true } : {}),
      ...(q.minRating ? { ratingAvg: { gte: q.minRating }, ratingCount: { gt: 0 } } : {}),
    };
    if (q.tradeId || q.tradeKey) {
      const ids = await this.trades.expand({ id: q.tradeId, key: q.tradeKey });
      if (!ids.length) return { ...paginate([], 0, q.page, q.limit), facets: { total: 0 } };
      where.OR = [{ primaryTradeId: { in: ids } }, { extraTradeIds: { hasSome: ids } }];
    }
    const term = q.q?.trim();
    if (term) {
      const text: Prisma.ProProfileWhereInput[] = [
        { headline: { contains: term, mode: 'insensitive' } },
        { about: { contains: term, mode: 'insensitive' } },
        { businessName: { contains: term, mode: 'insensitive' } },
        { neighborhood: { contains: term, mode: 'insensitive' } },
        { skills: { has: term } },
        { services: { has: term } },
        { user: { displayName: { contains: term, mode: 'insensitive' } } },
      ];
      where.AND = [{ OR: text }];
    }

    const sort = q.sort ?? 'relevance';
    if (sort === 'relevance') {
      // classement composite calculé sur les meilleurs candidats (annuaire d'une ville / d'un métier : quelques centaines au plus)
      const [rows, total] = await Promise.all([
        this.prisma.proProfile.findMany({ where, include: CARD_INCLUDE, orderBy: [{ ratingAvg: 'desc' }, { lastActiveAt: 'desc' }], take: 300 }),
        this.prisma.proProfile.count({ where }),
      ]);
      const now = Date.now();
      const scored = rows
        .map((r) => ({ r, s: rankScore(this.rankInput(r, q.cityId, now)) }))
        .sort((a, b) => b.s - a.s);
      const start = (q.page - 1) * q.limit;
      const page = scored.slice(start, start + q.limit).map((x) => this.card(x.r, lang));
      return paginate(page, total, q.page, q.limit);
    }
    const orderBy: Prisma.ProProfileOrderByWithRelationInput[] =
      sort === 'rating' ? [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }]
      : sort === 'experience' ? [{ yearsExperience: 'desc' }, { ratingAvg: 'desc' }]
      : sort === 'recent' ? [{ publishedAt: 'desc' }]
      : sort === 'price' ? [{ priceFrom: { sort: 'asc', nulls: 'last' } }]
      : [{ avgResponseMinutes: { sort: 'asc', nulls: 'last' } }, { ratingAvg: 'desc' }];
    const [rows, total] = await Promise.all([
      this.prisma.proProfile.findMany({ where, include: CARD_INCLUDE, orderBy, ...skipTake(q) }),
      this.prisma.proProfile.count({ where }),
    ]);
    return paginate(rows.map((r) => this.card(r, lang)), total, q.page, q.limit);
  }

  async detail(id: string, lang: Lang, viewer?: AuthUser) {
    await this.assertEnabled();
    const p = await this.prisma.proProfile.findUnique({ where: { id }, include: FULL_INCLUDE });
    const isOwner = Boolean(viewer && p && p.userId === viewer.id);
    const isStaff = Boolean(viewer?.permissions?.includes('pros.moderate'));
    const visible = p && p.status === ProProfileStatus.PUBLISHED && p.user.status === 'ACTIVE';
    if (!p || (!visible && !isOwner && !isStaff)) throw E.notFound('errors.pros.notFound');
    if (viewer && !isOwner && !isStaff) {
      const locked = await this.packs.userLock(viewer.id);
      // hors de son pays : visible seulement si une demande a déjà été envoyée à ce professionnel
      if (locked && locked !== p.countryCode && !(await this.prisma.proRequestTarget.count({ where: { profileId: p.id, request: { clientId: viewer.id } } }))) {
        throw E.notFound('errors.geo.otherCountry');
      }
    }
    if (!isOwner && visible) {
      await this.prisma.proProfile.update({ where: { id }, data: { viewCount: { increment: 1 } } });
    }
    const [reviews, extraTrades] = await Promise.all([
      this.prisma.review.findMany({
        where: { targetId: p.userId, context: ReviewContext.PRO, isHidden: false },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { author: { select: { id: true, displayName: true, avatarUrl: true } } },
      }),
      p.extraTradeIds.length ? this.prisma.tradeCategory.findMany({ where: { id: { in: p.extraTradeIds } }, select: { id: true, key: true, name: true, icon: true } }) : [],
    ]);
    return {
      ...this.card(p, lang),
      about: p.about,
      services: p.services,
      languages: p.languages,
      teamSize: p.teamSize,
      ownTools: p.ownTools,
      serviceRadiusKm: p.serviceRadiusKm,
      availabilityNote: p.availabilityNote,
      extraTrades: extraTrades.map((t) => ({ id: t.id, key: t.key, name: localize(t.name, lang), icon: t.icon })),
      photos: p.photos,
      experiences: p.experiences.map((e) => ({ id: e.id, title: e.title, company: e.company, description: e.description, startYear: e.startYear, endYear: e.endYear })),
      certifications: p.certifications.map((c) => ({ id: c.id, name: c.name, issuer: c.issuer, year: c.year })),
      reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, reply: r.reply, createdAt: r.createdAt, author: r.author })),
      status: p.status,
    };
  }

  // ================================================================ ma fiche
  async mine(user: AuthUser, lang: Lang) {
    const p = await this.prisma.proProfile.findUnique({ where: { userId: user.id }, include: FULL_INCLUDE });
    const [pending, u] = await Promise.all([
      this.prisma.proRequestTarget.count({ where: { proUserId: user.id, status: { in: ['SENT', 'VIEWED'] }, request: { status: 'OPEN' } } }),
      this.prisma.user.findUnique({ where: { id: user.id }, select: { identityStatus: true, avatarUrl: true, countryCode: true, cityId: true, phone: true } }),
    ]);
    if (!p) return { profile: null, pendingRequests: pending, defaults: { countryCode: u?.countryCode ?? null, cityId: u?.cityId ?? null }, identityStatus: u?.identityStatus ?? null };
    const extraTrades = p.extraTradeIds.length ? await this.prisma.tradeCategory.findMany({ where: { id: { in: p.extraTradeIds } }, select: { id: true, key: true, name: true, icon: true } }) : [];
    const comp = completeness(this.completenessInput(p, Boolean(u?.avatarUrl)));
    return {
      profile: {
        ...this.card(p, lang),
        about: p.about,
        businessName: p.businessName,
        services: p.services,
        languages: p.languages,
        teamSize: p.teamSize,
        ownTools: p.ownTools,
        serviceRadiusKm: p.serviceRadiusKm,
        availabilityNote: p.availabilityNote,
        whatsapp: p.whatsapp,
        countryCode: p.countryCode,
        currencyCode: p.currencyCode,
        extraTradeIds: p.extraTradeIds,
        extraTrades: extraTrades.map((t) => ({ id: t.id, key: t.key, name: localize(t.name, lang), icon: t.icon })),
        photos: p.photos,
        experiences: p.experiences.map((e) => ({ id: e.id, title: e.title, company: e.company, description: e.description, startYear: e.startYear, endYear: e.endYear })),
        certifications: p.certifications.map((c) => ({ id: c.id, name: c.name, issuer: c.issuer, year: c.year })),
        status: p.status,
        rejectionReason: p.rejectionReason,
        awaitingIdentity: p.awaitingIdentity,
        publishedAt: p.publishedAt,
        completeness: comp,
        stats: {
          views: p.viewCount,
          requests: p.requestCount,
          responded: p.respondedCount,
          hired: p.hiredCount,
          responseRate: Math.round(responseRate(p.requestCount, p.respondedCount) * 100),
          avgResponseMinutes: p.avgResponseMinutes,
        },
      },
      pendingRequests: pending,
      identityStatus: u?.identityStatus ?? null,
    };
  }

  async upsert(user: AuthUser, dto: UpsertProProfileDto, lang: Lang) {
    await this.assertEnabled();
    const trade = await this.trades.getActive(dto.primaryTradeId);
    const extraIds = [...new Set(dto.extraTradeIds ?? [])].filter((id) => id !== trade.id);
    if (extraIds.length) {
      const n = await this.prisma.tradeCategory.count({ where: { id: { in: extraIds }, isActive: true, parentId: { not: null } } });
      if (n !== extraIds.length) throw E.badRequest('errors.pros.tradeInvalid');
    }
    const country = dto.countryCode.toUpperCase();
    await this.packs.assertSameCountry(user.id, country);
    if (dto.cityId) {
      const city = await this.prisma.city.findUnique({ where: { id: dto.cityId }, select: { countryCode: true, isActive: true } });
      if (!city || !city.isActive || city.countryCode !== country) throw E.badRequest('errors.pros.cityInvalid');
    } else if (!(await this.prisma.country.findUnique({ where: { code: country }, select: { code: true } }))) {
      throw E.notFound('errors.geo.countryNotFound');
    }
    const maxExp = await this.settings.number('pros.maxExperiences');
    if ((dto.experiences?.length ?? 0) > maxExp) throw E.badRequest('errors.pros.tooManyExperiences', { count: maxExp });

    const mod = await this.moderation.check(dto.headline, dto.about, dto.businessName, ...(dto.services ?? []), ...(dto.skills ?? []));
    if (mod.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, mod.matches);

    const existing = await this.prisma.proProfile.findUnique({ where: { userId: user.id } });
    const data = {
      primaryTradeId: trade.id,
      extraTradeIds: extraIds,
      headline: dto.headline.trim(),
      about: dto.about.trim(),
      businessName: dto.businessName?.trim() || null,
      yearsExperience: dto.yearsExperience ?? 0,
      teamSize: dto.teamSize ?? 1,
      countryCode: country,
      cityId: dto.cityId ?? null,
      neighborhood: dto.neighborhood?.trim() || null,
      serviceRadiusKm: dto.serviceRadiusKm ?? null,
      travels: dto.travels ?? true,
      emergency: dto.emergency ?? false,
      ownTools: dto.ownTools ?? true,
      priceFrom: dto.priceUnit === 'QUOTE' || dto.priceFrom === undefined ? null : new Prisma.Decimal(dto.priceFrom),
      priceUnit: dto.priceUnit ?? 'QUOTE',
      currencyCode: (dto.currencyCode ?? existing?.currencyCode ?? (await this.defaultCurrency(country))).toUpperCase(),
      availability: dto.availability ?? existing?.availability ?? 'AVAILABLE_NOW',
      availabilityNote: dto.availabilityNote?.trim() || null,
      languages: cleanList(dto.languages, 8, 30),
      skills: cleanList(dto.skills, 30),
      services: cleanList(dto.services, 20, 80),
      whatsapp: dto.whatsapp?.replace(/[^\d+]/g, '') || null,
      lastActiveAt: new Date(),
    } satisfies Partial<Prisma.ProProfileUncheckedCreateInput>;

    // une fiche en ligne dont le texte change repasse en revue si le site modère a priori ou si un terme est surveillé
    let status: ProProfileStatus | undefined;
    let flagData: Pick<Prisma.ProProfileUncheckedUpdateInput, 'isFlagged' | 'flagReasons'> = {};
    if (existing?.status === ProProfileStatus.PUBLISHED || existing?.status === ProProfileStatus.PAUSED) {
      const changed =
        existing.headline !== data.headline ||
        existing.about !== data.about ||
        existing.businessName !== data.businessName ||
        existing.services.join('|') !== data.services.join('|') ||
        existing.skills.join('|') !== data.skills.join('|');
      if (changed) {
        const pre = (await this.settings.get<string>('moderation.mode')) === 'PRE';
        if (pre || mod.action === 'FLAG') {
          status = ProProfileStatus.PENDING_REVIEW;
          flagData = { isFlagged: mod.action === 'FLAG', flagReasons: mod.matches.map((m) => `term:${m}`) };
        }
      }
    }

    const id = await this.prisma.$transaction(async (tx) => {
      const profile = existing
        ? await tx.proProfile.update({ where: { id: existing.id }, data: { ...data, ...(status ? { status } : {}), ...flagData } })
        : await tx.proProfile.create({ data: { ...data, userId: user.id } });
      if (dto.experiences) {
        await tx.proExperience.deleteMany({ where: { profileId: profile.id } });
        await tx.proExperience.createMany({
          data: dto.experiences.map((e, i) => ({
            profileId: profile.id,
            title: e.title.trim(),
            company: e.company?.trim() || null,
            description: e.description?.trim() || null,
            startYear: e.startYear,
            endYear: e.endYear && e.endYear >= e.startYear ? e.endYear : null,
            position: i,
          })),
        });
      }
      if (dto.certifications) {
        await tx.proCertification.deleteMany({ where: { profileId: profile.id } });
        await tx.proCertification.createMany({
          data: dto.certifications.map((c, i) => ({ profileId: profile.id, name: c.name.trim(), issuer: c.issuer?.trim() || null, year: c.year ?? null, position: i })),
        });
      }
      return profile.id;
    });
    void id;
    return this.mine(user, lang);
  }

  async publish(user: AuthUser, lang: Lang) {
    await this.assertEnabled();
    const p = await this.prisma.proProfile.findUnique({ where: { userId: user.id }, include: { photos: { select: { id: true } }, experiences: { select: { id: true } }, certifications: { select: { id: true } } } });
    if (!p) throw E.notFound('errors.pros.notFound');
    if (p.status === ProProfileStatus.PUBLISHED || p.status === ProProfileStatus.PENDING_REVIEW) return this.mine(user, lang);
    if (p.status === ProProfileStatus.SUSPENDED) throw E.forbidden('errors.pros.suspended');
    if (p.status === ProProfileStatus.PAUSED) return this.resume(user, lang);

    const comp = completeness(this.completenessInput(p));
    if (!comp.canPublish) throw E.badRequest('errors.pros.incomplete', undefined, { missing: comp.missing });

    await this.packs.assertListingAllowed(p.countryCode);
    await this.packs.assertSameCountry(user.id, p.countryCode);
    const { awaitingIdentity } = await this.verification.assertCanPublish(user, p.countryCode);
    const mod = await this.moderation.check(p.headline, p.about, p.businessName, ...p.services, ...p.skills);
    if (mod.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, mod.matches);
    const pre = (await this.settings.get<string>('moderation.mode')) === 'PRE';
    const flagged = mod.action === 'FLAG';
    const goesLive = !pre && !flagged && !awaitingIdentity;

    await this.prisma.proProfile.update({
      where: { id: p.id },
      data: {
        status: goesLive ? ProProfileStatus.PUBLISHED : ProProfileStatus.PENDING_REVIEW,
        isFlagged: flagged,
        flagReasons: mod.matches.map((m) => `term:${m}`),
        awaitingIdentity,
        rejectionReason: null,
        publishedAt: goesLive ? new Date() : p.publishedAt,
        lastActiveAt: new Date(),
      },
    });
    return this.mine(user, lang);
  }

  async pause(user: AuthUser, lang: Lang) {
    const p = await this.ownProfile(user.id);
    if (p.status !== ProProfileStatus.PUBLISHED) throw E.badRequest('errors.pros.invalidStatus');
    await this.prisma.proProfile.update({ where: { id: p.id }, data: { status: ProProfileStatus.PAUSED } });
    return this.mine(user, lang);
  }

  async resume(user: AuthUser, lang: Lang) {
    const p = await this.ownProfile(user.id);
    if (p.status !== ProProfileStatus.PAUSED) throw E.badRequest('errors.pros.invalidStatus');
    await this.prisma.proProfile.update({ where: { id: p.id }, data: { status: ProProfileStatus.PUBLISHED, lastActiveAt: new Date() } });
    return this.mine(user, lang);
  }

  /** Bascule rapide « disponible maintenant / cette semaine / occupé » depuis le tableau de bord. */
  async setAvailability(user: AuthUser, availability: 'AVAILABLE_NOW' | 'THIS_WEEK' | 'BUSY', note: string | undefined, lang: Lang) {
    const p = await this.ownProfile(user.id);
    await this.prisma.proProfile.update({ where: { id: p.id }, data: { availability, availabilityNote: note?.trim() || null, lastActiveAt: new Date() } });
    return this.mine(user, lang);
  }

  async remove(user: AuthUser) {
    const p = await this.ownProfile(user.id);
    const photos = await this.prisma.proPhoto.findMany({ where: { profileId: p.id }, select: { storageKey: true } });
    const open = await this.prisma.proRequestTarget.count({ where: { profileId: p.id, status: { in: ['SENT', 'VIEWED', 'ACCEPTED', 'QUOTED'] }, request: { status: 'OPEN' } } });
    if (open) throw E.conflict('errors.pros.hasOpenRequests');
    await this.prisma.proProfile.delete({ where: { id: p.id } });
    for (const ph of photos) await this.storage.deleteImage(ph.storageKey).catch(() => undefined);
    return { deleted: true };
  }

  // ---------------------------------------------------------------- photos de réalisations
  async addPhotos(user: AuthUser, files: Express.Multer.File[] | undefined) {
    const p = await this.ownProfile(user.id);
    if (!files?.length) throw E.badRequest('errors.upload.missing');
    const max = await this.settings.number('pros.maxPhotos');
    const existing = await this.prisma.proPhoto.findMany({ where: { profileId: p.id }, select: { position: true } });
    if (existing.length + files.length > max) throw E.badRequest('errors.pros.maxPhotos', { count: max });
    let position = existing.reduce((m, i) => Math.max(m, i.position), -1) + 1;
    const created = [];
    for (const file of files) {
      const img = await this.storage.saveImage(file.buffer, `pros/${p.id}`);
      created.push(
        await this.prisma.proPhoto.create({ data: { profileId: p.id, url: img.url, thumbUrl: img.thumbUrl, storageKey: img.key, position: position++ } }),
      );
    }
    await this.prisma.proProfile.update({ where: { id: p.id }, data: { lastActiveAt: new Date() } });
    return created.map((c) => ({ id: c.id, url: c.url, thumbUrl: c.thumbUrl, caption: c.caption, position: c.position }));
  }

  async updatePhoto(user: AuthUser, photoId: string, caption?: string) {
    const p = await this.ownProfile(user.id);
    const photo = await this.prisma.proPhoto.findFirst({ where: { id: photoId, profileId: p.id } });
    if (!photo) throw E.notFound('errors.pros.photoNotFound');
    if (caption) {
      const mod = await this.moderation.check(caption);
      if (mod.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, mod.matches);
    }
    return this.prisma.proPhoto.update({ where: { id: photoId }, data: { caption: caption?.trim() || null }, select: { id: true, url: true, thumbUrl: true, caption: true, position: true } });
  }

  async removePhoto(user: AuthUser, photoId: string) {
    const p = await this.ownProfile(user.id);
    const photo = await this.prisma.proPhoto.findFirst({ where: { id: photoId, profileId: p.id } });
    if (!photo) throw E.notFound('errors.pros.photoNotFound');
    await this.prisma.proPhoto.delete({ where: { id: photoId } });
    await this.storage.deleteImage(photo.storageKey).catch(() => undefined);
    return { deleted: true };
  }

  // ---------------------------------------------------------------- assistant
  /** Génère une présentation prête à modifier (déterministe, dans la langue de l'utilisateur). */
  async assistBio(user: AuthUser, dto: BioAssistDto, lang: Lang) {
    const trade = await this.trades.getActive(dto.tradeId);
    const city = dto.cityId ? await this.prisma.city.findUnique({ where: { id: dto.cityId }, select: { name: true } }) : null;
    const t = (k: string, params?: Record<string, string | number>) => this.i18n.t(`pros.bio.${k}`, lang, params);
    const tradeName = localize(trade.name, lang);
    const years = dto.yearsExperience ?? 0;
    const skills = cleanList(dto.skills, 6);
    const services = cleanList(dto.services, 5, 80);
    const bio = composeBio([
      years > 0 ? t('introYears', { trade: tradeName, years }) : t('intro', { trade: tradeName }),
      city ? t('where', { city: city.name }) : null,
      services.length ? t('services', { list: services.join(', ') }) : null,
      skills.length ? t('skills', { list: skills.join(', ') }) : null,
      dto.travels === false ? null : t('travels'),
      dto.emergency ? t('emergency') : null,
      dto.ownTools === false ? null : t('tools'),
      t('closing'),
    ]);
    const headline = years > 0 ? t('headlineYears', { trade: tradeName, years }) : t('headline', { trade: tradeName });
    return {
      headline,
      about: bio,
      suggestedSkills: localizedList(trade.suggestedSkills, lang),
      suggestedServices: localizedList(trade.suggestedServices, lang),
      userId: user.id,
    };
  }

  // ================================================================ administration
  async adminList(q: import('./dto/pros.dto').AdminListProsDto) {
    const where: Prisma.ProProfileWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.tradeId ? { primaryTradeId: q.tradeId } : {}),
      ...(q.flagged !== undefined ? { isFlagged: q.flagged } : {}),
      ...(q.q?.trim()
        ? { OR: [
            { headline: { contains: q.q.trim(), mode: 'insensitive' } },
            { businessName: { contains: q.q.trim(), mode: 'insensitive' } },
            { user: { displayName: { contains: q.q.trim(), mode: 'insensitive' } } },
            { user: { email: { contains: q.q.trim(), mode: 'insensitive' } } },
          ] }
        : {}),
    };
    const [rows, total, counts] = await Promise.all([
      this.prisma.proProfile.findMany({
        where,
        include: {
          user: { select: { id: true, displayName: true, email: true, avatarUrl: true, identityStatus: true, status: true } },
          primaryTrade: { select: { id: true, key: true, name: true } },
          city: { select: { id: true, name: true } },
          _count: { select: { photos: true, targets: true } },
        },
        orderBy: q.status === 'PENDING_REVIEW' ? { updatedAt: 'asc' } : { updatedAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.proProfile.count({ where }),
      this.prisma.proProfile.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return {
      ...paginate(
        rows.map((r) => ({
          id: r.id, status: r.status, headline: r.headline, about: r.about, businessName: r.businessName, isFlagged: r.isFlagged, flagReasons: r.flagReasons,
          awaitingIdentity: r.awaitingIdentity, rejectionReason: r.rejectionReason, featuredUntil: r.featuredUntil, publishedAt: r.publishedAt, createdAt: r.createdAt,
          countryCode: r.countryCode, city: r.city, trade: { id: r.primaryTrade.id, key: r.primaryTrade.key, name: r.primaryTrade.name },
          user: r.user, photos: r._count.photos, requests: r.requestCount, hired: r.hiredCount, rating: { average: Math.round(r.ratingAvg * 10) / 10, count: r.ratingCount },
        })),
        total, q.page, q.limit,
      ),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    };
  }

  async approve(actor: AuthUser, id: string) {
    const p = await this.adminTarget(id);
    if (p.status !== ProProfileStatus.PENDING_REVIEW && p.status !== ProProfileStatus.REJECTED && p.status !== ProProfileStatus.SUSPENDED) throw E.badRequest('errors.pros.invalidStatus');
    const stillAwaitingId = await this.prisma.user.findUnique({ where: { id: p.userId }, select: { identityStatus: true } });
    await this.prisma.proProfile.update({
      where: { id },
      data: { status: ProProfileStatus.PUBLISHED, isFlagged: false, flagReasons: [], rejectionReason: null, awaitingIdentity: stillAwaitingId?.identityStatus === 'PENDING', publishedAt: p.publishedAt ?? new Date() },
    });
    await this.audit.log({ actorId: actor.id, action: 'pro.approve', entityType: 'ProProfile', entityId: id });
    await this.notifications.notify({ userId: p.userId, type: NotificationType.PRO_REQUEST, key: 'pros.approved', data: { profileId: id } });
    return { id, status: ProProfileStatus.PUBLISHED };
  }

  async reject(actor: AuthUser, id: string, reason: string) {
    const p = await this.adminTarget(id);
    await this.prisma.proProfile.update({ where: { id }, data: { status: ProProfileStatus.REJECTED, rejectionReason: reason.trim() } });
    await this.audit.log({ actorId: actor.id, action: 'pro.reject', entityType: 'ProProfile', entityId: id, metadata: { reason } });
    await this.notifications.notify({ userId: p.userId, type: NotificationType.PRO_REQUEST, key: 'pros.rejected', params: { reason: reason.trim() }, data: { profileId: id } });
    return { id, status: ProProfileStatus.REJECTED };
  }

  async suspend(actor: AuthUser, id: string, reason: string) {
    const p = await this.adminTarget(id);
    await this.prisma.proProfile.update({ where: { id }, data: { status: ProProfileStatus.SUSPENDED, rejectionReason: reason.trim() } });
    await this.audit.log({ actorId: actor.id, action: 'pro.suspend', entityType: 'ProProfile', entityId: id, metadata: { reason } });
    await this.notifications.notify({ userId: p.userId, type: NotificationType.PRO_REQUEST, key: 'pros.suspended', params: { reason: reason.trim() }, data: { profileId: id } });
    return { id, status: ProProfileStatus.SUSPENDED };
  }

  async feature(actor: AuthUser, id: string, days: number) {
    await this.adminTarget(id);
    const featuredUntil = days > 0 ? new Date(Date.now() + days * 86_400_000) : null;
    await this.prisma.proProfile.update({ where: { id }, data: { featuredUntil } });
    await this.audit.log({ actorId: actor.id, action: days > 0 ? 'pro.feature' : 'pro.unfeature', entityType: 'ProProfile', entityId: id, metadata: { days } });
    return { id, featuredUntil };
  }

  // ================================================================ interne
  async ownProfile(userId: string) {
    const p = await this.prisma.proProfile.findUnique({ where: { userId } });
    if (!p) throw E.notFound('errors.pros.notFound');
    return p;
  }

  private async adminTarget(id: string) {
    const p = await this.prisma.proProfile.findUnique({ where: { id } });
    if (!p) throw E.notFound('errors.pros.notFound');
    return p;
  }

  private async defaultCurrency(countryCode: string): Promise<string> {
    const c = await this.prisma.country.findUnique({ where: { code: countryCode }, select: { currencyCode: true } });
    return c?.currencyCode ?? 'XOF';
  }

  private completenessInput(
    p: { headline: string; about: string; primaryTradeId: string; cityId: string | null; yearsExperience: number; skills: string[]; services: string[]; priceFrom: Prisma.Decimal | null; priceUnit: string; whatsapp: string | null; languages: string[] } & {
      photos?: unknown[]; experiences?: unknown[]; certifications?: unknown[];
    },
    avatar = false,
  ): CompletenessInput {
    return {
      headline: p.headline, about: p.about, primaryTradeId: p.primaryTradeId, cityId: p.cityId, yearsExperience: p.yearsExperience,
      skills: p.skills, services: p.services, photos: p.photos?.length ?? 0, experiences: p.experiences?.length ?? 0, certifications: p.certifications?.length ?? 0,
      priceFrom: toNumber(p.priceFrom), priceUnit: p.priceUnit, whatsapp: p.whatsapp, languages: p.languages, avatar,
    };
  }

  private rankInput(r: CardRow, sameCityId: string | undefined, now: number) {
    return {
      featured: Boolean(r.featuredUntil && r.featuredUntil.getTime() > now),
      availability: r.availability,
      ratingAvg: r.ratingAvg,
      ratingCount: r.ratingCount,
      responseRate: responseRate(r.requestCount, r.respondedCount),
      avgResponseMinutes: r.avgResponseMinutes,
      hiredCount: r.hiredCount,
      yearsExperience: r.yearsExperience,
      identityVerified: r.user.identityStatus === 'VERIFIED',
      photos: r.photos.length,
      sameCity: Boolean(sameCityId && r.cityId === sameCityId),
      lastActiveDaysAgo: Math.floor((now - r.lastActiveAt.getTime()) / 86_400_000),
    };
  }

  /** Carte publique d'un artisan : jamais d'e-mail ni de téléphone. */
  card(r: CardRow | FullRow, lang: Lang) {
    return {
      id: r.id,
      userId: r.userId,
      businessName: r.businessName,
      headline: r.headline,
      user: {
        id: r.user.id,
        displayName: r.user.displayName,
        avatarUrl: r.user.avatarUrl,
        identityVerified: r.user.identityStatus === 'VERIFIED',
        phoneVerified: Boolean(r.user.phoneVerifiedAt),
        memberSince: r.user.createdAt,
        lastSeenAt: r.user.lastSeenAt,
      },
      trade: { id: r.primaryTrade.id, key: r.primaryTrade.key, name: localize(r.primaryTrade.name, lang), icon: r.primaryTrade.icon },
      yearsExperience: r.yearsExperience,
      city: r.city,
      countryCode: r.countryCode,
      neighborhood: r.neighborhood,
      price: { from: toNumber(r.priceFrom), unit: r.priceUnit, currency: r.currencyCode },
      availability: r.availability,
      emergency: r.emergency,
      travels: r.travels,
      skills: r.skills.slice(0, 8),
      rating: { average: Math.round(r.ratingAvg * 10) / 10, count: r.ratingCount },
      stats: {
        responseRate: Math.round(responseRate(r.requestCount, r.respondedCount) * 100),
        avgResponseMinutes: r.avgResponseMinutes,
        hired: r.hiredCount,
      },
      cover: r.photos[0]?.thumbUrl ?? null,
      photoCount: r.photos.length,
      featured: Boolean(r.featuredUntil && r.featuredUntil.getTime() > Date.now()),
    };
  }
}
