import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentPurpose, PayinStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { E } from '../common/errors';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { Lang } from '../common/types';
import { CINETPAY_CURRENCIES, CinetPayProvider } from './cinetpay.provider';
import { AdminPayinsDto } from './payments.dto';

export type PayinHandler = (payin: { id: string; userId: string; targetId: string; amount: number; currencyCode: string; orderId: string | null }) => Promise<void>;

export interface InitiateInput {
  userId: string;
  purpose: PaymentPurpose;
  targetId: string;
  amount: number;
  currencyCode: string;
  description: string;
  orderId?: string;
  lang?: Lang;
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
    private readonly provider: CinetPayProvider,
    config: ConfigService,
  ) {
    this.apiBase = `${config.get<string>('publicApiUrl') ?? ''}/${config.get<string>('apiPrefix') ?? 'api/v1'}`;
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

  async initiate(input: InitiateInput): Promise<{ id: string; paymentUrl: string; amount: number; currency: string }> {
    if (!(await this.available())) throw E.badRequest('errors.payment.unavailable');
    const user = await this.prisma.user.findUnique({ where: { id: input.userId }, include: { city: true } });
    if (!user) throw E.notFound('errors.user.notFound');
    const charge = await this.chargeable(input.amount, input.currencyCode);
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
          email: user.email,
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

  /** Relit l'état chez CinetPay et applique le résultat (idempotent : un paiement n'active qu'une fois). */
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

  private async settle(id: string, transactionId: string): Promise<PayinStatus> {
    let result;
    try {
      result = await this.provider.check(transactionId);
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
    if (result.amount !== null && Math.abs(result.amount - (toNumber(payin.amount) ?? 0)) > 0.5) {
      this.logger.error(`Montant incohérent pour ${transactionId} : ${result.amount} reçu, ${payin.amount} attendu`);
      await this.prisma.payin.updateMany({ where: { id, status: PayinStatus.PENDING }, data: { status: PayinStatus.FAILED, failureReason: 'amount_mismatch' } });
      return PayinStatus.FAILED;
    }
    // on « réserve » le paiement : un seul appel (webhook, retour, scrutation…) passe
    const claimed = await this.prisma.payin.updateMany({ where: { id, status: PayinStatus.PENDING }, data: { status: PayinStatus.PAID, paidAt: new Date(), method: result.method } });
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

  /** Suivi par l'application (propriétaire uniquement) : relit l'état chez CinetPay si besoin. */
  async status(userId: string, id: string) {
    const payin = await this.prisma.payin.findUnique({ where: { id } });
    if (!payin || payin.userId !== userId) throw E.notFound('errors.payment.notFound');
    const status = payin.status === PayinStatus.PENDING ? await this.verify(id) : payin.status;
    return { id, status, purpose: payin.purpose, targetId: payin.targetId, amount: toNumber(payin.amount)!, currency: payin.currencyCode, paymentUrl: status === PayinStatus.PENDING ? payin.paymentUrl : null };
  }

  /** Planificateur : contrôle les paiements en attente (notification perdue) et ferme les abandonnés (> 24 h). */
  async reconcile(): Promise<number> {
    if (!this.provider.configured) return 0;
    const pending = await this.prisma.payin.findMany({
      where: { status: PayinStatus.PENDING, createdAt: { gt: new Date(Date.now() - 24 * 3_600_000), lt: new Date(Date.now() - 120_000) } },
      take: 50,
      orderBy: { createdAt: 'asc' },
    });
    let done = 0;
    for (const p of pending) if ((await this.settle(p.id, p.transactionId)) !== PayinStatus.PENDING) done++;
    await this.prisma.payin.updateMany({ where: { status: PayinStatus.PENDING, createdAt: { lt: new Date(Date.now() - 24 * 3_600_000) } }, data: { status: PayinStatus.CANCELLED } });
    return done;
  }

  // ---------------------------------------------------------------- admin
  async adminList(q: AdminPayinsDto) {
    const where: Prisma.PayinWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.purpose ? { purpose: q.purpose } : {}),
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
    };
  }
}
