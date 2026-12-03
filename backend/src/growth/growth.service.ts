import { Injectable } from '@nestjs/common';
import { NotificationType, Prisma, PromoKind, VerificationStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { toNumber } from '../common/utils/decimal.util';
import type { AuthUser } from '../common/types';
import { UpsertPromoCodeDto } from './growth.dto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Calcul pur d'une réduction (testé unitairement). */
export function computeDiscount(kind: PromoKind, value: number, amount: number, sameCurrency: boolean, convertedValue: number | null): number {
  if (kind === PromoKind.PERCENT) return Math.min(amount, Math.round((amount * Math.min(Math.max(value, 0), 100)) ) / 100);
  if (kind === PromoKind.FIXED) {
    const v = sameCurrency ? value : convertedValue;
    return v === null ? 0 : Math.min(amount, Math.max(v, 0));
  }
  return 0;
}

/** Croissance : codes promo, crédits de mise en avant, parrainage. */
@Injectable()
export class GrowthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly currencies: CurrenciesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ================================================================ crédits
  async grantCredits(userId: string, n: number): Promise<void> {
    if (n > 0) await this.prisma.user.update({ where: { id: userId }, data: { boostCredits: { increment: n } } });
  }

  /** Retire 1 crédit de façon atomique ; false s'il n'y en a plus. */
  async spendCredit(userId: string): Promise<boolean> {
    const res = await this.prisma.user.updateMany({ where: { id: userId, boostCredits: { gte: 1 } }, data: { boostCredits: { decrement: 1 } } });
    return res.count === 1;
  }

  // ================================================================ codes promo
  private async load(userId: string, rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    const promo = await this.prisma.promoCode.findUnique({ where: { code } });
    const now = new Date();
    if (!promo || !promo.isActive) throw E.badRequest('errors.promo.invalid');
    if ((promo.startsAt && promo.startsAt > now) || (promo.endsAt && promo.endsAt < now)) throw E.badRequest('errors.promo.expired');
    if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) throw E.badRequest('errors.promo.exhausted');
    const used = await this.prisma.promoRedemption.count({ where: { codeId: promo.id, userId } });
    if (used >= promo.perUserLimit) throw E.badRequest('errors.promo.alreadyUsed');
    return promo;
  }

  private async discountFor(promo: { kind: PromoKind; value: Prisma.Decimal; currencyCode: string | null }, amount: number, currency: string): Promise<number> {
    if (promo.kind === PromoKind.BOOST_CREDITS) throw E.badRequest('errors.promo.notApplicable');
    let converted: number | null = null;
    const same = !promo.currencyCode || promo.currencyCode === currency;
    if (promo.kind === PromoKind.FIXED && !same) {
      await this.currencies.warm();
      converted = this.currencies.convertSync(toNumber(promo.value)!, promo.currencyCode!, currency);
    }
    return computeDiscount(promo.kind, toNumber(promo.value)!, amount, same, converted);
  }

  /** Aperçu de la réduction, sans rien consommer. */
  async quote(userId: string, rawCode: string, amount: number, currency: string) {
    const promo = await this.load(userId, rawCode);
    const discount = await this.discountFor(promo, amount, currency);
    return { code: promo.code, discount, finalAmount: Math.max(amount - discount, 0), currency };
  }

  /** Applique le code à un achat : le consomme et renvoie le montant à payer. */
  async consume(userId: string, rawCode: string, amount: number, currency: string, purpose: string) {
    const promo = await this.load(userId, rawCode);
    const discount = await this.discountFor(promo, amount, currency);
    const claimed = await this.prisma.promoCode.updateMany({ where: { id: promo.id, usedCount: promo.usedCount }, data: { usedCount: { increment: 1 } } });
    if (claimed.count === 0) throw E.conflict();
    await this.prisma.promoRedemption.create({ data: { codeId: promo.id, userId, purpose, discount: new Prisma.Decimal(discount) } });
    return { code: promo.code, discount, finalAmount: Math.max(amount - discount, 0) };
  }

  /** Code « crédits offerts » saisi directement par l'utilisateur. */
  async redeemCredits(userId: string, rawCode: string) {
    const promo = await this.load(userId, rawCode);
    if (promo.kind !== PromoKind.BOOST_CREDITS) throw E.badRequest('errors.promo.notApplicable');
    const credits = Math.round(toNumber(promo.value)!);
    const claimed = await this.prisma.promoCode.updateMany({ where: { id: promo.id, usedCount: promo.usedCount }, data: { usedCount: { increment: 1 } } });
    if (claimed.count === 0) throw E.conflict();
    await this.prisma.promoRedemption.create({ data: { codeId: promo.id, userId, purpose: 'CREDITS' } });
    await this.grantCredits(userId, credits);
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { boostCredits: true } });
    return { credits, boostCredits: u.boostCredits };
  }

  // ---- admin
  adminCodes() {
    return this.prisma.promoCode.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }).then((rows) => rows.map((r) => ({ ...r, value: toNumber(r.value)! })));
  }

  async upsertCode(actor: AuthUser, dto: UpsertPromoCodeDto) {
    if (dto.kind === PromoKind.PERCENT && dto.value > 100) throw E.badRequest('errors.common.validation');
    if (dto.kind === PromoKind.FIXED && !dto.currencyCode) throw E.badRequest('errors.common.validation');
    const data = {
      kind: dto.kind,
      value: new Prisma.Decimal(dto.value),
      currencyCode: dto.currencyCode?.toUpperCase() ?? null,
      maxUses: dto.maxUses ?? null,
      perUserLimit: dto.perUserLimit ?? 1,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
      isActive: dto.isActive ?? true,
      note: dto.note ?? null,
    };
    const code = dto.code.trim().toUpperCase();
    const row = await this.prisma.promoCode.upsert({ where: { code }, update: data, create: { code, ...data } });
    await this.audit.log({ actorId: actor.id, action: 'promo.upsert', entityType: 'PromoCode', entityId: row.id });
    return { ...row, value: toNumber(row.value)! };
  }

  async removeCode(actor: AuthUser, id: string) {
    await this.prisma.promoCode.delete({ where: { id } }).catch(() => {
      throw E.notFound();
    });
    await this.audit.log({ actorId: actor.id, action: 'promo.delete', entityType: 'PromoCode', entityId: id });
    return { ok: true };
  }

  // ================================================================ parrainage
  async myReferral(userId: string) {
    const [reward, user, count, rewarded] = await Promise.all([
      this.settings.number('referral.rewardCredits'),
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true, boostCredits: true, referredById: true } }),
      this.prisma.user.count({ where: { referredById: userId } }),
      this.prisma.user.count({ where: { referredById: userId, referralRewardedAt: { not: null } } }),
    ]);
    let code = user.referralCode;
    if (!code && reward > 0) code = await this.ensureCode(userId);
    return { enabled: reward > 0, code, rewardCredits: reward, invited: count, rewarded, boostCredits: user.boostCredits, alreadyReferred: Boolean(user.referredById) };
  }

  private async ensureCode(userId: string): Promise<string> {
    for (let i = 0; i < 6; i++) {
      const code = Array.from(randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join('');
      try {
        await this.prisma.user.update({ where: { id: userId }, data: { referralCode: code } });
        return code;
      } catch {
        /* collision (très rare) : on réessaie */
      }
    }
    throw E.conflict();
  }

  /** Le filleul saisit le code de son parrain. */
  async applyReferral(userId: string, rawCode: string) {
    if ((await this.settings.number('referral.rewardCredits')) <= 0) throw E.badRequest('errors.referral.disabled');
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referredById: true } });
    if (me.referredById) throw E.conflict('errors.referral.alreadyApplied');
    const referrer = await this.prisma.user.findUnique({ where: { referralCode: rawCode.trim().toUpperCase() }, select: { id: true } });
    if (!referrer) throw E.badRequest('errors.referral.invalidCode');
    if (referrer.id === userId) throw E.badRequest('errors.referral.own');
    await this.prisma.user.update({ where: { id: userId }, data: { referredById: referrer.id } });
    // si le filleul est déjà vérifié, la récompense est immédiate
    await this.rewardReferral(userId);
    return { ok: true };
  }

  /** Appelé quand l'identité d'un utilisateur est validée : récompense parrain + filleul, une seule fois. */
  async rewardReferral(refereeId: string): Promise<void> {
    const credits = await this.settings.number('referral.rewardCredits');
    if (credits <= 0) return;
    const u = await this.prisma.user.findUnique({ where: { id: refereeId }, select: { referredById: true, referralRewardedAt: true, identityStatus: true } });
    if (!u?.referredById || u.referralRewardedAt || u.identityStatus !== VerificationStatus.VERIFIED) return;
    const claimed = await this.prisma.user.updateMany({ where: { id: refereeId, referralRewardedAt: null }, data: { referralRewardedAt: new Date(), boostCredits: { increment: credits } } });
    if (claimed.count === 0) return;
    await this.grantCredits(u.referredById, credits);
    for (const id of [refereeId, u.referredById]) {
      await this.notifications.notify({ userId: id, type: NotificationType.ACCOUNT, key: 'referral.rewarded', params: { credits }, data: { screen: 'referral' } });
    }
  }
}
