import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpPurpose } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { E } from '../common/errors';
import { hashToken, randomDigits, safeEqual } from '../common/utils/crypto.util';

const MAX_ATTEMPTS = 5;

/** Codes à 6 chiffres, hachés en base, à usage unique, durée et renvoi paramétrables. */
@Injectable()
export class OtpService {
  private readonly pepper: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    config: ConfigService,
  ) {
    this.pepper = config.get<string>('tokenPepper') ?? '';
  }

  async issue(target: string, purpose: OtpPurpose, userId?: string): Promise<{ code: string; ttlMinutes: number }> {
    const resendSeconds = await this.settings.number('auth.otpResendSeconds');
    const ttlMinutes = await this.settings.number('auth.otpTtlMinutes');
    const last = await this.prisma.otpCode.findFirst({
      where: { target, purpose },
      orderBy: { createdAt: 'desc' },
    });
    if (last && !last.consumedAt) {
      const elapsed = (Date.now() - last.createdAt.getTime()) / 1000;
      if (elapsed < resendSeconds) throw E.tooMany('errors.auth.resendTooSoon', { seconds: Math.ceil(resendSeconds - elapsed) });
    }
    await this.prisma.otpCode.updateMany({ where: { target, purpose, consumedAt: null }, data: { consumedAt: new Date() } });
    const code = randomDigits(6);
    await this.prisma.otpCode.create({
      data: {
        target,
        purpose,
        userId,
        codeHash: hashToken(code, this.pepper),
        expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
      },
    });
    return { code, ttlMinutes };
  }

  /** Annule le code en cours (e-mail non parti) : l'utilisateur peut réessayer sans attendre. */
  async cancel(target: string, purpose: OtpPurpose): Promise<void> {
    await this.prisma.otpCode.updateMany({ where: { target, purpose, consumedAt: null }, data: { consumedAt: new Date() } });
  }

  /** Vérifie et consomme le code. */
  async verify(target: string, purpose: OtpPurpose, code: string): Promise<void> {
    const otp = await this.prisma.otpCode.findFirst({
      where: { target, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp) throw E.badRequest('errors.auth.invalidCode');
    if (otp.expiresAt < new Date()) throw E.badRequest('errors.auth.codeExpired');
    // l'essai est réservé AVANT la comparaison : des requêtes simultanées ne peuvent pas dépasser la limite
    const slot = await this.prisma.otpCode.updateMany({ where: { id: otp.id, consumedAt: null, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
    if (!slot.count) throw E.tooMany('errors.auth.tooManyAttempts');
    if (!safeEqual(otp.codeHash, hashToken(code, this.pepper))) throw E.badRequest('errors.auth.invalidCode');
    await this.prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
  }
}
