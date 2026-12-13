import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Listing, ListingType, Order, OrderStatus, PayoutMethod, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { PaymentsService, type PayProviderName, type RemoteCharge } from '../payments/payments.service';
import { CINETPAY_CURRENCIES } from '../payments/cinetpay.provider';
import { STRIPE_CURRENCIES } from '../payments/stripe.provider';
import { E } from '../common/errors';
import { safeEqual } from '../common/utils/crypto.util';
import { normalizePhone } from '../common/utils/text.util';
import { toNumber } from '../common/utils/decimal.util';
import type { AuthUser, Lang } from '../common/types';
import { PacksService, type PackView } from './packs.service';
import { HANDOVER_MAX_ATTEMPTS, computeQuote, handoverCode, needsPayerKyc, orderItemsTotal, type OrderKindName, type PayChannel } from './pack.logic';
import { PayoutAccountDto } from './packs.dto';

export interface PayOption {
  channel: PayChannel;
  provider: PayProviderName | null;
  available: boolean;
  reason?: 'providerMissing' | 'bankMissing' | 'currencyUnsupported';
  currency: string;
  total: number;
  converted: number;
  fee: number;
  fxRate: number;
}

const MOBILE_MONEY_METHODS: PayoutMethod[] = [PayoutMethod.ORANGE_MONEY, PayoutMethod.MTN_MOMO, PayoutMethod.WAVE, PayoutMethod.MOOV_MONEY];

type OrderForPay = Pick<Order, 'id' | 'buyerId' | 'totalAmount' | 'currencyCode' | 'payerCountryCode' | 'isDiaspora' | 'status' | 'escrowStatus' | 'reference'> & { listing: { countryCode: string | null } };

@Injectable()
export class DiasporaService {
  private readonly pepper: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly currencies: CurrenciesService,
    private readonly payments: PaymentsService,
    private readonly packs: PacksService,
    config: ConfigService,
  ) {
    this.pepper = config.get<string>('tokenPepper') ?? '';
  }

  // ---------------------------------------------------------------- création de commande
  /**
   * Détermine si la commande est payée depuis l'étranger et vérifie que les deux pays le permettent.
   * `explicit` = le client a choisi un pays de paiement : on refuse clairement si ce pays n'est pas ouvert.
   * Sinon (pays du profil), un pays non ouvert garde simplement le comportement historique.
   */
  async resolveRemote(buyerId: string, listing: Pick<Listing, 'countryCode'>, payerCountryCode?: string): Promise<{ isDiaspora: boolean; payerCountryCode: string | null }> {
    const explicit = Boolean(payerCountryCode);
    let payer = payerCountryCode?.toUpperCase();
    if (!payer) payer = (await this.prisma.user.findUnique({ where: { id: buyerId }, select: { countryCode: true } }))?.countryCode ?? undefined;
    if (!payer || payer === listing.countryCode) return { isDiaspora: false, payerCountryCode: payer ?? null };
    const payerPack = await this.packs.get(payer);
    if (!this.packs.allows(payerPack, 'payFrom')) {
      if (explicit) throw E.badRequest('errors.diaspora.payFromUnavailable');
      return { isDiaspora: false, payerCountryCode: payer };
    }
    if (!(await this.settings.bool('diaspora.enabled'))) throw E.badRequest('errors.diaspora.disabled');
    const destPack = await this.packs.get(listing.countryCode);
    if (!this.packs.allows(destPack, 'payTo') || destPack.escrowMode === 'DISABLED') throw E.badRequest('errors.diaspora.payToUnavailable');
    return { isDiaspora: true, payerCountryCode: payer };
  }

  /** Montant des articles à la création (achat, location ou acompte de réservation). */
  async itemsTotal(kind: OrderKindName, listing: Pick<Listing, 'countryCode'>, unitPrice: number, quantity: number, periods: number): Promise<number> {
    const pack = await this.packs.get(listing.countryCode);
    return orderItemsTotal({ kind, unitPrice, quantity, periods, reservationPct: pack.reservationPct });
  }

  // ---------------------------------------------------------------- paiement
  private async marketRate(from: string, to: string): Promise<number> {
    if (from === to) return 1;
    await this.currencies.warm();
    const converted = this.currencies.convertSync(1_000_000_000, from, to);
    if (converted === null || converted <= 0) throw E.badRequest('errors.currency.rateMissing', { code: converted === null ? `${from}/${to}` : to });
    return converted / 1_000_000_000;
  }

  private async bankFor(currency: string): Promise<Record<string, string> | null> {
    const all = (await this.settings.get<Record<string, Record<string, string>>>('diaspora.bankTransfer')) ?? {};
    const b = all[currency];
    return b && (b.iban || b.accountNumber) ? b : null;
  }

  /** Prestataire et monnaie de facturation d'un canal, ou la raison pour laquelle il n'est pas disponible. */
  private async route(channel: PayChannel, pack: PackView, baseCurrency: string): Promise<{ provider: PayProviderName | null; currency: string; reason?: PayOption['reason'] }> {
    const providers = await this.payments.providers();
    const payerCurrency = pack.chargeCurrency ?? 'EUR';
    const local = (CINETPAY_CURRENCIES as readonly string[]).includes(baseCurrency) ? baseCurrency : 'XOF';
    if (channel === 'BANK_TRANSFER') {
      return (await this.bankFor(payerCurrency)) ? { provider: 'manual', currency: payerCurrency } : { provider: null, currency: payerCurrency, reason: 'bankMissing' };
    }
    if (channel === 'MOBILE_MONEY') return providers.cinetpay ? { provider: 'cinetpay', currency: local } : { provider: null, currency: local, reason: 'providerMissing' };
    // carte : Stripe dans la monnaie du payeur ; à défaut CinetPay (monnaie locale, la banque du payeur convertit)
    const preferCinetpay = pack.provider === 'cinetpay';
    const stripeOk = providers.stripe && (STRIPE_CURRENCIES as readonly string[]).includes(payerCurrency);
    if (stripeOk && !preferCinetpay) return { provider: 'stripe', currency: payerCurrency };
    if (providers.cinetpay) return { provider: 'cinetpay', currency: local };
    if (stripeOk) return { provider: 'stripe', currency: payerCurrency };
    return { provider: null, currency: payerCurrency, reason: providers.stripe ? 'currencyUnsupported' : 'providerMissing' };
  }

  /** Les moyens de paiement offerts au payeur, avec le prix exact dans sa monnaie (taux figé au moment du paiement). */
  async options(baseAmount: number, baseCurrency: string, payerCountryCode: string): Promise<{ payerCountry: string; options: PayOption[]; pack: PackView }> {
    const pack = await this.packs.get(payerCountryCode);
    if (!this.packs.allows(pack, 'payFrom')) throw E.badRequest('errors.diaspora.payFromUnavailable');
    const options: PayOption[] = [];
    for (const channel of pack.payChannels) {
      const r = await this.route(channel, pack, baseCurrency);
      const quote = computeQuote({
        baseAmount,
        baseCurrency,
        chargeCurrency: r.currency,
        marketRate: await this.marketRate(baseCurrency, r.currency),
        fxMarkupPct: pack.fxMarkupPct,
        feePct: pack.diasporaFeePct,
      });
      options.push({ channel, provider: r.provider, available: r.provider !== null, reason: r.reason, currency: r.currency, total: quote.total, converted: quote.converted, fee: quote.fee, fxRate: quote.fxRate });
    }
    return { payerCountry: pack.countryCode, options, pack };
  }

  /** Commande à payer → options (le payeur doit être l'acheteur). */
  async orderOptions(user: AuthUser, orderId: string) {
    const order = await this.loadOrder(orderId);
    if (order.buyerId !== user.id) throw E.forbidden();
    if (!order.isDiaspora || !order.payerCountryCode) throw E.badRequest('errors.diaspora.notRemote');
    const base = toNumber(order.totalAmount)!;
    const pivot = await this.currencies.toPivot(base, order.currencyCode);
    const { options, pack } = await this.options(base, order.currencyCode, order.payerCountryCode);
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { identityStatus: true } });
    const quoteValidMinutes = (await this.settings.number('diaspora.quoteValidMinutes')) || 30;
    return {
      orderId: order.id,
      reference: order.reference,
      canPay: order.status === OrderStatus.ACCEPTED && order.escrowStatus === null,
      payerCountry: order.payerCountryCode,
      base: { amount: base, currency: order.currencyCode },
      options,
      kycRequired: needsPayerKyc(pivot, pack.kycThresholdPivot),
      identityStatus: me.identityStatus,
      quoteValidMinutes,
      limits: { minPivot: pack.minPaymentPivot, maxPivot: pack.maxPaymentPivot },
    };
  }

  /** Estimation depuis la fiche d'une annonce : prix converti selon le pays de résidence choisi. */
  async estimateForListing(listingId: string, payerCountryCode: string, kind: OrderKindName, periods: number, quantity: number) {
    const listing = await this.prisma.listing.findFirst({ where: { id: listingId, deletedAt: null }, select: { id: true, type: true, priceAmount: true, currencyCode: true, countryCode: true } });
    if (!listing || listing.priceAmount === null) throw E.notFound('errors.listing.notFound');
    this.assertKindMatches(kind, listing.type);
    const destPack = await this.packs.get(listing.countryCode);
    const available = this.packs.allows(destPack, 'payTo') && destPack.escrowMode !== 'DISABLED' && (await this.settings.bool('diaspora.enabled'));
    const base = await this.itemsTotal(kind, listing, toNumber(listing.priceAmount)!, quantity, periods);
    const est = await this.estimate(base, listing.currencyCode, payerCountryCode);
    return { available, kind, base: { amount: base, currency: listing.currencyCode }, reservationPct: destPack.reservationPct, ...est };
  }

  /** Un achat vise une vente ; une location ou une réservation vise une vente ou une location. */
  assertKindMatches(kind: OrderKindName, type: ListingType): void {
    const ok = kind === 'PURCHASE' ? type === ListingType.SALE : kind === 'RENTAL' ? type === ListingType.RENT : type === ListingType.SALE || type === ListingType.RENT;
    if (!ok) throw E.badRequest('errors.order.notPurchasable');
  }

  /** Estimation avant même de commander (fiche de l'annonce) : prix converti dans la monnaie du payeur. */
  async estimate(baseAmount: number, baseCurrency: string, payerCountryCode: string) {
    const { options, pack } = await this.options(baseAmount, baseCurrency, payerCountryCode);
    return { payerCountry: pack.countryCode, options: options.map((o) => ({ channel: o.channel, available: o.available, currency: o.currency, total: o.total, fee: o.fee, fxRate: o.fxRate })) };
  }

  private async loadOrder(id: string): Promise<OrderForPay> {
    const order = await this.prisma.order.findFirst({
      where: { OR: [{ id }, { reference: id.toUpperCase() }] },
      select: { id: true, reference: true, buyerId: true, totalAmount: true, currencyCode: true, payerCountryCode: true, isDiaspora: true, status: true, escrowStatus: true, listing: { select: { countryCode: true } } },
    });
    if (!order) throw E.notFound('errors.order.notFound');
    return order;
  }

  /** Vérifie les règles du pays puis fige le devis (montant, monnaie, taux) pour le canal choisi. */
  async buildCharge(user: AuthUser, order: OrderForPay, channel: PayChannel): Promise<RemoteCharge> {
    if (!(await this.settings.bool('diaspora.enabled'))) throw E.badRequest('errors.diaspora.disabled');
    if (!order.payerCountryCode) throw E.badRequest('errors.diaspora.notRemote');
    const base = toNumber(order.totalAmount)!;
    const pivot = await this.currencies.toPivot(base, order.currencyCode);
    const { options, pack } = await this.options(base, order.currencyCode, order.payerCountryCode);
    if (pivot < pack.minPaymentPivot) throw E.badRequest('errors.diaspora.amountTooLow', { min: pack.minPaymentPivot });
    if (pivot > pack.maxPaymentPivot) throw E.badRequest('errors.diaspora.amountTooHigh', { max: pack.maxPaymentPivot });
    if (needsPayerKyc(pivot, pack.kycThresholdPivot)) {
      const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { identityStatus: true } });
      if (me.identityStatus !== VerificationStatus.VERIFIED) throw E.forbidden('errors.diaspora.identityRequired');
    }
    const opt = options.find((o) => o.channel === channel);
    if (!opt || !opt.available || !opt.provider) throw E.badRequest('errors.diaspora.channelUnavailable');
    const minutes = opt.provider === 'manual' ? ((await this.settings.number('diaspora.transferValidHours')) || 72) * 60 : (await this.settings.number('diaspora.quoteValidMinutes')) || 30;
    return {
      provider: opt.provider,
      channel,
      amount: opt.total,
      currency: opt.currency,
      baseAmount: base,
      baseCurrency: order.currencyCode,
      fxRate: opt.fxRate,
      fee: opt.fee,
      payerCountryCode: order.payerCountryCode,
      expiresAt: new Date(Date.now() + minutes * 60_000),
    };
  }

  // ---------------------------------------------------------------- remise (code)
  handoverCodeFor(orderId: string): string {
    return handoverCode(orderId, this.pepper);
  }

  /** `true` si le code saisi est le bon ; compte les essais pour bloquer la devinette. */
  async checkHandover(order: Pick<Order, 'id' | 'handoverAttempts'>, input: string): Promise<boolean> {
    if (order.handoverAttempts >= HANDOVER_MAX_ATTEMPTS) throw E.tooMany('errors.diaspora.handoverLocked');
    const ok = /^\d{6}$/.test(input) && safeEqual(input, this.handoverCodeFor(order.id));
    if (!ok) {
      await this.prisma.order.update({ where: { id: order.id }, data: { handoverAttempts: { increment: 1 } } });
      return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- comptes de versement
  private present(a: { id: string; method: PayoutMethod; countryCode: string | null; holderName: string; phone: string | null; bankName: string | null; iban: string | null; isDefault: boolean }) {
    return {
      id: a.id,
      method: a.method,
      countryCode: a.countryCode,
      holderName: a.holderName,
      phone: a.phone,
      bankName: a.bankName,
      iban: a.iban ? `••••${a.iban.slice(-4)}` : null,
      isDefault: a.isDefault,
    };
  }

  async listPayoutAccounts(userId: string) {
    const rows = await this.prisma.payoutAccount.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
    return rows.map((r) => this.present(r));
  }

  private async normalized(userId: string, dto: PayoutAccountDto) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { countryCode: true } });
    const countryCode = (dto.countryCode ?? me.countryCode ?? undefined)?.toUpperCase();
    const pack = countryCode ? await this.packs.get(countryCode) : null;
    if (pack && pack.payoutMethods.length && !pack.payoutMethods.includes(dto.method)) throw E.badRequest('errors.payout.methodNotAllowed');
    let phone: string | null = null;
    if (MOBILE_MONEY_METHODS.includes(dto.method) || (dto.method === PayoutMethod.OTHER && dto.phone)) {
      if (!dto.phone) throw E.badRequest('errors.common.validation', undefined, ['phone']);
      const country = countryCode ? await this.prisma.country.findUnique({ where: { code: countryCode } }) : null;
      phone = normalizePhone(dto.phone, country?.dialCode);
    }
    if (dto.method === PayoutMethod.BANK && (!dto.iban || !dto.bankName)) throw E.badRequest('errors.common.validation', undefined, ['iban', 'bankName']);
    return {
      method: dto.method,
      countryCode: countryCode ?? null,
      holderName: dto.holderName.trim(),
      phone,
      bankName: dto.bankName?.trim() || null,
      iban: dto.iban?.replace(/\s+/g, '').toUpperCase() || null,
    };
  }

  async createPayoutAccount(userId: string, dto: PayoutAccountDto) {
    const count = await this.prisma.payoutAccount.count({ where: { userId } });
    if (count >= 5) throw E.badRequest('errors.payout.tooMany');
    const data = await this.normalized(userId, dto);
    const isDefault = count === 0 || Boolean(dto.isDefault);
    const row = await this.prisma.$transaction(async (tx) => {
      if (isDefault) await tx.payoutAccount.updateMany({ where: { userId }, data: { isDefault: false } });
      return tx.payoutAccount.create({ data: { ...data, userId, isDefault } });
    });
    return this.present(row);
  }

  async updatePayoutAccount(userId: string, id: string, dto: PayoutAccountDto) {
    const acc = await this.prisma.payoutAccount.findFirst({ where: { id, userId } });
    if (!acc) throw E.notFound('errors.payout.notFound');
    const data = await this.normalized(userId, dto);
    const row = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.payoutAccount.updateMany({ where: { userId }, data: { isDefault: false } });
      return tx.payoutAccount.update({ where: { id }, data: { ...data, iban: dto.iban ? data.iban : acc.iban, ...(dto.isDefault ? { isDefault: true } : {}) } });
    });
    return this.present(row);
  }

  async deletePayoutAccount(userId: string, id: string) {
    const acc = await this.prisma.payoutAccount.findFirst({ where: { id, userId } });
    if (!acc) throw E.notFound('errors.payout.notFound');
    await this.prisma.payoutAccount.delete({ where: { id } });
    if (acc.isDefault) {
      const next = await this.prisma.payoutAccount.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.payoutAccount.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return { success: true };
  }

  /** Compte de versement retenu pour une commande diaspora (celui choisi, sinon celui par défaut). */
  async resolvePayoutAccount(sellerId: string, payoutAccountId?: string): Promise<string> {
    const acc = payoutAccountId
      ? await this.prisma.payoutAccount.findFirst({ where: { id: payoutAccountId, userId: sellerId } })
      : await this.prisma.payoutAccount.findFirst({ where: { userId: sellerId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
    if (!acc) throw E.badRequest('errors.diaspora.payoutAccountRequired');
    return acc.id;
  }

  /** Aperçu public d'un pays (limites, moyens de paiement, mentions légales). */
  info(code: string, lang: Lang) {
    return this.packs.publicInfo(code, lang);
  }
}
