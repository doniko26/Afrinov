import { Injectable, OnModuleInit } from '@nestjs/common';
import { ListingStatus, NotificationType, PaymentMethod, PaymentPurpose, Prisma, PromotionStatus, PromotionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { PaymentsService } from '../payments/payments.service';
import { GrowthService } from '../growth/growth.service';
import { isFree } from '../billing/free.util';
import { E } from '../common/errors';
import { localize } from '../common/utils/text.util';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser, Lang } from '../common/types';
import { AdminPromotionsDto, RequestPromotionDto, UpsertPlanDto } from './dto/promotions.dto';

/** Monétisation : "À la une", "Remontée", "Urgent" — plans et prix gérés par l'admin. */
@Injectable()
export class PromotionsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly currencies: CurrenciesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly payments: PaymentsService,
    private readonly growth: GrowthService,
  ) {}

  onModuleInit(): void {
    // paiement en ligne confirmé → activation automatique
    this.payments.registerHandler(PaymentPurpose.PROMOTION, async (p) => {
      await this.activate(null, p.targetId);
    });
  }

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

    const method = dto.paymentMethod ?? PaymentMethod.MOBILE_MONEY;
    const price = toNumber(plan.price)!;

    // gratuité : l'option est activée tout de suite, sans paiement
    if (await isFree(this.settings, 'promotions')) return this.activateNow(user.id, listingId, plan, method, 'GRATUIT', 0, false);

    // crédit de mise en avant (gagné par parrainage, code promo ou pack)
    if (dto.useCredit) {
      if (!(await this.growth.spendCredit(user.id))) throw E.badRequest('errors.boost.noCredits');
      return this.activateNow(user.id, listingId, plan, method, 'CREDIT', 0, true);
    }

    // code promo
    let amount = price;
    const ref = dto.paymentReference?.trim();
    if (dto.promoCode?.trim()) {
      if (!dto.online && method === PaymentMethod.MOBILE_MONEY && !ref && (await this.growth.quote(user.id, dto.promoCode, price, plan.currencyCode)).finalAmount > 0) {
        throw E.badRequest('errors.billing.referenceRequired');
      }
      const applied = await this.growth.consume(user.id, dto.promoCode, price, plan.currencyCode, 'PROMOTION');
      amount = applied.finalAmount;
      if (amount <= 0) return this.activateNow(user.id, listingId, plan, method, `PROMO:${applied.code}`, 0, false);
    }

    if (dto.online) {
      const promo = await this.prisma.listingPromotion.create({
        data: { listingId, planId: plan.id, userId: user.id, amount, currencyCode: plan.currencyCode, paymentMethod: PaymentMethod.MOBILE_MONEY, paymentReference: 'EN LIGNE' },
        include: { plan: true },
      });
      const payment = await this.payments.initiate({ userId: user.id, purpose: PaymentPurpose.PROMOTION, targetId: promo.id, amount, currencyCode: plan.currencyCode, description: `Occa’Z Market – ${listing.title}` });
      return { ...promo, payment };
    }

    if (method === PaymentMethod.MOBILE_MONEY && !ref) throw E.badRequest('errors.billing.referenceRequired');
    return this.prisma.listingPromotion.create({
      data: { listingId, planId: plan.id, userId: user.id, amount, currencyCode: plan.currencyCode, paymentMethod: method, paymentReference: ref },
      include: { plan: true },
    });
  }

  private async activateNow(userId: string, listingId: string, plan: { id: string; type: PromotionType; durationDays: number; currencyCode: string }, method: PaymentMethod, reference: string, amount: number, withCredit: boolean) {
    const now = new Date();
    const endsAt = new Date(now.getTime() + plan.durationDays * 86_400_000);
    const [promo] = await this.prisma.$transaction([
      this.prisma.listingPromotion.create({
        data: { listingId, planId: plan.id, userId, status: PromotionStatus.ACTIVE, amount, currencyCode: plan.currencyCode, paymentMethod: method, paymentReference: reference, paidWithCredit: withCredit, startsAt: now, endsAt },
        include: { plan: true },
      }),
      this.prisma.listing.update({ where: { id: listingId }, data: this.listingFlags(plan.type, now, endsAt) }),
    ]);
    return promo;
  }

  /** Effets d'une option sur l'annonce : remontée immédiate, « À la une » ou « Urgent » jusqu'à la date de fin. */
  private listingFlags(type: PromotionType, now: Date, endsAt: Date): Prisma.ListingUpdateInput {
    const data: Prisma.ListingUpdateInput = { bumpedAt: now };
    if (type === PromotionType.FEATURED) data.featuredUntil = endsAt;
    if (type === PromotionType.URGENT) data.urgentUntil = endsAt;
    return data;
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
  async activate(actor: AuthUser | null, id: string) {
    const promo = await this.prisma.listingPromotion.findUnique({ where: { id }, include: { plan: true, listing: true } });
    if (!promo) throw E.notFound('errors.promotion.notFound');
    if (promo.status !== PromotionStatus.PENDING_PAYMENT) throw E.badRequest('errors.listing.invalidStatus');
    const now = new Date();
    const endsAt = new Date(now.getTime() + promo.plan.durationDays * 86_400_000);
    const listingData = this.listingFlags(promo.plan.type, now, endsAt);
    await this.prisma.$transaction([
      this.prisma.listingPromotion.update({ where: { id }, data: { status: PromotionStatus.ACTIVE, startsAt: now, endsAt, validatedById: actor?.id ?? null } }),
      this.prisma.listing.update({ where: { id: promo.listingId }, data: listingData }),
    ]);
    await this.audit.log({ actorId: actor?.id ?? null, action: actor ? 'promotion.activate' : 'promotion.activate_online', entityType: 'ListingPromotion', entityId: id });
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
