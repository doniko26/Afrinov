import { Injectable } from '@nestjs/common';
import { ListingStatus, NotificationType, Prisma, PromotionStatus, PromotionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { localize } from '../common/utils/text.util';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser, Lang } from '../common/types';
import { AdminPromotionsDto, RequestPromotionDto, UpsertPlanDto } from './dto/promotions.dto';

/** Monétisation : "À la une", "Remontée", "Urgent" — plans et prix gérés par l'admin. */
@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly currencies: CurrenciesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** Plans actifs, prix convertis dans la devise de l'utilisateur. */
  async plans(lang: Lang, currency?: string) {
    await this.currencies.warm();
    const rows = await this.prisma.promotionPlan.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }] });
    return rows.map((p) => {
      const price = toNumber(p.price)!;
      const converted = currency && currency !== p.currencyCode ? this.currencies.convertSync(price, p.currencyCode, currency) : null;
      return {
        id: p.id,
        key: p.key,
        type: p.type,
        name: localize(p.name, lang),
        description: p.description ? localize(p.description, lang) : null,
        durationDays: p.durationDays,
        price: { amount: price, currency: p.currencyCode },
        displayPrice: converted !== null ? { amount: converted, currency, approximate: true } : null,
      };
    });
  }

  async request(user: AuthUser, listingId: string, dto: RequestPromotionDto) {
    const listing = await this.prisma.listing.findFirst({ where: { id: listingId, deletedAt: null } });
    if (!listing) throw E.notFound('errors.listing.notFound');
    if (listing.sellerId !== user.id) throw E.forbidden();
    if (listing.status !== ListingStatus.ACTIVE) throw E.badRequest('errors.listing.notActive');
    const plan = await this.prisma.promotionPlan.findUnique({ where: { id: dto.planId } });
    if (!plan || !plan.isActive) throw E.notFound('errors.promotion.planNotFound');
    return this.prisma.listingPromotion.create({
      data: {
        listingId,
        planId: plan.id,
        userId: user.id,
        amount: plan.price,
        currencyCode: plan.currencyCode,
        paymentMethod: dto.paymentMethod,
        paymentReference: dto.paymentReference,
      },
      include: { plan: true },
    });
  }

  mine(userId: string) {
    return this.prisma.listingPromotion.findMany({
      where: { userId },
      include: { plan: true, listing: { select: { id: true, title: true, reference: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  // ---------------------------------------------------------------- admin
  async adminPlans() {
    return this.prisma.promotionPlan.findMany({ orderBy: [{ sortOrder: 'asc' }] });
  }

  async upsertPlan(dto: UpsertPlanDto) {
    await this.currencies.assertSupported(dto.currencyCode.toUpperCase());
    const data = { ...dto, currencyCode: dto.currencyCode.toUpperCase(), price: new Prisma.Decimal(dto.price) };
    return this.prisma.promotionPlan.upsert({ where: { key: dto.key }, update: data, create: data });
  }

  async adminList(q: AdminPromotionsDto) {
    const where: Prisma.ListingPromotionWhereInput = q.status ? { status: q.status } : {};
    const [rows, total] = await Promise.all([
      this.prisma.listingPromotion.findMany({
        where,
        include: { plan: true, listing: { select: { id: true, title: true, reference: true } }, user: { select: { id: true, displayName: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.listingPromotion.count({ where }),
    ]);
    return paginate(rows, total, q.page, q.limit);
  }

  /** Paiement vérifié par l'admin → activation immédiate de l'option. */
  async activate(actor: AuthUser, id: string) {
    const promo = await this.prisma.listingPromotion.findUnique({ where: { id }, include: { plan: true, listing: true } });
    if (!promo) throw E.notFound('errors.promotion.notFound');
    if (promo.status !== PromotionStatus.PENDING_PAYMENT) throw E.badRequest('errors.listing.invalidStatus');
    const now = new Date();
    const endsAt = new Date(now.getTime() + promo.plan.durationDays * 86_400_000);
    const listingData: Prisma.ListingUpdateInput = { bumpedAt: now };
    if (promo.plan.type === PromotionType.FEATURED) listingData.featuredUntil = endsAt;
    if (promo.plan.type === PromotionType.URGENT) listingData.urgentUntil = endsAt;
    await this.prisma.$transaction([
      this.prisma.listingPromotion.update({ where: { id }, data: { status: PromotionStatus.ACTIVE, startsAt: now, endsAt, validatedById: actor.id } }),
      this.prisma.listing.update({ where: { id: promo.listingId }, data: listingData }),
    ]);
    await this.audit.log({ actorId: actor.id, action: 'promotion.activate', entityType: 'ListingPromotion', entityId: id });
    await this.notifications.notify({
      userId: promo.userId,
      type: NotificationType.PROMOTION,
      key: 'promotion.activated',
      params: { listing: promo.listing.title, date: endsAt.toISOString().slice(0, 10) },
      data: { listingId: promo.listingId },
    });
    return { status: PromotionStatus.ACTIVE, endsAt };
  }

  async cancel(actor: AuthUser, id: string) {
    const promo = await this.prisma.listingPromotion.update({ where: { id }, data: { status: PromotionStatus.CANCELLED } });
    await this.audit.log({ actorId: actor.id, action: 'promotion.cancel', entityType: 'ListingPromotion', entityId: id });
    return promo;
  }

  /** Planificateur : expiration des options. */
  async expire(): Promise<number> {
    const res = await this.prisma.listingPromotion.updateMany({
      where: { status: PromotionStatus.ACTIVE, endsAt: { lt: new Date() } },
      data: { status: PromotionStatus.EXPIRED },
    });
    return res.count;
  }
}
