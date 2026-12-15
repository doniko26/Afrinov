import { Injectable, OnModuleInit } from '@nestjs/common';
import { AdPlacement, AdStatus, NotificationType, PaymentPurpose, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentsService } from '../payments/payments.service';
import { GrowthService } from '../growth/growth.service';
import { isFree } from '../billing/free.util';
import { E } from '../common/errors';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser } from '../common/types';
import { AdminAdsDto, CreateMyAdDto, UpsertAdDto } from './ads.dto';

/** Bannières publicitaires vendues aux commerces et opérateurs : affichage, comptage, gestion par le staff. */
@Injectable()
export class AdsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly payments: PaymentsService,
    private readonly growth: GrowthService,
  ) {}

  onModuleInit(): void {
    // paiement en ligne confirmé → la campagne passe en contrôle du visuel par le staff
    this.payments.registerHandler(PaymentPurpose.AD, async (p) => {
      await this.prisma.adCampaign.updateMany({ where: { id: p.targetId, status: AdStatus.PENDING_PAYMENT }, data: { status: AdStatus.PENDING_REVIEW } });
      const ad = await this.prisma.adCampaign.findUnique({ where: { id: p.targetId } });
      if (ad?.ownerId) await this.notifications.notify({ userId: ad.ownerId, type: NotificationType.SYSTEM, key: 'ad.paid', params: { title: ad.title }, data: { screen: 'my-ads' } });
    });
  }

  // ---------------------------------------------------------------- public
  /** Bannières en cours pour un emplacement (3 au plus, tirées au hasard pour partager la visibilité). */
  async serve(placement: AdPlacement, country?: string) {
    if (!(await this.settings.bool('ads.enabled'))) return [];
    const now = new Date();
    const rows = await this.prisma.adCampaign.findMany({
      where: {
        placement,
        isActive: true,
        status: AdStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gte: now },
        OR: [{ countryCode: null }, ...(country ? [{ countryCode: country.toUpperCase() }] : [])],
      },
      take: 30,
    });
    const picked = rows.sort(() => Math.random() - 0.5).slice(0, 3);
    if (picked.length) void this.prisma.adCampaign.updateMany({ where: { id: { in: picked.map((a) => a.id) } }, data: { impressions: { increment: 1 } } }).catch(() => undefined);
    return picked.map((a) => ({ id: a.id, title: a.title, advertiser: a.advertiser, imageUrl: a.imageUrl, hasLink: Boolean(a.targetUrl) }));
  }

  async click(id: string) {
    const ad = await this.prisma.adCampaign.update({ where: { id }, data: { clicks: { increment: 1 } } }).catch(() => null);
    if (!ad) throw E.notFound();
    return { targetUrl: ad.targetUrl };
  }

  // ---------------------------------------------------------------- admin
  async adminList(q: AdminAdsDto) {
    const now = new Date();
    const where: Prisma.AdCampaignWhereInput =
      q.state === 'live' ? { isActive: true, status: AdStatus.ACTIVE, startsAt: { lte: now }, endsAt: { gte: now } }
      : q.state === 'pending' ? { status: { in: [AdStatus.PENDING_PAYMENT, AdStatus.PENDING_REVIEW] } }
      : q.state === 'scheduled' ? { isActive: true, status: AdStatus.ACTIVE, startsAt: { gt: now } }
      : q.state === 'ended' ? { endsAt: { lt: now } }
      : q.state === 'inactive' ? { isActive: false }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.adCampaign.findMany({ where, include: { owner: { select: { id: true, displayName: true, email: true } } }, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.adCampaign.count({ where }),
    ]);
    return paginate(rows.map((a) => ({ ...a, priceAmount: toNumber(a.priceAmount) })), total, q.page, q.limit);
  }

  async create(actor: AuthUser, dto: UpsertAdDto, image?: Express.Multer.File) {
    if (!image) throw E.badRequest('errors.upload.missing');
    this.assertDates(dto);
    const saved = await this.storage.saveImage(image.buffer, 'ads', 1400);
    const ad = await this.prisma.adCampaign.create({ data: { ...this.data(dto), imageUrl: saved.url, imageKey: saved.key } });
    await this.audit.log({ actorId: actor.id, action: 'ad.create', entityType: 'AdCampaign', entityId: ad.id });
    return ad;
  }

  async update(actor: AuthUser, id: string, dto: UpsertAdDto, image?: Express.Multer.File) {
    const current = await this.prisma.adCampaign.findUnique({ where: { id } });
    if (!current) throw E.notFound();
    this.assertDates(dto);
    const imageData = image ? await this.storage.saveImage(image.buffer, 'ads', 1400) : null;
    const ad = await this.prisma.adCampaign.update({ where: { id }, data: { ...this.data(dto), ...(imageData ? { imageUrl: imageData.url, imageKey: imageData.key } : {}) } });
    if (imageData) await this.storage.deleteImage(current.imageKey);
    await this.audit.log({ actorId: actor.id, action: 'ad.update', entityType: 'AdCampaign', entityId: id });
    return ad;
  }

  async remove(actor: AuthUser, id: string) {
    const ad = await this.prisma.adCampaign.findUnique({ where: { id } });
    if (!ad) throw E.notFound();
    await this.prisma.adCampaign.delete({ where: { id } });
    await this.storage.deleteImage(ad.imageKey);
    await this.audit.log({ actorId: actor.id, action: 'ad.delete', entityType: 'AdCampaign', entityId: id });
    return { success: true };
  }

  // ---------------------------------------------------------------- annonceur (libre-service)
  async mine(userId: string) {
    const rows = await this.prisma.adCampaign.findMany({ where: { ownerId: userId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((a) => ({
      id: a.id, title: a.title, placement: a.placement, status: a.status, rejectionReason: a.rejectionReason, imageUrl: a.imageUrl,
      startsAt: a.startsAt, endsAt: a.endsAt, impressions: a.impressions, clicks: a.clicks,
      price: a.priceAmount !== null ? { amount: toNumber(a.priceAmount), currency: a.currencyCode } : null,
    }));
  }

  /** Prix d'une campagne : tarif/jour de l'emplacement × nombre de jours (paramétré par l'admin). */
  private async price(placement: AdPlacement, days: number) {
    const table = (await this.settings.get<Record<string, number>>('ads.pricePerDay')) ?? {};
    const perDay = Number(table[placement]);
    if (!Number.isFinite(perDay) || perDay <= 0) throw E.badRequest('errors.ads.notForSale');
    return { amount: perDay * days, currency: ((await this.settings.get<string>('ads.currency')) ?? 'XOF').toUpperCase() };
  }

  async createMine(user: AuthUser, dto: CreateMyAdDto, image?: Express.Multer.File) {
    if (!(await this.settings.bool('ads.enabled')) || !(await this.settings.bool('ads.selfService.enabled'))) throw E.badRequest('errors.ads.selfServiceOff');
    if (!image) throw E.badRequest('errors.upload.missing');
    const maxDays = await this.settings.number('ads.maxDays');
    if (maxDays && dto.days > maxDays) throw E.badRequest('errors.ads.tooLong', { max: maxDays });
    const open = await this.prisma.adCampaign.count({ where: { ownerId: user.id, status: { in: [AdStatus.PENDING_PAYMENT, AdStatus.PENDING_REVIEW] } } });
    if (open >= 5) throw E.tooMany('errors.ads.tooManyPending');

    const free = await isFree(this.settings, 'ads');
    const quote = await this.price(dto.placement, dto.days);
    let amount = free ? 0 : quote.amount;
    let promoCode: string | undefined;
    if (!free && dto.promoCode?.trim()) {
      const applied = await this.growth.consume(user.id, dto.promoCode, amount, quote.currency, 'AD');
      amount = applied.finalAmount;
      promoCode = applied.code;
    }
    const start = dto.startsAt && new Date(dto.startsAt) > new Date() ? new Date(dto.startsAt) : new Date();
    const owner = await this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } });
    const saved = await this.storage.saveImage(image.buffer, 'ads', 1400);
    const unpaid = amount > 0;
    const ad = await this.prisma.adCampaign.create({
      data: {
        title: dto.title.trim(),
        advertiser: (dto.advertiser?.trim() || owner?.displayName || 'Annonceur').slice(0, 120),
        targetUrl: dto.targetUrl?.trim() || null,
        placement: dto.placement,
        countryCode: dto.countryCode ? dto.countryCode.toUpperCase() : null,
        startsAt: start,
        endsAt: new Date(start.getTime() + dto.days * 86_400_000),
        imageUrl: saved.url,
        imageKey: saved.key,
        ownerId: user.id,
        status: unpaid ? AdStatus.PENDING_PAYMENT : AdStatus.PENDING_REVIEW,
        priceAmount: new Prisma.Decimal(amount),
        currencyCode: quote.currency,
        notes: promoCode ? `Code promo ${promoCode}` : null,
      },
    });
    if (unpaid && dto.online) {
      const payment = await this.payments.initiate({ userId: user.id, purpose: PaymentPurpose.AD, targetId: ad.id, amount, currencyCode: quote.currency, description: `Occa’Z Market – publicité « ${ad.title} »` });
      return { id: ad.id, status: ad.status, amount, currency: quote.currency, payment };
    }
    return { id: ad.id, status: ad.status, amount, currency: quote.currency, payment: null };
  }

  /** Le staff valide le visuel (et le paiement manuel) : la campagne démarre pour la durée achetée. */
  async approve(actor: AuthUser, id: string) {
    const ad = await this.prisma.adCampaign.findUnique({ where: { id } });
    if (!ad) throw E.notFound();
    if (ad.status !== AdStatus.PENDING_REVIEW && ad.status !== AdStatus.PENDING_PAYMENT) throw E.badRequest('errors.listing.invalidStatus');
    const now = new Date();
    const days = Math.max(1, Math.round((ad.endsAt.getTime() - ad.startsAt.getTime()) / 86_400_000));
    const late = ad.startsAt < now; // la revue a pris du temps : l'annonceur garde tous ses jours
    const updated = await this.prisma.adCampaign.update({
      where: { id },
      data: { status: AdStatus.ACTIVE, isActive: true, rejectionReason: null, ...(late ? { startsAt: now, endsAt: new Date(now.getTime() + days * 86_400_000) } : {}) },
    });
    await this.audit.log({ actorId: actor.id, action: 'ad.approve', entityType: 'AdCampaign', entityId: id });
    if (ad.ownerId) await this.notifications.notify({ userId: ad.ownerId, type: NotificationType.SYSTEM, key: 'ad.approved', params: { title: ad.title, date: updated.endsAt.toISOString().slice(0, 10) }, data: { screen: 'my-ads' } });
    return updated;
  }

  async reject(actor: AuthUser, id: string, reason?: string) {
    const ad = await this.prisma.adCampaign.findUnique({ where: { id } });
    if (!ad) throw E.notFound();
    const updated = await this.prisma.adCampaign.update({ where: { id }, data: { status: AdStatus.REJECTED, isActive: false, rejectionReason: reason?.trim() || null } });
    await this.audit.log({ actorId: actor.id, action: 'ad.reject', entityType: 'AdCampaign', entityId: id, metadata: { reason } });
    if (ad.ownerId) await this.notifications.notify({ userId: ad.ownerId, type: NotificationType.SYSTEM, key: 'ad.rejected', params: { title: ad.title, reason: reason ?? '' }, data: { screen: 'my-ads' } });
    return updated;
  }

  private assertDates(dto: UpsertAdDto) {
    if (new Date(dto.endsAt) <= new Date(dto.startsAt)) throw E.badRequest('errors.ads.invalidDates');
  }

  private data(dto: UpsertAdDto): Omit<Prisma.AdCampaignUncheckedCreateInput, 'imageUrl'> {
    return {
      title: dto.title.trim(),
      advertiser: dto.advertiser.trim(),
      contact: dto.contact?.trim() || null,
      targetUrl: dto.targetUrl?.trim() || null,
      placement: dto.placement,
      countryCode: dto.countryCode ? dto.countryCode.toUpperCase() : null,
      startsAt: new Date(dto.startsAt),
      endsAt: new Date(dto.endsAt),
      isActive: dto.isActive ?? true,
      priceAmount: dto.priceAmount ?? null,
      currencyCode: dto.priceAmount !== undefined ? (dto.currencyCode ?? 'XOF').toUpperCase() : null,
      notes: dto.notes?.trim() || null,
    };
  }
}
