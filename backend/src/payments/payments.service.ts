import { realEmail } from '../common/utils/pin.util';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentPurpose, PayinStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { Lang } from '../common/types';
import { CINETPAY_CURRENCIES, CinetPayProvider } from './cinetpay.provider';
import { StripeProvider } from './stripe.provider';
import { AdminPayinsDto } from './payments.dto';
import type { PayChannel } from '../packs/pack.logic';

export type PayinHandler = (payin: { id: string; userId: string; targetId: string; amount: number; currencyCode: string; orderId: string | null }) => Promise<void>;

export type PayProviderName = 'cinetpay' | 'stripe' | 'manual';

/** Paiement depuis l'étranger : le montant, la monnaie et le taux sont déjà figés par le devis. */
export interface RemoteCharge {
  provider: PayProviderName;
  channel: PayChannel;
  amount: number;
  currency: string;
  baseAmount: number;
  baseCurrency: string;
  fxRate: number;
  fee: number;
  payerCountryCode: string;
  expiresAt: Date;
}

interface Checked {
  paid: boolean | null;
  amount: number | null;
  currency: string | null;
  method: string | null;
  message: string | null;
}

export interface InitiateInput {
  userId: string;
  purpose: PaymentPurpose;
  targetId: string;
  amount: number;
  currencyCode: string;
  description: string;
  orderId?: string;
  lang?: Lang;
  /** Présent = paiement diaspora (devis figé, canal choisi). Absent = comportement historique (CinetPay). */
  charge?: RemoteCharge;
}

/**
 * Paiement en ligne automatique. Les modules métier (promotions, abonnements, commandes, publicités)
 * déclarent un « handler » par type de paiement ; il est appelé une seule fois, quand l'argent est confirmé.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly handlers = new Map<PaymentPurpose, PayinHandler>();
  private readonly apiBase: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly currencies: CurrenciesService,
    private readonly audit: AuditService,
    private readonly provider: CinetPayProvider,
    private readonly stripe: StripeProvider,
    config: ConfigService,
  ) {
    this.apiBase = `${config.get<string>('publicApiUrl') ?? ''}/${config.get<string>('apiPrefix') ?? 'api/v1'}`;
  }

  /** CinetPay exige une adresse : un compte créé avec le seul numéro n'en a pas, on met celle du support (le reçu part ailleurs). */
  private async payerEmail(email: string): Promise<string> {
    return realEmail(email) ?? String(await this.settings.get('platform.supportEmail'));
  }

  registerHandler(purpose: PaymentPurpose, handler: PayinHandler): void {
    this.handlers.set(purpose, handler);
  }

  /** Les clés CinetPay sont-elles présentes côté serveur ? */
  get configured(): boolean {
    return this.provider.configured;
  }

  /** Le paiement en ligne est proposé si les clés CinetPay sont présentes ET si l'admin ne l'a pas coupé. */
  async available(): Promise<boolean> {
    return this.provider.configured && (await this.settings.bool('payments.auto.enabled'));
  }

  /** Quels prestataires peuvent encaisser maintenant ? (le virement manuel est toujours possible.) */
  async providers(): Promise<Record<PayProviderName, boolean>> {
    const auto = await this.settings.bool('payments.auto.enabled');
    return { cinetpay: this.provider.configured && auto, stripe: this.stripe.configured && auto, manual: true };
  }

  /** Montant réellement facturé : devise acceptée par CinetPay, multiple de 5 (sauf USD), arrondi au-dessus. */
  async chargeable(amount: number, currencyCode: string): Promise<{ amount: number; currency: string }> {
    let cur = currencyCode;
    let value = amount;
    if (!(CINETPAY_CURRENCIES as readonly string[]).includes(cur)) {
      await this.currencies.warm();
      const converted = this.currencies.convertSync(amount, cur, 'XOF');
      if (converted === null) throw E.badRequest('errors.payment.currencyUnsupported');
      cur = 'XOF';
      value = converted;
    }
    const rounded = cur === 'USD' ? Math.ceil(value) : Math.ceil(value / 5) * 5;
    return { amount: Math.max(rounded, cur === 'USD' ? 1 : 100), currency: cur };
  }

  async initiate(input: InitiateInput): Promise<{ id: string; paymentUrl: string | null; amount: number; currency: string; provider?: PayProviderName; channel?: PayChannel; transfer?: ReturnType<PaymentsService['transferInfo']> | null }> {
    if (input.charge) return this.initiateRemote(input, input.charge);
    if (!(await this.available())) throw E.badRequest('errors.payment.unavailable');
    const user = await this.prisma.user.findUnique({ where: { id: input.userId }, include: { city: true } });
    if (!user) throw E.notFound('errors.user.notFound');
    const charge = await this.chargeable(input.amount, input.currencyCode);
    if (input.orderId) {
      // une page de paiement récente du même montant existe déjà : on la rouvre (évite de payer deux fois)
      const open = await this.prisma.payin.findFirst({
        where: { orderId: input.orderId, purpose: input.purpose, status: PayinStatus.PENDING, provider: 'cinetpay', amount: new Prisma.Decimal(charge.amount), currencyCode: charge.currency, paymentUrl: { not: null }, createdAt: { gt: new Date(Date.now() - 30 * 60_000) } },
        orderBy: { createdAt: 'desc' },
      });
      if (open) return { id: open.id, paymentUrl: open.paymentUrl, amount: charge.amount, currency: charge.currency };
    }
    const transactionId = `AFR${Date.now().toString(36).toUpperCase()}${randomBytes(4).toString('hex').toUpperCase()}`;
    const payin = await this.prisma.payin.create({
      data: {
        userId: user.id,
        purpose: input.purpose,
        targetId: input.targetId,
        orderId: input.orderId,
        transactionId,
        amount: new Prisma.Decimal(charge.amount),
        currencyCode: charge.currency,
      },
    });
    try {
      const name = (user.firstName || user.displayName || 'Client').slice(0, 40);
      const { paymentUrl } = await this.provider.init({
        transactionId,
        amount: charge.amount,
        currency: charge.currency,
        description: input.description,
        notifyUrl: `${this.apiBase}/payments/webhook/cinetpay`,
        returnUrl: `${this.apiBase}/payments/return?tx=${transactionId}`,
        lang: input.lang === 'en' ? 'en' : 'fr',
        customer: {
          name,
          surname: (user.lastName || name).slice(0, 40),
          email: await this.payerEmail(user.email),
          phone: user.phone ?? undefined,
          country: user.countryCode ?? user.city?.countryCode ?? 'CI',
          city: user.city?.name ?? 'Abidjan',
        },
      });
      await this.prisma.payin.update({ where: { id: payin.id }, data: { paymentUrl } });
      return { id: payin.id, paymentUrl, amount: charge.amount, currency: charge.currency };
    } catch (e) {
      await this.prisma.payin.update({ where: { id: payin.id }, data: { status: PayinStatus.FAILED, failureReason: (e as Error).message.slice(0, 200) } });
      this.logger.error(`Paiement ${transactionId} non créé : ${(e as Error).message}`);
      throw E.badRequest('errors.payment.initFailed');
    }
  }

  /** Paiement diaspora : carte (Stripe ou CinetPay), mobile money (CinetPay) ou virement (manuel). */
  private async initiateRemote(input: InitiateInput, charge: RemoteCharge) {
    const providers = await this.providers();
    if (!providers[charge.provider]) throw E.badRequest('errors.payment.unavailable');
    const user = await this.prisma.user.findUnique({ where: { id: input.userId }, include: { city: true } });
    if (!user) throw E.notFound('errors.user.notFound');
    if (input.orderId) {
      // un seul paiement en attente par commande : on reprend celui du même canal, on ferme les autres
      const open = await this.prisma.payin.findMany({ where: { orderId: input.orderId, purpose: input.purpose, status: PayinStatus.PENDING } });
      const same = open.find((p) => p.provider === charge.provider && p.channel === charge.channel && (!p.expiresAt || p.expiresAt > new Date()) && (p.provider === 'manual' || p.paymentUrl));
      if (same) {
        return {
          id: same.id,
          paymentUrl: same.paymentUrl,
          amount: toNumber(same.amount)!,
          currency: same.currencyCode,
          provider: charge.provider,
          channel: charge.channel,
          transfer: same.provider === 'manual' ? await this.transferInfoFor(same) : null,
        };
      }
      for (const p of open.filter((x) => x !== same && !x.declaredAt)) {
        await this.prisma.payin.updateMany({ where: { id: p.id, status: PayinStatus.PENDING }, data: { status: PayinStatus.CANCELLED, failureReason: 'replaced' } });
        if (p.provider === 'stripe' && p.externalId) await this.stripe.expire(p.externalId);
      }
    }
    const transactionId = `AFR${Date.now().toString(36).toUpperCase()}${randomBytes(4).toString('hex').toUpperCase()}`;
    const payin = await this.prisma.payin.create({
      data: {
        userId: user.id,
        purpose: input.purpose,
        targetId: input.targetId,
        orderId: input.orderId,
        transactionId,
        provider: charge.provider,
        channel: charge.channel,
        amount: new Prisma.Decimal(charge.amount),
        currencyCode: charge.currency,
        baseAmount: new Prisma.Decimal(charge.baseAmount),
        baseCurrency: charge.baseCurrency,
        fxRate: new Prisma.Decimal(charge.fxRate),
        feeAmount: new Prisma.Decimal(charge.fee),
        payerCountryCode: charge.payerCountryCode,
        expiresAt: charge.expiresAt,
      },
    });
    try {
      let paymentUrl: string | null = null;
      let externalId: string | undefined;
      const lang = input.lang === 'en' || input.lang === 'pt' ? input.lang : 'fr';
      if (charge.provider === 'stripe') {
        const r = await this.stripe.init({
          transactionId,
          amount: charge.amount,
          currency: charge.currency,
          description: input.description,
          successUrl: `${this.apiBase}/payments/return?tx=${transactionId}`,
          cancelUrl: `${this.apiBase}/payments/return?tx=${transactionId}`,
          customerEmail: realEmail(user.email) ?? undefined,
          lang,
          expiresInMinutes: 120,
        });
        paymentUrl = r.paymentUrl;
        externalId = r.sessionId;
      } else if (charge.provider === 'cinetpay') {
        const name = (user.firstName || user.displayName || 'Client').slice(0, 40);
        const r = await this.provider.init({
          transactionId,
          amount: charge.amount,
          currency: charge.currency,
          description: input.description,
          notifyUrl: `${this.apiBase}/payments/webhook/cinetpay`,
          returnUrl: `${this.apiBase}/payments/return?tx=${transactionId}`,
          lang: lang === 'en' ? 'en' : 'fr',
          channels: charge.channel === 'MOBILE_MONEY' ? 'MOBILE_MONEY' : charge.channel === 'CARD' ? 'CREDIT_CARD' : 'ALL',
          customer: { name, surname: (user.lastName || name).slice(0, 40), email: await this.payerEmail(user.email), phone: user.phone ?? undefined, country: charge.payerCountryCode, city: user.city?.name ?? 'Paris' },
        });
        paymentUrl = r.paymentUrl;
      }
      await this.prisma.payin.update({ where: { id: payin.id }, data: { paymentUrl, externalId } });
      return {
        id: payin.id,
        paymentUrl,
        amount: charge.amount,
        currency: charge.currency,
        provider: charge.provider,
        channel: charge.channel,
        transfer: charge.provider === 'manual' ? await this.transferInfoFor(payin) : null,
      };
    } catch (e) {
      await this.prisma.payin.update({ where: { id: payin.id }, data: { status: PayinStatus.FAILED, failureReason: (e as Error).message.slice(0, 200) } });
      this.logger.error(`Paiement ${transactionId} (${charge.provider}) non créé : ${(e as Error).message}`);
      throw E.badRequest('errors.payment.initFailed');
    }
  }

  /** Coordonnées bancaires à afficher au payeur pour un virement (référence = identifiant du paiement). */
  transferInfo(p: { transactionId: string; currencyCode: string; amount: Prisma.Decimal; expiresAt: Date | null; declaredAt: Date | null }, bank: Record<string, string> | null) {
    return {
      reference: p.transactionId,
      amount: toNumber(p.amount)!,
      currency: p.currencyCode,
      expiresAt: p.expiresAt,
      declared: Boolean(p.declaredAt),
      bank: bank ?? {},
    };
  }

  private async transferInfoFor(p: { transactionId: string; currencyCode: string; amount: Prisma.Decimal; expiresAt: Date | null; declaredAt: Date | null }) {
    const all = (await this.settings.get<Record<string, Record<string, string>>>('diaspora.bankTransfer')) ?? {};
    return this.transferInfo(p, all[p.currencyCode] ?? null);
  }

  /** Relit l'état chez le prestataire et applique le résultat (idempotent : un paiement n'active qu'une fois). */
  async verify(payinId: string): Promise<PayinStatus> {
    const payin = await this.prisma.payin.findUnique({ where: { id: payinId } });
    if (!payin) throw E.notFound('errors.payment.notFound');
    if (payin.status !== PayinStatus.PENDING) return payin.status;
    return this.settle(payin.id, payin.transactionId);
  }

  async verifyByTransaction(transactionId: string): Promise<{ id: string; status: PayinStatus } | null> {
    const payin = await this.prisma.payin.findUnique({ where: { transactionId } });
    if (!payin) return null;
    if (payin.status !== PayinStatus.PENDING) return { id: payin.id, status: payin.status };
    return { id: payin.id, status: await this.settle(payin.id, transactionId) };
  }

  /** Relit l'état chez le bon prestataire. Un virement manuel n'est jamais confirmé automatiquement. */
  private async checkProvider(p: { provider: string; transactionId: string; externalId: string | null }): Promise<Checked> {
    if (p.provider === 'manual') return { paid: null, amount: null, currency: null, method: null, message: null };
    if (p.provider === 'stripe') {
      if (!p.externalId) return { paid: null, amount: null, currency: null, method: null, message: null };
      return this.stripe.check(p.externalId);
    }
    return this.provider.check(p.transactionId);
  }

  private async settle(id: string, transactionId: string): Promise<PayinStatus> {
    const current = await this.prisma.payin.findUnique({ where: { id } });
    if (!current) return PayinStatus.FAILED;
    let result: Checked;
    try {
      result = await this.checkProvider(current);
    } catch (e) {
      this.logger.warn(`Vérification ${transactionId} impossible : ${(e as Error).message}`);
      return PayinStatus.PENDING;
    }
    if (result.paid === null) return PayinStatus.PENDING;
    if (result.paid === false) {
      await this.prisma.payin.updateMany({ where: { id, status: PayinStatus.PENDING }, data: { status: PayinStatus.FAILED, method: result.method, failureReason: result.message?.slice(0, 200) } });
      return PayinStatus.FAILED;
    }
    const payin = await this.prisma.payin.findUniqueOrThrow({ where: { id } });
    // protection : le montant et la devise confirmés doivent être ceux demandés
    const tolerance = payin.currencyCode === 'USD' || payin.provider === 'stripe' ? 0.011 : 0.5;
    const currencyMismatch = result.currency !== null && result.currency.toUpperCase() !== payin.currencyCode;
    if (currencyMismatch || (result.amount !== null && Math.abs(result.amount - (toNumber(payin.amount) ?? 0)) > tolerance)) {
      this.logger.error(`Montant incohérent pour ${transactionId} : ${result.amount} ${result.currency ?? ''} reçu, ${payin.amount} ${payin.currencyCode} attendu`);
      await this.prisma.payin.updateMany({ where: { id, status: PayinStatus.PENDING }, data: { status: PayinStatus.FAILED, failureReason: 'amount_mismatch' } });
      return PayinStatus.FAILED;
    }
    return this.finalize(payin, result.method);
  }

  /** Marque le paiement comme reçu puis active ce qu'il finance (une seule fois, même en cas d'appels simultanés). */
  private async finalize(payin: { id: string; purpose: PaymentPurpose; userId: string; targetId: string; amount: Prisma.Decimal; currencyCode: string; orderId: string | null }, method: string | null): Promise<PayinStatus> {
    const id = payin.id;
    // on « réserve » le paiement : un seul appel (webhook, retour, scrutation…) passe
    const claimed = await this.prisma.payin.updateMany({ where: { id, status: PayinStatus.PENDING }, data: { status: PayinStatus.PAID, paidAt: new Date(), method } });
    if (claimed.count === 0) return (await this.prisma.payin.findUniqueOrThrow({ where: { id } })).status;
    const handler = this.handlers.get(payin.purpose);
    try {
      if (handler) await handler({ id, userId: payin.userId, targetId: payin.targetId, amount: toNumber(payin.amount) ?? 0, currencyCode: payin.currencyCode, orderId: payin.orderId });
      else this.logger.error(`Aucun handler pour ${payin.purpose}`);
    } catch (e) {
      // l'activation a échoué : on remet en attente, le prochain contrôle réessaiera
      this.logger.error(`Activation ${payin.purpose}/${payin.targetId} échouée : ${(e as Error).message}`);
      await this.prisma.payin.update({ where: { id }, data: { status: PayinStatus.PENDING, paidAt: null, failureReason: 'handler_error' } });
      return PayinStatus.PENDING;
    }
    return PayinStatus.PAID;
  }

  /** Suivi par l'application (propriétaire uniquement) : relit l'état chez le prestataire si besoin. */
  async status(userId: string, id: string) {
    const payin = await this.prisma.payin.findUnique({ where: { id } });
    if (!payin || payin.userId !== userId) throw E.notFound('errors.payment.notFound');
    const status = payin.status === PayinStatus.PENDING ? await this.verify(id) : payin.status;
    const fresh = status === PayinStatus.PENDING ? await this.prisma.payin.findUniqueOrThrow({ where: { id } }) : payin;
    return {
      id,
      status,
      purpose: payin.purpose,
      targetId: payin.targetId,
      orderId: payin.orderId,
      amount: toNumber(payin.amount)!,
      currency: payin.currencyCode,
      provider: payin.provider,
      channel: payin.channel,
      paymentUrl: status === PayinStatus.PENDING ? payin.paymentUrl : null,
      transfer: payin.provider === 'manual' && status === PayinStatus.PENDING ? await this.transferInfoFor(fresh) : null,
    };
  }

  /** Le payeur annonce avoir effectué le virement (avec, si possible, la référence de son opération). */
  async declareTransfer(userId: string, id: string, proofRef?: string) {
    const payin = await this.prisma.payin.findUnique({ where: { id } });
    if (!payin || payin.userId !== userId) throw E.notFound('errors.payment.notFound');
    if (payin.provider !== 'manual' || payin.status !== PayinStatus.PENDING) throw E.badRequest('errors.payment.notDeclarable');
    await this.prisma.payin.update({ where: { id }, data: { declaredAt: payin.declaredAt ?? new Date(), proofRef: proofRef?.trim().slice(0, 120) || payin.proofRef } });
    return this.status(userId, id);
  }

  /** Planificateur : contrôle les paiements en attente (notification perdue) et ferme les abandonnés. */
  async reconcile(): Promise<number> {
    let done = 0;
    if (this.provider.configured || this.stripe.configured) {
      const pending = await this.prisma.payin.findMany({
        where: { status: PayinStatus.PENDING, provider: { not: 'manual' }, createdAt: { gt: new Date(Date.now() - 24 * 3_600_000), lt: new Date(Date.now() - 120_000) } },
        take: 50,
        orderBy: { createdAt: 'asc' },
      });
      for (const p of pending) if ((await this.settle(p.id, p.transactionId)) !== PayinStatus.PENDING) done++;
    }
    const now = new Date();
    await this.prisma.payin.updateMany({ where: { status: PayinStatus.PENDING, provider: { not: 'manual' }, createdAt: { lt: new Date(Date.now() - 24 * 3_600_000) } }, data: { status: PayinStatus.CANCELLED } });
    // virements : expirés s'ils n'ont jamais été déclarés (un virement déclaré attend la décision du staff)
    await this.prisma.payin.updateMany({ where: { status: PayinStatus.PENDING, provider: 'manual', declaredAt: null, expiresAt: { lt: now } }, data: { status: PayinStatus.CANCELLED, failureReason: 'expired' } });
    return done;
  }

  // ---------------------------------------------------------------- admin
  /** Le staff a reçu le virement : on contrôle le montant puis on active la commande. */
  async adminConfirmTransfer(actor: { id: string }, id: string, receivedAmount?: number) {
    const payin = await this.prisma.payin.findUnique({ where: { id } });
    if (!payin) throw E.notFound('errors.payment.notFound');
    if (payin.provider !== 'manual' || payin.status !== PayinStatus.PENDING) throw E.badRequest('errors.payment.notDeclarable');
    if (receivedAmount !== undefined && receivedAmount + 0.011 < (toNumber(payin.amount) ?? 0)) throw E.badRequest('errors.payment.amountMismatch');
    const status = await this.finalize(payin, 'BANK_TRANSFER');
    await this.audit.log({ actorId: actor.id, action: 'payin.transfer_confirmed', entityType: 'Payin', entityId: id, metadata: { receivedAmount, status } });
    if (status !== PayinStatus.PAID) throw E.badRequest('errors.payment.initFailed');
    return { id, status };
  }

  async adminRejectTransfer(actor: { id: string }, id: string, reason?: string) {
    const claimed = await this.prisma.payin.updateMany({ where: { id, provider: 'manual', status: PayinStatus.PENDING }, data: { status: PayinStatus.FAILED, failureReason: (reason?.trim() || 'rejected').slice(0, 200) } });
    if (claimed.count === 0) throw E.badRequest('errors.payment.notDeclarable');
    await this.audit.log({ actorId: actor.id, action: 'payin.transfer_rejected', entityType: 'Payin', entityId: id, metadata: { reason } });
    return { id, status: PayinStatus.FAILED };
  }

  async adminList(q: AdminPayinsDto) {
    const where: Prisma.PayinWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.purpose ? { purpose: q.purpose } : {}),
      ...(q.provider ? { provider: q.provider } : {}),
      ...(q.declared ? { declaredAt: { not: null } } : {}),
    };
    const [rows, total, sums] = await Promise.all([
      this.prisma.payin.findMany({ where, include: { user: { select: { id: true, displayName: true, email: true } } }, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.payin.count({ where }),
      this.prisma.payin.groupBy({ by: ['currencyCode'], where: { status: PayinStatus.PAID }, _sum: { amount: true }, _count: true }),
    ]);
    return {
      ...paginate(
        rows.map((r) => ({ ...r, amount: toNumber(r.amount)! })),
        total,
        q.page,
        q.limit,
      ),
      paidTotals: sums.map((s) => ({ currency: s.currencyCode, amount: toNumber(s._sum.amount) ?? 0, count: s._count })),
      configured: this.provider.configured,
      providers: await this.providers(),
      transfersToConfirm: await this.prisma.payin.count({ where: { provider: 'manual', status: PayinStatus.PENDING } }),
    };
  }
}
