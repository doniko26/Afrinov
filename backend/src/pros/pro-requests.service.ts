import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, Prisma, ProProfileStatus, ProRequestStatus, ProTargetStatus } from '@prisma/client';
import { PacksService } from '../packs/packs.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MessagingService } from '../messaging/messaging.service';
import { StorageService } from '../storage/storage.service';
import { I18nService } from '../i18n/i18n.service';
import { E } from '../common/errors';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import { toNumber } from '../common/utils/decimal.util';
import { localize } from '../common/utils/text.util';
import type { AuthUser, Lang } from '../common/types';
import { AddTargetsDto, CreateProRequestDto, ListInboxDto, ListMyRequestsDto, RespondDto } from './dto/pros.dto';
import { ProsService } from './pros.service';
import {
  ACTIVE_TARGET,
  CONTACT_REVEALED,
  canHire,
  canRespond,
  isOwnRequestPhoto,
  nextAvgResponse,
  rankScore,
  requestReference,
  responseRate,
} from './pros.logic';

const TARGET_INCLUDE = {
  profile: {
    include: {
      user: { select: { id: true, displayName: true, avatarUrl: true, identityStatus: true, phoneVerifiedAt: true, createdAt: true, lastSeenAt: true, status: true } },
      primaryTrade: { select: { id: true, key: true, name: true, icon: true } },
      city: { select: { id: true, name: true } },
      photos: { orderBy: { position: 'asc' }, take: 1, select: { id: true, url: true, thumbUrl: true, caption: true } },
    },
  },
} satisfies Prisma.ProRequestTargetInclude;

const REQUEST_INCLUDE = {
  trade: { select: { id: true, key: true, name: true, icon: true } },
  city: { select: { id: true, name: true } },
  targets: { include: TARGET_INCLUDE, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.ProRequestInclude;

type RequestRow = Prisma.ProRequestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

/**
 * Demandes de service : un client décrit son besoin et l'envoie à PLUSIEURS artisans à la fois
 * (si Pierre ne répond pas, Paul répondra). Chaque artisan répond indépendamment ; le client retient
 * celui qu'il préfère, les autres sont prévenus poliment.
 */
@Injectable()
export class ProRequestsService {
  private readonly logger = new Logger(ProRequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly moderation: ModerationService,
    private readonly notifications: NotificationsService,
    private readonly messaging: MessagingService,
    private readonly storage: StorageService,
    private readonly i18n: I18nService,
    private readonly pros: ProsService,
    private readonly packs: PacksService,
  ) {}

  // ================================================================ client
  /** Photos du besoin (fuite, mur fissuré…) : envoyées avant la demande, rattachées au dossier du client. */
  async uploadPhotos(user: AuthUser, files: Express.Multer.File[] | undefined) {
    await this.pros.assertEnabled();
    if (!files?.length) throw E.badRequest('errors.upload.missing');
    if (files.length > 4) throw E.badRequest('errors.pros.maxRequestPhotos', { count: 4 });
    const urls: string[] = [];
    for (const f of files) {
      const img = await this.storage.saveImage(f.buffer, `pro-requests/${user.id}`, 1280);
      urls.push(img.url);
    }
    return { urls };
  }

  async create(user: AuthUser, dto: CreateProRequestDto, lang: Lang) {
    await this.pros.assertEnabled();
    const [maxBatch, maxOpen, expiryHours] = await Promise.all([
      this.settings.number('pros.maxBatchSize'),
      this.settings.number('pros.maxOpenRequests'),
      this.settings.number('pros.requestExpiryHours'),
    ]);
    const profileIds = [...new Set(dto.profileIds)];
    if (!profileIds.length) throw E.badRequest('errors.pros.noTargets');
    if (profileIds.length > maxBatch) throw E.badRequest('errors.pros.tooManyTargets', { max: maxBatch });
    if ((await this.prisma.proRequest.count({ where: { clientId: user.id, status: ProRequestStatus.OPEN } })) >= maxOpen) {
      throw E.tooMany('errors.pros.tooManyOpen', { max: maxOpen });
    }

    const trade = await this.prisma.tradeCategory.findUnique({ where: { id: dto.tradeId } });
    if (!trade || !trade.isActive || !trade.parentId) throw E.badRequest('errors.pros.tradeInvalid');
    const country = dto.countryCode.toUpperCase();
    await this.packs.assertSameCountry(user.id, country);
    if (dto.cityId) {
      const city = await this.prisma.city.findUnique({ where: { id: dto.cityId }, select: { countryCode: true } });
      if (!city || city.countryCode !== country) throw E.badRequest('errors.pros.cityInvalid');
    }
    const photoUrls = (dto.photoUrls ?? []).filter((u) => isOwnRequestPhoto(u, user.id));
    if (photoUrls.length !== (dto.photoUrls ?? []).length) throw E.badRequest('errors.pros.photosInvalid');

    const mod = await this.moderation.check(dto.title, dto.description);
    if (mod.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, mod.matches);

    const profiles = await this.eligibleProfiles(user.id, profileIds);
    if (!profiles.length) throw E.badRequest('errors.pros.noTargets');
    const already = await this.prisma.proRequestTarget.count({
      where: { profileId: { in: profiles.map((p) => p.id) }, status: { in: ACTIVE_TARGET }, request: { clientId: user.id, status: ProRequestStatus.OPEN, tradeId: trade.id } },
    });
    if (already) throw E.conflict('errors.pros.alreadyRequested');

    const expiresAt = new Date(Date.now() + expiryHours * 3_600_000);
    const request = await this.prisma.$transaction(async (tx) => {
      const created = await tx.proRequest.create({
        data: {
          reference: await this.uniqueReference(),
          clientId: user.id,
          tradeId: trade.id,
          title: dto.title.trim(),
          description: dto.description.trim(),
          countryCode: country,
          cityId: dto.cityId ?? null,
          neighborhood: dto.neighborhood?.trim() || null,
          urgency: dto.urgency ?? 'FLEXIBLE',
          budgetMax: dto.budgetMax === undefined ? null : new Prisma.Decimal(dto.budgetMax),
          currencyCode: dto.budgetMax === undefined ? null : (dto.currencyCode ?? profiles[0].currencyCode).toUpperCase(),
          photoUrls,
          expiresAt,
        },
      });
      await tx.proRequestTarget.createMany({ data: profiles.map((p) => ({ requestId: created.id, profileId: p.id, proUserId: p.userId })) });
      await tx.proProfile.updateMany({ where: { id: { in: profiles.map((p) => p.id) } }, data: { requestCount: { increment: 1 } } });
      return created;
    });

    const client = await this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } });
    await this.notifyTargets(profiles.map((p) => p.userId), request.id, {
      key: 'pros.newRequest',
      params: { name: client?.displayName ?? '', trade: localize(trade.name, 'fr'), title: request.title },
    });
    return this.clientDetail(user.id, request.id, lang);
  }

  /** Ajoute d'autres artisans à une demande ouverte (« Pierre ne répond pas : essayons Paul »). */
  async addTargets(user: AuthUser, requestId: string, dto: AddTargetsDto, lang: Lang) {
    const req = await this.ownRequest(user.id, requestId);
    if (req.status !== ProRequestStatus.OPEN) throw E.badRequest('errors.pros.requestClosed');
    const maxTotal = await this.settings.number('pros.maxTargetsPerRequest');
    const existing = await this.prisma.proRequestTarget.findMany({ where: { requestId }, select: { profileId: true } });
    const known = new Set(existing.map((t) => t.profileId));
    const wanted = [...new Set(dto.profileIds)].filter((id) => !known.has(id));
    if (!wanted.length) throw E.conflict('errors.pros.alreadyRequested');
    if (existing.length + wanted.length > maxTotal) throw E.badRequest('errors.pros.tooManyTargets', { max: maxTotal });
    const profiles = await this.eligibleProfiles(user.id, wanted);
    if (!profiles.length) throw E.badRequest('errors.pros.noTargets');

    await this.prisma.$transaction([
      this.prisma.proRequestTarget.createMany({ data: profiles.map((p) => ({ requestId, profileId: p.id, proUserId: p.userId })) }),
      this.prisma.proProfile.updateMany({ where: { id: { in: profiles.map((p) => p.id) } }, data: { requestCount: { increment: 1 } } }),
    ]);
    const [client, trade] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } }),
      this.prisma.tradeCategory.findUnique({ where: { id: req.tradeId }, select: { name: true } }),
    ]);
    await this.notifyTargets(profiles.map((p) => p.userId), requestId, {
      key: 'pros.newRequest',
      params: { name: client?.displayName ?? '', trade: localize(trade?.name, 'fr'), title: req.title },
    });
    return this.clientDetail(user.id, requestId, lang);
  }

  async myRequests(user: AuthUser, q: ListMyRequestsDto, lang: Lang) {
    const where: Prisma.ProRequestWhereInput = {
      clientId: user.id,
      ...(q.scope === 'active' ? { status: ProRequestStatus.OPEN } : q.scope === 'done' ? { status: { not: ProRequestStatus.OPEN } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.proRequest.findMany({
        where,
        include: { trade: { select: { id: true, key: true, name: true, icon: true } }, city: { select: { id: true, name: true } }, targets: { select: { status: true } } },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.proRequest.count({ where }),
    ]);
    return paginate(
      rows.map((r) => ({
        id: r.id,
        reference: r.reference,
        title: r.title,
        status: r.status,
        urgency: r.urgency,
        trade: { id: r.trade.id, key: r.trade.key, name: localize(r.trade.name, lang), icon: r.trade.icon },
        city: r.city,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        counts: this.countTargets(r.targets),
      })),
      total, q.page, q.limit,
    );
  }

  async clientDetail(userId: string, requestId: string, lang: Lang) {
    const req = await this.prisma.proRequest.findFirst({ where: { id: requestId, clientId: userId }, include: REQUEST_INCLUDE });
    if (!req) throw E.notFound('errors.pros.requestNotFound');
    const hiredIds = req.targets.filter((t) => t.status === ProTargetStatus.HIRED).map((t) => t.id);
    const reviewed = hiredIds.length
      ? await this.prisma.review.findMany({ where: { authorId: userId, sourceKey: { in: hiredIds.map((id) => `pro:${id}`) } }, select: { sourceKey: true } })
      : [];
    const reviewedKeys = new Set(reviewed.map((r) => r.sourceKey));
    return this.presentRequest(req, lang, reviewedKeys);
  }

  async cancel(user: AuthUser, requestId: string, lang: Lang) {
    const req = await this.ownRequest(user.id, requestId);
    if (req.status !== ProRequestStatus.OPEN) throw E.badRequest('errors.pros.requestClosed');
    const responded = await this.prisma.proRequestTarget.findMany({ where: { requestId, status: { in: ['ACCEPTED', 'QUOTED'] } }, select: { proUserId: true, id: true } });
    await this.prisma.$transaction([
      this.prisma.proRequestTarget.updateMany({ where: { requestId, status: { in: ACTIVE_TARGET } }, data: { status: ProTargetStatus.WITHDRAWN } }),
      this.prisma.proRequest.update({ where: { id: requestId }, data: { status: ProRequestStatus.CANCELLED, closedAt: new Date() } }),
    ]);
    for (const t of responded) {
      await this.notifications.notify({ userId: t.proUserId, type: NotificationType.PRO_REQUEST, key: 'pros.cancelled', params: { title: req.title }, data: { requestId, targetId: t.id } });
    }
    return this.clientDetail(user.id, requestId, lang);
  }

  /** « Retenir » un artisan : la demande se ferme, les autres sont prévenus avec politesse. */
  async hire(user: AuthUser, requestId: string, targetId: string, lang: Lang) {
    const req = await this.ownRequest(user.id, requestId);
    if (req.status !== ProRequestStatus.OPEN) throw E.badRequest('errors.pros.requestClosed');
    const target = await this.prisma.proRequestTarget.findFirst({ where: { id: targetId, requestId } });
    if (!target) throw E.notFound('errors.pros.targetNotFound');
    if (!canHire(target.status)) throw E.badRequest('errors.pros.notResponded');

    const others = await this.prisma.proRequestTarget.findMany({ where: { requestId, id: { not: targetId }, status: { in: ACTIVE_TARGET } }, select: { id: true, proUserId: true } });
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.proRequestTarget.update({ where: { id: targetId }, data: { status: ProTargetStatus.HIRED, hiredAt: now } }),
      this.prisma.proRequestTarget.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { status: ProTargetStatus.NOT_RETAINED } }),
      this.prisma.proRequest.update({ where: { id: requestId }, data: { status: ProRequestStatus.HIRED, hiredTargetId: targetId, closedAt: now } }),
      this.prisma.proProfile.update({ where: { id: target.profileId }, data: { hiredCount: { increment: 1 }, lastActiveAt: now } }),
    ]);
    await this.notifications.notify({ userId: target.proUserId, type: NotificationType.PRO_REQUEST, key: 'pros.hired', params: { title: req.title }, data: { requestId, targetId, conversationId: target.conversationId ?? undefined } });
    for (const o of others) {
      await this.notifications.notify({ userId: o.proUserId, type: NotificationType.PRO_REQUEST, key: 'pros.notRetained', params: { title: req.title }, data: { requestId, targetId: o.id } });
    }
    return this.clientDetail(user.id, requestId, lang);
  }

  /** Autres artisans du même métier et de la même ville, pas encore sollicités — classés par pertinence. */
  async suggestions(user: AuthUser, requestId: string, lang: Lang) {
    const req = await this.ownRequest(user.id, requestId);
    const known = await this.prisma.proRequestTarget.findMany({ where: { requestId }, select: { profileId: true } });
    const rows = await this.prisma.proProfile.findMany({
      where: {
        status: ProProfileStatus.PUBLISHED,
        user: { status: 'ACTIVE' },
        userId: { not: user.id },
        id: { notIn: known.map((k) => k.profileId) },
        countryCode: req.countryCode,
        ...(req.cityId ? { cityId: req.cityId } : {}),
        availability: { not: 'BUSY' },
        OR: [{ primaryTradeId: req.tradeId }, { extraTradeIds: { has: req.tradeId } }],
      },
      include: {
        user: { select: { id: true, displayName: true, avatarUrl: true, identityStatus: true, phoneVerifiedAt: true, createdAt: true, lastSeenAt: true, status: true } },
        primaryTrade: { select: { id: true, key: true, name: true, icon: true } },
        city: { select: { id: true, name: true } },
        photos: { orderBy: { position: 'asc' }, take: 6, select: { id: true, url: true, thumbUrl: true, caption: true } },
      },
      take: 60,
    });
    const now = Date.now();
    return rows
      .map((r) => ({
        r,
        s: rankScore({
          featured: Boolean(r.featuredUntil && r.featuredUntil.getTime() > now),
          availability: r.availability, ratingAvg: r.ratingAvg, ratingCount: r.ratingCount,
          responseRate: responseRate(r.requestCount, r.respondedCount), avgResponseMinutes: r.avgResponseMinutes,
          hiredCount: r.hiredCount, yearsExperience: r.yearsExperience, identityVerified: r.user.identityStatus === 'VERIFIED',
          photos: r.photos.length, sameCity: true, lastActiveDaysAgo: Math.floor((now - r.lastActiveAt.getTime()) / 86_400_000),
        }),
      }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 6)
      .map((x) => this.pros.card(x.r, lang));
  }

  // ================================================================ artisan : boîte de réception
  async inbox(user: AuthUser, q: ListInboxDto, lang: Lang) {
    const scope = q.scope ?? 'active';
    const where: Prisma.ProRequestTargetWhereInput = {
      proUserId: user.id,
      ...(scope === 'new' ? { status: { in: ['SENT', 'VIEWED'] }, request: { status: ProRequestStatus.OPEN } }
        : scope === 'active' ? { OR: [{ status: { in: ['SENT', 'VIEWED', 'ACCEPTED', 'QUOTED'] }, request: { status: ProRequestStatus.OPEN } }, { status: ProTargetStatus.HIRED }] }
        : { OR: [{ status: { in: ['DECLINED', 'NOT_RETAINED', 'EXPIRED', 'WITHDRAWN'] } }, { status: { in: ['SENT', 'VIEWED', 'ACCEPTED', 'QUOTED'] }, request: { status: { not: ProRequestStatus.OPEN } } }] }),
    };
    const [rows, total, newCount] = await Promise.all([
      this.prisma.proRequestTarget.findMany({ where, include: { request: { include: this.inboxRequestInclude() } }, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.proRequestTarget.count({ where }),
      this.prisma.proRequestTarget.count({ where: { proUserId: user.id, status: { in: ['SENT', 'VIEWED'] }, request: { status: ProRequestStatus.OPEN } } }),
    ]);
    return { ...paginate(rows.map((t) => this.presentInbox(t, lang)), total, q.page, q.limit), newCount };
  }

  async inboxDetail(user: AuthUser, targetId: string, lang: Lang) {
    const t = await this.prisma.proRequestTarget.findFirst({ where: { id: targetId, proUserId: user.id }, include: { request: { include: this.inboxRequestInclude() } } });
    if (!t) throw E.notFound('errors.pros.targetNotFound');
    if (t.status === ProTargetStatus.SENT) {
      const updated = await this.prisma.proRequestTarget.update({ where: { id: t.id }, data: { status: ProTargetStatus.VIEWED, viewedAt: new Date() }, include: { request: { include: this.inboxRequestInclude() } } });
      return this.presentInbox(updated, lang, true);
    }
    return this.presentInbox(t, lang, true);
  }

  async respond(user: AuthUser, targetId: string, dto: RespondDto, lang: Lang) {
    const target = await this.prisma.proRequestTarget.findFirst({ where: { id: targetId, proUserId: user.id }, include: { request: true, profile: true } });
    if (!target) throw E.notFound('errors.pros.targetNotFound');
    if (target.request.status !== ProRequestStatus.OPEN) throw E.badRequest('errors.pros.requestClosed');
    if (!canRespond(target.status)) throw E.badRequest('errors.pros.invalidStatus');
    const message = dto.message?.trim() ?? '';

    const client = await this.prisma.user.findUnique({ where: { id: target.request.clientId }, select: { id: true, locale: true, displayName: true } });
    if (!client) throw E.notFound('errors.user.notFound');
    const proName = target.profile.businessName ?? (await this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } }))?.displayName ?? '';
    const trade = await this.prisma.tradeCategory.findUnique({ where: { id: target.request.tradeId }, select: { name: true } });
    const firstResponse = target.respondedAt === null;
    const now = new Date();

    if (dto.action === 'DECLINE') {
      if (message) {
        const mod = await this.moderation.check(message);
        if (mod.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, mod.matches);
      }
      await this.prisma.$transaction([
        this.prisma.proRequestTarget.update({ where: { id: targetId }, data: { status: ProTargetStatus.DECLINED, respondedAt: now, responseMessage: message || null } }),
        ...this.statsUpdate(target, firstResponse, now),
      ]);
      await this.notifications.notify({ userId: client.id, type: NotificationType.PRO_REQUEST, key: 'pros.declined', params: { name: proName, title: target.request.title }, data: { requestId: target.requestId, targetId } });
      await this.checkAllDeclined(target.requestId, client.id, target.request.title);
      return { id: targetId, status: ProTargetStatus.DECLINED };
    }

    if (message.length < 5) throw E.badRequest('errors.pros.messageRequired');
    let quoteAmount: number | null = null;
    let quoteCurrency: string | null = null;
    if (dto.action === 'QUOTE') {
      if (!dto.quoteAmount || dto.quoteAmount <= 0) throw E.badRequest('errors.pros.quoteRequired');
      quoteAmount = dto.quoteAmount;
      quoteCurrency = (dto.quoteCurrency ?? target.profile.currencyCode).toUpperCase();
    }

    // la conversation s'ouvre à la première réponse positive ; le message est écrit dans la langue du client
    const L = (client.locale as Lang) ?? 'fr';
    const lines = [
      this.i18n.t('pros.chat.context', L, { ref: target.request.reference, title: target.request.title }),
      message,
      quoteAmount !== null ? this.i18n.t('pros.chat.quote', L, { amount: quoteAmount, currency: quoteCurrency }) : '',
    ].filter(Boolean);
    const started = await this.messaging.start(user, { recipientId: client.id, body: lines.join('\n') }, { silent: true });

    const status = dto.action === 'QUOTE' ? ProTargetStatus.QUOTED : ProTargetStatus.ACCEPTED;
    await this.prisma.$transaction([
      this.prisma.proRequestTarget.update({
        where: { id: targetId },
        data: {
          status,
          respondedAt: target.respondedAt ?? now,
          responseMessage: message,
          quoteAmount: quoteAmount === null ? null : new Prisma.Decimal(quoteAmount),
          quoteCurrency,
          conversationId: started.conversationId,
        },
      }),
      ...this.statsUpdate(target, firstResponse, now),
    ]);
    await this.notifications.notify({
      userId: client.id,
      type: NotificationType.PRO_REQUEST,
      key: status === ProTargetStatus.QUOTED ? 'pros.quoted' : 'pros.accepted',
      params: { name: proName, title: target.request.title, trade: localize(trade?.name, L), amount: quoteAmount ?? '', currency: quoteCurrency ?? '' },
      data: { requestId: target.requestId, targetId, conversationId: started.conversationId },
    });
    return { id: targetId, status, conversationId: started.conversationId };
  }

  // ================================================================ planificateur
  /** Relances, propositions d'autres artisans et expiration. Appelée toutes les 30 min par le planificateur. */
  async runMaintenance(): Promise<void> {
    const now = new Date();
    const [reminderHours, nudgeHours] = await Promise.all([this.settings.number('pros.reminderHours'), this.settings.number('pros.nudgeHours')]);

    // 1. relance des artisans qui n'ont pas répondu
    const stale = await this.prisma.proRequestTarget.findMany({
      where: { status: { in: ['SENT', 'VIEWED'] }, reminderSentAt: null, createdAt: { lt: new Date(now.getTime() - reminderHours * 3_600_000) }, request: { status: ProRequestStatus.OPEN } },
      include: { request: { select: { title: true } } },
      take: 500,
    });
    for (const t of stale) {
      await this.prisma.proRequestTarget.update({ where: { id: t.id }, data: { reminderSentAt: now } });
      await this.notifications.notify({ userId: t.proUserId, type: NotificationType.PRO_REQUEST, key: 'pros.reminder', params: { title: t.request.title }, data: { targetId: t.id, requestId: t.requestId } });
    }

    // 2. aucune réponse positive après un moment : on propose d'ajouter d'autres artisans
    const silent = await this.prisma.proRequest.findMany({
      where: { status: ProRequestStatus.OPEN, nudgedAt: null, createdAt: { lt: new Date(now.getTime() - nudgeHours * 3_600_000) }, targets: { none: { status: { in: ['ACCEPTED', 'QUOTED'] } } } },
      select: { id: true, clientId: true, title: true },
      take: 500,
    });
    for (const r of silent) {
      await this.prisma.proRequest.update({ where: { id: r.id }, data: { nudgedAt: now } });
      await this.notifications.notify({ userId: r.clientId, type: NotificationType.PRO_REQUEST, key: 'pros.nudge', params: { title: r.title }, data: { requestId: r.id } });
    }

    // 3. expiration des demandes sans artisan retenu
    const expired = await this.prisma.proRequest.findMany({ where: { status: ProRequestStatus.OPEN, expiresAt: { lt: now } }, select: { id: true, clientId: true, title: true }, take: 500 });
    for (const r of expired) {
      await this.prisma.$transaction([
        this.prisma.proRequestTarget.updateMany({ where: { requestId: r.id, status: { in: ['SENT', 'VIEWED'] } }, data: { status: ProTargetStatus.EXPIRED } }),
        this.prisma.proRequest.update({ where: { id: r.id }, data: { status: ProRequestStatus.EXPIRED, closedAt: now } }),
      ]);
      await this.notifications.notify({ userId: r.clientId, type: NotificationType.PRO_REQUEST, key: 'pros.expired', params: { title: r.title }, data: { requestId: r.id } });
    }
    if (stale.length || silent.length || expired.length) {
      this.logger.log(`Demandes artisans : ${stale.length} relance(s), ${silent.length} suggestion(s), ${expired.length} expirée(s)`);
    }
  }

  // ================================================================ interne
  private async ownRequest(userId: string, id: string) {
    const r = await this.prisma.proRequest.findFirst({ where: { id, clientId: userId } });
    if (!r) throw E.notFound('errors.pros.requestNotFound');
    return r;
  }

  /** Fiches publiées, hors fiche du client lui-même et hors utilisateurs bloqués. */
  private async eligibleProfiles(clientId: string, ids: string[]) {
    const profiles = await this.prisma.proProfile.findMany({
      where: { id: { in: ids }, status: ProProfileStatus.PUBLISHED, user: { status: 'ACTIVE' } },
      select: { id: true, userId: true, currencyCode: true },
    });
    if (profiles.some((p) => p.userId === clientId)) throw E.badRequest('errors.user.cannotTargetSelf');
    const blocks = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: clientId, blockedId: { in: profiles.map((p) => p.userId) } }, { blockedId: clientId, blockerId: { in: profiles.map((p) => p.userId) } }] },
      select: { blockerId: true, blockedId: true },
    });
    const blocked = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    return profiles.filter((p) => !blocked.has(p.userId));
  }

  private async uniqueReference(): Promise<string> {
    for (let i = 0; i < 6; i++) {
      const ref = requestReference();
      if (!(await this.prisma.proRequest.findUnique({ where: { reference: ref }, select: { id: true } }))) return ref;
    }
    return `${requestReference()}${Date.now().toString(36).slice(-2).toUpperCase()}`;
  }

  private async notifyTargets(userIds: string[], requestId: string, n: { key: string; params: Record<string, string> }) {
    const targets = await this.prisma.proRequestTarget.findMany({ where: { requestId, proUserId: { in: userIds } }, select: { id: true, proUserId: true } });
    for (const t of targets) {
      await this.notifications.notify({ userId: t.proUserId, type: NotificationType.PRO_REQUEST, key: n.key, params: n.params, data: { requestId, targetId: t.id } });
    }
  }

  private statsUpdate(target: { profileId: string; profile: { respondedCount: number; avgResponseMinutes: number | null }; createdAt: Date }, first: boolean, now: Date) {
    if (!first) return [this.prisma.proProfile.update({ where: { id: target.profileId }, data: { lastActiveAt: now } })];
    const minutes = (now.getTime() - target.createdAt.getTime()) / 60_000;
    return [
      this.prisma.proProfile.update({
        where: { id: target.profileId },
        data: { respondedCount: { increment: 1 }, avgResponseMinutes: nextAvgResponse(target.profile.avgResponseMinutes, target.profile.respondedCount, minutes), lastActiveAt: now },
      }),
    ];
  }

  /** Tous les artisans ont refusé : on prévient le client et on lui propose d'en ajouter. */
  private async checkAllDeclined(requestId: string, clientId: string, title: string) {
    const live = await this.prisma.proRequestTarget.count({ where: { requestId, status: { in: ACTIVE_TARGET } } });
    if (live === 0) {
      await this.notifications.notify({ userId: clientId, type: NotificationType.PRO_REQUEST, key: 'pros.allDeclined', params: { title }, data: { requestId } });
    }
  }

  private countTargets(targets: { status: ProTargetStatus }[]) {
    const c = { total: targets.length, waiting: 0, accepted: 0, quoted: 0, declined: 0, hired: 0 };
    for (const t of targets) {
      if (t.status === 'SENT' || t.status === 'VIEWED') c.waiting++;
      else if (t.status === 'ACCEPTED') c.accepted++;
      else if (t.status === 'QUOTED') c.quoted++;
      else if (t.status === 'DECLINED') c.declined++;
      else if (t.status === 'HIRED') c.hired++;
    }
    return c;
  }

  private presentRequest(req: RequestRow, lang: Lang, reviewedKeys: Set<string>) {
    return {
      id: req.id,
      reference: req.reference,
      title: req.title,
      description: req.description,
      status: req.status,
      urgency: req.urgency,
      trade: { id: req.trade.id, key: req.trade.key, name: localize(req.trade.name, lang), icon: req.trade.icon },
      countryCode: req.countryCode,
      city: req.city,
      neighborhood: req.neighborhood,
      budgetMax: toNumber(req.budgetMax),
      currencyCode: req.currencyCode,
      photoUrls: req.photoUrls,
      createdAt: req.createdAt,
      expiresAt: req.expiresAt,
      hiredTargetId: req.hiredTargetId,
      counts: this.countTargets(req.targets),
      targets: req.targets.map((t) => {
        const revealed = CONTACT_REVEALED.includes(t.status);
        const p = t.profile;
        return {
          id: t.id,
          status: t.status,
          respondedAt: t.respondedAt,
          viewedAt: t.viewedAt,
          responseMessage: t.responseMessage,
          quote: t.quoteAmount === null ? null : { amount: toNumber(t.quoteAmount), currency: t.quoteCurrency },
          conversationId: t.conversationId,
          whatsapp: revealed ? p.whatsapp : null, // coordonnées communiquées seulement après une réponse positive
          canReview: t.status === ProTargetStatus.HIRED && !reviewedKeys.has(`pro:${t.id}`),
          reviewed: reviewedKeys.has(`pro:${t.id}`),
          pro: {
            ...this.pros.card(p, lang),
            availability: p.availability,
          },
        };
      }),
    };
  }

  private inboxRequestInclude() {
    return {
      trade: { select: { id: true, key: true, name: true, icon: true } },
      city: { select: { id: true, name: true } },
      client: { select: { id: true, displayName: true, avatarUrl: true, ratingAvg: true, ratingCount: true, identityStatus: true, phoneVerifiedAt: true, createdAt: true } },
    } satisfies Prisma.ProRequestInclude;
  }

  private presentInbox(
    t: Prisma.ProRequestTargetGetPayload<{ include: { request: { include: ReturnType<ProRequestsService['inboxRequestInclude']> } } }>,
    lang: Lang,
    full = false,
  ) {
    const r = t.request;
    return {
      id: t.id,
      status: t.status,
      createdAt: t.createdAt,
      respondedAt: t.respondedAt,
      responseMessage: t.responseMessage,
      quote: t.quoteAmount === null ? null : { amount: toNumber(t.quoteAmount), currency: t.quoteCurrency },
      conversationId: t.conversationId,
      request: {
        id: r.id,
        reference: r.reference,
        title: r.title,
        description: full ? r.description : r.description.slice(0, 160),
        status: r.status,
        urgency: r.urgency,
        trade: { id: r.trade.id, key: r.trade.key, name: localize(r.trade.name, lang), icon: r.trade.icon },
        city: r.city,
        neighborhood: r.neighborhood,
        budgetMax: toNumber(r.budgetMax),
        currencyCode: r.currencyCode,
        photoUrls: full ? r.photoUrls : r.photoUrls.slice(0, 1),
        expiresAt: r.expiresAt,
        client: {
          id: r.client.id,
          displayName: r.client.displayName,
          avatarUrl: r.client.avatarUrl,
          rating: { average: Math.round(r.client.ratingAvg * 10) / 10, count: r.client.ratingCount },
          identityVerified: r.client.identityStatus === 'VERIFIED',
          phoneVerified: Boolean(r.client.phoneVerifiedAt),
          memberSince: r.client.createdAt,
        },
      },
    };
  }
}
