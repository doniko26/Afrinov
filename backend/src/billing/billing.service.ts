import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AccountType, EscrowStatus, ListingType, NotificationType, PaymentMethod, PaymentPurpose, PlanKind, Prisma, PromotionStatus, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { PromotionsService } from '../promotions/promotions.service';
import { PaymentsService } from '../payments/payments.service';
import { GrowthService } from '../growth/growth.service';
import { E } from '../common/errors';
import { localize } from '../common/utils/text.util';
import { toNumber } from '../common/utils/decimal.util';
import { paginate } from '../common/dto/pagination.dto';
import type { AuthUser, Lang } from '../common/types';
import { isFree } from './free.util';
import { AdminPaymentsDto, SubscribeDto, UpsertSubscriptionPlanDto } from './billing.dto';

/** Offres créées au premier démarrage (modifiables ensuite depuis l'administration). */
const DEFAULT_PLANS = [
  { key: 'pro_monthly', kind: PlanKind.PRO, durationDays: 30, price: 10000, maxActiveListings: 200, includedBoosts: 3, sortOrder: 1, name: { fr: 'Pro Mensuel', en: 'Pro Monthly', pt: 'Pro Mensal' }, description: { fr: 'Boutique, badge « Pro », jusqu’à 200 annonces actives.', en: 'Shop, “Pro” badge, up to 200 active listings.', pt: 'Loja, selo «Pro», até 200 anúncios ativos.' } },
  { key: 'pro_yearly', kind: PlanKind.PRO, durationDays: 365, price: 100000, maxActiveListings: 500, includedBoosts: 40, sortOrder: 2, name: { fr: 'Pro Annuel', en: 'Pro Yearly', pt: 'Pro Anual' }, description: { fr: '2 mois offerts, jusqu’à 500 annonces actives.', en: '2 months free, up to 500 active listings.', pt: '2 meses grátis, até 500 anúncios ativos.' } },
  { key: 'recruiter_monthly', kind: PlanKind.RECRUITER, durationDays: 30, price: 15000, sortOrder: 3, name: { fr: 'Recruteur Mensuel', en: 'Recruiter Monthly', pt: 'Recrutador Mensal' }, description: { fr: 'Offres d’emploi illimitées + accès aux CV et contacts des talents.', en: 'Unlimited job offers + access to talent CVs and contacts.', pt: 'Ofertas de emprego ilimitadas + acesso aos CV e contactos.' } },
  { key: 'boost_pack_5', kind: PlanKind.BOOST_PACK, durationDays: 1, price: 2500, includedBoosts: 5, sortOrder: 5, name: { fr: 'Pack 5 boosts', en: '5 boosts pack', pt: 'Pack 5 boosts' }, description: { fr: '5 mises en avant au choix, sans date limite.', en: '5 promotions of your choice, no expiry.', pt: '5 destaques à escolha, sem prazo.' } },
  { key: 'boost_pack_20', kind: PlanKind.BOOST_PACK, durationDays: 1, price: 8000, includedBoosts: 20, sortOrder: 6, name: { fr: 'Pack 20 boosts', en: '20 boosts pack', pt: 'Pack 20 boosts' }, description: { fr: '20 mises en avant, le meilleur prix.', en: '20 promotions, best price.', pt: '20 destaques, melhor preço.' } },
  { key: 'recruiter_yearly', kind: PlanKind.RECRUITER, durationDays: 365, price: 150000, sortOrder: 4, name: { fr: 'Recruteur Annuel', en: 'Recruiter Yearly', pt: 'Recrutador Anual' }, description: { fr: '2 mois offerts.', en: '2 months free.', pt: '2 meses grátis.' } },
];

export type PaymentKind = 'PROMOTION' | 'SUBSCRIPTION';

/**
 * Monétisation : abonnements Pro / Recruteur, commission de livraison, validation des paiements Mobile Money,
 * bilan des revenus. Tout est gratuit tant que le « mode gratuit » est actif (paramètres de l'admin).
 */
@Injectable()
export class BillingService implements OnModuleInit {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly currencies: CurrenciesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly promotions: PromotionsService,
    private readonly payments: PaymentsService,
    private readonly growth: GrowthService,
  ) {}

  async onModuleInit(): Promise<void> {
    // paiement en ligne confirmé → activation automatique de l'abonnement / du pack
    this.payments.registerHandler(PaymentPurpose.SUBSCRIPTION, async (p) => {
      await this.activatePending(null, p.targetId);
    });
    try {
      if (!(await this.prisma.currency.findUnique({ where: { code: 'XOF' } }))) return;
      const existing = await this.prisma.subscriptionPlan.count();
      // première installation : toutes les offres ; mise à jour : on ajoute seulement les packs de boosts manquants
      const wanted = existing === 0 ? DEFAULT_PLANS : DEFAULT_PLANS.filter((p) => p.kind === PlanKind.BOOST_PACK);
      for (const p of wanted) {
        if (await this.prisma.subscriptionPlan.findUnique({ where: { key: p.key } })) continue;
        await this.prisma.subscriptionPlan.create({ data: { ...p, currencyCode: 'XOF' } });
      }
      this.logger.log('Offres d’abonnement par défaut vérifiées');
    } catch (e) {
      this.logger.warn(`Offres d'abonnement par défaut non créées : ${(e as Error).message}`);
    }
  }

  // ================================================================ configuration publique
  /** Ce qui est gratuit / payant, et où envoyer l'argent (Mobile Money). Lu par l'application. */
  async config() {
    const [freeMode, promotions, proAccounts, recruiters, delivery, escrowFree, adsFree, pct, instructions, adsEnabled, online, escrowEnabled, escrowPct, trialDays, referralCredits, adsSelf, adsPrices, adsCurrency, adsMaxDays] = await Promise.all([
      this.settings.bool('monetization.freeMode'),
      isFree(this.settings, 'promotions'),
      isFree(this.settings, 'proAccounts'),
      isFree(this.settings, 'recruiters'),
      isFree(this.settings, 'delivery'),
      isFree(this.settings, 'escrow'),
      isFree(this.settings, 'ads'),
      this.settings.number('monetization.deliveryCommissionPct'),
      this.settings.get<Record<string, { number: string; holder: string }>>('monetization.paymentInstructions'),
      this.settings.bool('ads.enabled'),
      this.payments.available(),
      this.settings.bool('escrow.enabled'),
      this.settings.number('escrow.commissionPct'),
      this.settings.number('monetization.trialDays'),
      this.settings.number('referral.rewardCredits'),
      this.settings.bool('ads.selfService.enabled'),
      this.settings.get<Record<string, number>>('ads.pricePerDay'),
      this.settings.get<string>('ads.currency'),
      this.settings.number('ads.maxDays'),
    ]);
    return {
      freeMode,
      free: { promotions, proAccounts, recruiters, delivery, escrow: escrowFree, ads: adsFree },
      deliveryCommissionPct: delivery ? 0 : pct,
      paymentInstructions: instructions ?? {},
      adsEnabled,
      onlinePayment: online,
      onlinePaymentConfigured: this.payments.configured,
      escrow: { enabled: escrowEnabled, commissionPct: escrowFree ? 0 : escrowPct },
      trialDays,
      referralCredits,
      adsSelfService: { enabled: adsSelf && adsEnabled, pricePerDay: adsPrices ?? {}, currency: adsCurrency ?? 'XOF', maxDays: adsMaxDays, free: adsFree },
    };
  }

  // ================================================================ offres & abonnements
  async plans(lang: Lang, currency?: string) {
    await this.currencies.warm();
    const rows = await this.prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }] });
    return rows.map((p) => {
      const price = toNumber(p.price)!;
      const converted = currency && currency !== p.currencyCode ? this.currencies.convertSync(price, p.currencyCode, currency) : null;
      return {
        id: p.id,
        key: p.key,
        kind: p.kind,
        name: localize(p.name, lang),
        description: p.description ? localize(p.description, lang) : null,
        durationDays: p.durationDays,
        maxActiveListings: p.maxActiveListings,
        includedBoosts: p.includedBoosts,
        price: { amount: price, currency: p.currencyCode },
        displayPrice: converted !== null ? { amount: converted, currency, approximate: true } : null,
      };
    });
  }

  async subscribe(user: AuthUser, dto: SubscribeDto) {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: dto.planId } });
    if (!plan || !plan.isActive) throw E.notFound('errors.billing.planNotFound');
    const pack = plan.kind === PlanKind.BOOST_PACK;
    if (!pack && user.accountType !== AccountType.PROFESSIONAL) throw E.badRequest('errors.billing.professionalOnly');
    const feature = pack ? 'promotions' : plan.kind === PlanKind.PRO ? 'proAccounts' : 'recruiters';
    const free = await isFree(this.settings, feature);
    // pendant la gratuité, les packs ne sont pas vendus (sinon on pourrait en stocker à l'infini)
    if (pack && free) throw E.badRequest('errors.billing.freeModeNoPack');
    const method = dto.paymentMethod ?? PaymentMethod.MOBILE_MONEY;

    const pending = await this.prisma.subscription.findFirst({ where: { userId: user.id, planId: plan.id, status: SubscriptionStatus.PENDING_PAYMENT } });
    if (pending && !dto.online) throw E.conflict('errors.billing.alreadyPending');
    // un ancien essai de paiement en ligne abandonné ne doit pas bloquer
    if (pending && dto.online) await this.prisma.subscription.update({ where: { id: pending.id }, data: { status: SubscriptionStatus.CANCELLED } });

    if (free) {
      const sub = await this.createActive(user.id, plan.id, plan.durationDays, 0, plan.currencyCode, method, 'GRATUIT', null, false);
      return { ...sub, free: true };
    }

    let amount = toNumber(plan.price)!;
    if (dto.promoCode?.trim()) {
      if (!dto.online && method === PaymentMethod.MOBILE_MONEY && !dto.paymentReference?.trim() && (await this.growth.quote(user.id, dto.promoCode, amount, plan.currencyCode)).finalAmount > 0) {
        throw E.badRequest('errors.billing.referenceRequired');
      }
      const applied = await this.growth.consume(user.id, dto.promoCode, amount, plan.currencyCode, 'SUBSCRIPTION');
      amount = applied.finalAmount;
      if (amount <= 0) {
        const sub = await this.createActive(user.id, plan.id, plan.durationDays, 0, plan.currencyCode, method, `PROMO:${applied.code}`, null);
        return { ...sub, free: true };
      }
    }

    if (!dto.online && method === PaymentMethod.MOBILE_MONEY && !dto.paymentReference?.trim()) throw E.badRequest('errors.billing.referenceRequired');
    const sub = await this.prisma.subscription.create({
      data: {
        userId: user.id,
        planId: plan.id,
        amount,
        currencyCode: plan.currencyCode,
        paymentMethod: dto.online ? PaymentMethod.MOBILE_MONEY : method,
        paymentReference: dto.online ? 'EN LIGNE' : dto.paymentReference?.trim(),
      },
    });
    if (dto.online) {
      const payment = await this.payments.initiate({ userId: user.id, purpose: PaymentPurpose.SUBSCRIPTION, targetId: sub.id, amount, currencyCode: plan.currencyCode, description: `Occa’Z Market – ${localize(plan.name, 'fr')}` });
      return { ...sub, free: false, payment };
    }
    return { ...sub, free: false };
  }

  /** Essai Pro offert : une seule fois par compte professionnel, pour la durée fixée par l'admin. */
  async startTrial(user: AuthUser) {
    const days = await this.settings.number('monetization.trialDays');
    if (!days || days <= 0) throw E.badRequest('errors.billing.trialUnavailable');
    if (user.accountType !== AccountType.PROFESSIONAL) throw E.badRequest('errors.billing.professionalOnly');
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { kind: PlanKind.PRO, isActive: true }, orderBy: { sortOrder: 'asc' } });
    if (!plan) throw E.notFound('errors.billing.planNotFound');
    // « réservation » atomique : impossible de lancer deux essais en parallèle
    const claimed = await this.prisma.user.updateMany({ where: { id: user.id, trialUsedAt: null }, data: { trialUsedAt: new Date() } });
    if (claimed.count === 0) throw E.conflict('errors.billing.trialUsed');
    const sub = await this.createActive(user.id, plan.id, days, 0, plan.currencyCode, PaymentMethod.MOBILE_MONEY, 'ESSAI', null, false);
    return { ...sub, days };
  }

  /** Crée un abonnement actif ; s'il en existe déjà un du même type, la nouvelle période s'ajoute à la suite. */
  private async createActive(userId: string, planId: string, days: number, amount: number, currencyCode: string, method: PaymentMethod, reference: string | null, validatedById: string | null, grantBoosts = true) {
    const plan = await this.prisma.subscriptionPlan.findUniqueOrThrow({ where: { id: planId } });
    const current = await this.activeSubscription(userId, plan.kind);
    const pack = plan.kind === PlanKind.BOOST_PACK;
    const start = !pack && current?.endsAt && current.endsAt > new Date() ? current.endsAt : new Date();
    // un pack n'a pas de durée : il est « consommé » à l'achat (les crédits vont sur le compte)
    const endsAt = pack ? start : new Date(start.getTime() + days * 86_400_000);
    const sub = await this.prisma.subscription.create({
      data: { userId, planId, status: SubscriptionStatus.ACTIVE, amount, currencyCode, paymentMethod: method, paymentReference: reference, startsAt: start, endsAt, validatedById },
      include: { plan: true },
    });
    if (grantBoosts && plan.includedBoosts > 0) await this.growth.grantCredits(userId, plan.includedBoosts);
    return sub;
  }

  async mySubscriptions(userId: string, lang: Lang) {
    const rows = await this.prisma.subscription.findMany({ where: { userId }, include: { plan: true }, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((s) => ({
      id: s.id,
      status: s.status,
      kind: s.plan.kind,
      planName: localize(s.plan.name, lang),
      amount: { amount: toNumber(s.amount)!, currency: s.currencyCode },
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      createdAt: s.createdAt,
    }));
  }

  private activeSubscription(userId: string, kind: PlanKind) {
    return this.prisma.subscription.findFirst({
      where: { userId, status: SubscriptionStatus.ACTIVE, endsAt: { gt: new Date() }, plan: { kind } },
      include: { plan: true },
      orderBy: { endsAt: 'desc' },
    });
  }

  /** Ce à quoi l'utilisateur a droit (affiché dans l'application, appliqué par le serveur). */
  async entitlements(user: { id: string; accountType: AccountType }) {
    const [proFree, recFree] = await Promise.all([isFree(this.settings, 'proAccounts'), isFree(this.settings, 'recruiters')]);
    const [pro, recruiter, account, trialDays] = await Promise.all([
      this.activeSubscription(user.id, PlanKind.PRO),
      this.activeSubscription(user.id, PlanKind.RECRUITER),
      this.prisma.user.findUnique({ where: { id: user.id }, select: { boostCredits: true, trialUsedAt: true } }),
      this.settings.number('monetization.trialDays'),
    ]);
    return {
      pro: { free: proFree, active: proFree || Boolean(pro), endsAt: pro?.endsAt ?? null },
      recruiter: { free: recFree, active: recFree || Boolean(recruiter), endsAt: recruiter?.endsAt ?? null },
      maxActiveListings: await this.maxActive(user, pro?.plan.maxActiveListings ?? null, Boolean(pro), proFree),
      boostCredits: account?.boostCredits ?? 0,
      trial: { days: trialDays, available: trialDays > 0 && !proFree && !pro && !account?.trialUsedAt && user.accountType === AccountType.PROFESSIONAL },
    };
  }

  private async maxActive(user: { accountType: AccountType }, planMax: number | null, hasPro: boolean, proFree: boolean): Promise<number> {
    if (user.accountType !== AccountType.PROFESSIONAL) return this.settings.number('listing.maxActivePersonal');
    if (proFree) return this.settings.number('listing.maxActiveProfessional');
    if (hasPro) return planMax ?? Number.MAX_SAFE_INTEGER;
    return this.settings.number('monetization.freeProMaxActive');
  }

  /** Plafond d'annonces actives de l'utilisateur (remplace le plafond fixe quand les abonnements sont payants). */
  async activeQuota(user: AuthUser): Promise<number> {
    return (await this.entitlements(user)).maxActiveListings;
  }

  /** Une entreprise doit avoir l'offre Recruteur pour publier une offre d'emploi (quand c'est payant). */
  async assertCanPostJob(user: AuthUser, type: ListingType): Promise<void> {
    if (type !== ListingType.JOB_OFFER || user.accountType !== AccountType.PROFESSIONAL) return;
    if (await isFree(this.settings, 'recruiters')) return;
    if (!(await this.activeSubscription(user.id, PlanKind.RECRUITER))) throw E.forbidden('errors.billing.recruiterRequired');
  }

  /** CV et contacts des talents : libres pour les particuliers ; les entreprises doivent avoir l'offre Recruteur. */
  async canAccessTalents(viewer?: AuthUser | null): Promise<boolean> {
    if (await isFree(this.settings, 'recruiters')) return true;
    if (!viewer) return false;
    if (viewer.roles.length > 0 || viewer.accountType !== AccountType.PROFESSIONAL) return true;
    return Boolean(await this.activeSubscription(viewer.id, PlanKind.RECRUITER));
  }

  /** Commission Occa’Z Market sur une livraison (0 en période de gratuité). */
  async deliveryCommission(fee: number | null | undefined): Promise<number> {
    if (!fee || fee <= 0) return 0;
    if (await isFree(this.settings, 'delivery')) return 0;
    const pct = await this.settings.number('monetization.deliveryCommissionPct');
    if (!pct || pct <= 0) return 0;
    return Math.round(fee * pct) / 100;
  }

  /** Planificateur : passe les abonnements échus en « expiré ». */
  async expire(): Promise<number> {
    const res = await this.prisma.subscription.updateMany({ where: { status: SubscriptionStatus.ACTIVE, endsAt: { lt: new Date() } }, data: { status: SubscriptionStatus.EXPIRED } });
    return res.count;
  }

  // ================================================================ admin : offres
  adminPlans() {
    return this.prisma.subscriptionPlan.findMany({ orderBy: [{ sortOrder: 'asc' }] });
  }

  async upsertPlan(dto: UpsertSubscriptionPlanDto) {
    await this.currencies.assertSupported(dto.currencyCode.toUpperCase());
    const data = { ...dto, currencyCode: dto.currencyCode.toUpperCase(), price: new Prisma.Decimal(dto.price), maxActiveListings: dto.maxActiveListings ?? null, includedBoosts: dto.includedBoosts ?? 0 };
    return this.prisma.subscriptionPlan.upsert({ where: { key: dto.key }, update: data, create: data });
  }

  // ================================================================ admin : paiements à valider
  /** File unique : mises en avant + abonnements (tous modes de paiement), du plus récent au plus ancien. */
  async adminPayments(q: AdminPaymentsDto) {
    const status = q.status as PromotionStatus | SubscriptionStatus | undefined;
    const userSelect = { select: { id: true, displayName: true, email: true } };
    const [promos, subs] = await Promise.all([
      this.prisma.listingPromotion.findMany({
        where: status ? { status: status as PromotionStatus } : {},
        include: { plan: true, user: userSelect, listing: { select: { id: true, title: true, reference: true } } },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
      this.prisma.subscription.findMany({
        where: status ? { status: status as SubscriptionStatus } : {},
        include: { plan: true, user: userSelect },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
    ]);
    const rows = [
      ...promos.map((p) => ({ kind: 'PROMOTION' as PaymentKind, id: p.id, status: p.status, amount: toNumber(p.amount)!, currencyCode: p.currencyCode, paymentMethod: p.paymentMethod, paymentReference: p.paymentReference, createdAt: p.createdAt, endsAt: p.endsAt, planName: p.plan.name, planType: p.plan.type as string, user: p.user, listing: p.listing })),
      ...subs.map((s) => ({ kind: 'SUBSCRIPTION' as PaymentKind, id: s.id, status: s.status, amount: toNumber(s.amount)!, currencyCode: s.currencyCode, paymentMethod: s.paymentMethod, paymentReference: s.paymentReference, createdAt: s.createdAt, endsAt: s.endsAt, planName: s.plan.name, planType: s.plan.kind as string, user: s.user, listing: null })),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const start = (q.page - 1) * q.limit;
    return paginate(rows.slice(start, start + q.limit), rows.length, q.page, q.limit);
  }

  async validatePayment(actor: AuthUser | null, kind: PaymentKind, id: string) {
    if (kind === 'PROMOTION') return this.promotions.activate(actor, id);
    return this.activatePending(actor, id);
  }

  /** Active un abonnement / pack en attente de paiement (validation staff ou paiement en ligne confirmé). */
  private async activatePending(actor: AuthUser | null, id: string) {
    const sub = await this.prisma.subscription.findUnique({ where: { id }, include: { plan: true } });
    if (!sub) throw E.notFound('errors.billing.notFound');
    if (sub.status !== SubscriptionStatus.PENDING_PAYMENT) throw E.badRequest('errors.listing.invalidStatus');
    const pack = sub.plan.kind === PlanKind.BOOST_PACK;
    const current = await this.activeSubscription(sub.userId, sub.plan.kind);
    const start = !pack && current?.endsAt && current.endsAt > new Date() ? current.endsAt : new Date();
    const endsAt = pack ? start : new Date(start.getTime() + sub.plan.durationDays * 86_400_000);
    await this.prisma.subscription.update({ where: { id }, data: { status: SubscriptionStatus.ACTIVE, startsAt: start, endsAt, validatedById: actor?.id ?? null } });
    if (sub.plan.includedBoosts > 0) await this.growth.grantCredits(sub.userId, sub.plan.includedBoosts);
    await this.audit.log({ actorId: actor?.id ?? null, action: actor ? 'subscription.activate' : 'subscription.activate_online', entityType: 'Subscription', entityId: id });
    await this.notifications.notify({
      userId: sub.userId,
      type: NotificationType.ACCOUNT,
      key: pack ? 'billing.packActivated' : 'billing.subscriptionActivated',
      params: { plan: localize(sub.plan.name, 'fr'), date: endsAt.toISOString().slice(0, 10), credits: sub.plan.includedBoosts },
    });
    return { status: SubscriptionStatus.ACTIVE, endsAt };
  }

  async rejectPayment(actor: AuthUser, kind: PaymentKind, id: string) {
    if (kind === 'PROMOTION') return this.promotions.cancel(actor, id);
    const sub = await this.prisma.subscription.update({ where: { id }, data: { status: SubscriptionStatus.CANCELLED } });
    await this.audit.log({ actorId: actor.id, action: 'subscription.cancel', entityType: 'Subscription', entityId: id });
    return sub;
  }

  // ================================================================ admin : bilan des revenus
  async revenue() {
    const [promos, subs, ads, deliveries, escrowFees, pendingPromos, pendingSubs, activeSubs] = await Promise.all([
      this.prisma.listingPromotion.groupBy({ by: ['currencyCode'], where: { status: { in: [PromotionStatus.ACTIVE, PromotionStatus.EXPIRED] } }, _sum: { amount: true } }),
      this.prisma.subscription.groupBy({ by: ['currencyCode'], where: { status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.EXPIRED] } }, _sum: { amount: true } }),
      this.prisma.adCampaign.groupBy({ by: ['currencyCode'], where: { priceAmount: { not: null }, status: 'ACTIVE' }, _sum: { priceAmount: true } }),
      this.prisma.deliveryRequest.groupBy({ by: ['currencyCode'], where: { platformFee: { not: null } }, _sum: { platformFee: true } }),
      this.prisma.order.groupBy({ by: ['currencyCode'], where: { isProtected: true, escrowStatus: { in: [EscrowStatus.RELEASED, EscrowStatus.PAID_OUT] } }, _sum: { platformFee: true } }),
      this.prisma.listingPromotion.count({ where: { status: PromotionStatus.PENDING_PAYMENT } }),
      this.prisma.subscription.count({ where: { status: SubscriptionStatus.PENDING_PAYMENT } }),
      this.prisma.subscription.count({ where: { status: SubscriptionStatus.ACTIVE, endsAt: { gt: new Date() } } }),
    ]);
    const map = new Map<string, { currency: string; promotions: number; subscriptions: number; ads: number; deliveryCommission: number; escrow: number; total: number }>();
    const row = (c: string | null) => {
      const key = c ?? '—';
      if (!map.has(key)) map.set(key, { currency: key, promotions: 0, subscriptions: 0, ads: 0, deliveryCommission: 0, escrow: 0, total: 0 });
      return map.get(key)!;
    };
    for (const r of promos) row(r.currencyCode).promotions += toNumber(r._sum.amount) ?? 0;
    for (const r of subs) row(r.currencyCode).subscriptions += toNumber(r._sum.amount) ?? 0;
    for (const r of ads) row(r.currencyCode).ads += toNumber(r._sum.priceAmount) ?? 0;
    for (const r of deliveries) row(r.currencyCode).deliveryCommission += toNumber(r._sum.platformFee) ?? 0;
    for (const r of escrowFees) row(r.currencyCode).escrow += toNumber(r._sum.platformFee) ?? 0;
    const byCurrency = [...map.values()].map((r) => ({ ...r, total: r.promotions + r.subscriptions + r.ads + r.deliveryCommission + r.escrow }));
    return { byCurrency, pendingPayments: pendingPromos + pendingSubs, activeSubscriptions: activeSubs, config: await this.config() };
  }
}
