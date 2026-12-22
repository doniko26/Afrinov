import { randomInt } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpPurpose, PhoneChallenge } from '@prisma/client';
import { OtpService } from '../auth/otp.service';
import { E } from '../common/errors';
import type { Lang } from '../common/types';
import { hashToken } from '../common/utils/crypto.util';
import { maskPhone, normalizePhone, phoneMatchesCountry, sameWhatsappNumber } from '../common/utils/text.util';
import { I18nService } from '../i18n/i18n.service';
import { PacksService } from '../packs/packs.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import type { PhoneChallengeDto } from './phone-auth.dto';

export type ChallengePurpose = 'SIGNUP' | 'RESET';
export interface Sender {
  phone?: string; // chiffres, avec indicatif
  senderId?: string; // identifiant WhatsApp (toujours présent, même sans numéro)
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I
const HOUR = 3_600_000;
/** Une fois le numéro prouvé, on garde ce temps pour choisir le code secret. */
export const FINISH_WINDOW_MS = 30 * 60_000;
/** Demandes de preuve par numéro et par heure, et par adresse IP : personne ne peut inonder un numéro. */
const PER_PHONE_PER_HOUR = 6;
const PER_IP_PER_HOUR = 25;
/** Envois payants (mode « nous envoyons le code ») par numéro et sur 24 h : protège la facture. */
const PAID_PER_DAY = 5;

/**
 * Preuve d'un numéro par WhatsApp AVANT d'avoir un compte : création du compte, ou nouveau code secret oublié.
 * Même mécanique que la vérification d'un compte existant (PhoneService), sans utilisateur connecté.
 */
@Injectable()
export class PhoneChallengeService {
  private readonly logger = new Logger(PhoneChallengeService.name);
  private readonly pepper: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly whatsapp: WhatsappService,
    private readonly settings: SettingsService,
    private readonly packs: PacksService,
    private readonly i18n: I18nService,
    config: ConfigService,
  ) {
    this.pepper = config.get<string>('tokenPepper') ?? '';
  }

  /** Pays + numéro saisis → numéro E.164 contrôlé. */
  async resolve(countryCode: string, rawPhone: string) {
    const country = await this.prisma.country.findUnique({ where: { code: countryCode.toUpperCase() } });
    if (!country) throw E.badRequest('errors.geo.countryNotFound');
    const phone = normalizePhone(rawPhone, country.dialCode);
    if (!phoneMatchesCountry(phone, country)) throw E.badRequest('errors.auth.phoneCountry', { dialCode: country.dialCode });
    return { country, phone };
  }

  // ---------------------------------------------------------------- application
  async start(dto: PhoneChallengeDto, ip: string | undefined, lang: Lang) {
    const mode = await this.whatsapp.mode();
    if (this.whatsapp.missing(mode).length) throw E.unavailable('errors.auth.phoneVerificationUnavailable');
    const { country, phone } = await this.resolve(dto.countryCode, dto.phone);
    const locale = (dto.locale ?? lang) as Lang;

    const holder = await this.prisma.user.findUnique({ where: { phone }, select: { phoneVerifiedAt: true, status: true } });
    const active = Boolean(holder && holder.phoneVerifiedAt && holder.status !== 'DELETED');
    if (dto.purpose === 'SIGNUP') {
      if (!this.packs.allows(await this.packs.get(country.code), 'residence')) throw E.badRequest('errors.pack.residenceClosed');
      if (active) throw E.conflict('errors.auth.phoneTaken');
    } else if (!active || holder!.status === 'BANNED') {
      throw E.notFound('errors.auth.accountNotFound');
    }

    await this.prisma.phoneChallenge.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 24 * HOUR) } } });
    const since = new Date(Date.now() - HOUR);
    if ((await this.prisma.phoneChallenge.count({ where: { phone, createdAt: { gt: since } } })) >= PER_PHONE_PER_HOUR) throw E.tooMany();
    if (ip && (await this.prisma.phoneChallenge.count({ where: { ip, createdAt: { gt: since } } })) >= PER_IP_PER_HOUR) throw E.tooMany();

    const base = { purpose: dto.purpose, phone, countryCode: country.code, channel: mode, locale: locale.slice(0, 2), ip: ip ?? null };
    if (mode === 'business_sends') {
      const sent = await this.prisma.phoneChallenge.count({ where: { channel: mode, phone, createdAt: { gt: new Date(Date.now() - 24 * HOUR) } } });
      if (sent >= PAID_PER_DAY) throw E.tooMany();
      const { code, ttlMinutes } = await this.otp.issue(phone, OtpPurpose.PHONE_VERIFICATION);
      if (!(await this.whatsapp.sendCode(phone, code, locale))) {
        await this.otp.cancel(phone, OtpPurpose.PHONE_VERIFICATION);
        throw E.unavailable('errors.auth.whatsappSendFailed');
      }
      const c = await this.prisma.phoneChallenge.create({ data: { ...base, codeHash: '', expiresAt: new Date(Date.now() + ttlMinutes * 60_000) } });
      return { status: 'waiting' as const, id: c.id, mode, phone, expiresAt: c.expiresAt, resendSeconds: await this.settings.number('auth.otpResendSeconds') };
    }

    const code = `ARD-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
    const minutes = Math.max(15, await this.settings.number('auth.otpTtlMinutes'));
    const c = await this.prisma.phoneChallenge.create({ data: { ...base, codeHash: hashToken(code, this.pepper), expiresAt: new Date(Date.now() + minutes * 60_000) } });
    const message = this.i18n.t('whatsapp.prefill', locale, { code });
    return {
      status: 'waiting' as const,
      id: c.id,
      mode,
      phone,
      expiresAt: c.expiresAt,
      code,
      message,
      businessNumber: `+${this.whatsapp.businessNumber}`,
      link: `https://wa.me/${this.whatsapp.businessNumber}?text=${encodeURIComponent(message)}`,
    };
  }

  /** Suivi par l'application pendant que la personne est sur WhatsApp. */
  async status(id: string) {
    const c = await this.find(id);
    if (c.consumedAt) return { status: 'expired' as const };
    if (c.verifiedAt) return { status: 'verified' as const };
    if (c.expiresAt < new Date()) return { status: 'expired' as const };
    if (c.purpose === 'SIGNUP' && (await this.taken(c.phone))) return { status: 'taken' as const };
    return { status: 'waiting' as const, mismatchPhone: c.mismatchPhone, needsContact: Boolean(c.senderId) };
  }

  /** Mode payant : la personne saisit le code reçu sur WhatsApp. */
  async confirm(id: string, code: string) {
    const c = await this.find(id);
    if (c.channel !== 'business_sends' || c.verifiedAt || c.consumedAt) throw E.badRequest('errors.auth.invalidCode');
    if (c.expiresAt < new Date()) throw E.badRequest('errors.auth.codeExpired');
    await this.otp.verify(c.phone, OtpPurpose.PHONE_VERIFICATION, code);
    await this.markVerified(c, c.phone);
    return { status: 'verified' as const };
  }

  /** « J'ai écrit depuis un autre numéro » : WhatsApp l'a prouvé, on prend celui-là à la place. */
  async useSenderNumber(id: string) {
    const c = await this.find(id);
    if (!c.mismatchPhone || c.verifiedAt || c.consumedAt) throw E.badRequest('errors.auth.invalidCode');
    if (c.expiresAt < new Date()) throw E.badRequest('errors.auth.codeExpired');
    const country = await this.prisma.country.findUniqueOrThrow({ where: { code: c.countryCode } });
    if (!phoneMatchesCountry(c.mismatchPhone, country)) throw E.badRequest('errors.auth.phoneCountry', { dialCode: country.dialCode });
    const holder = await this.prisma.user.findUnique({ where: { phone: c.mismatchPhone }, select: { phoneVerifiedAt: true, status: true } });
    const active = Boolean(holder?.phoneVerifiedAt && holder.status !== 'DELETED');
    if (c.purpose === 'SIGNUP' && active) throw E.conflict('errors.auth.phoneTaken');
    if (c.purpose === 'RESET' && !active) throw E.notFound('errors.auth.accountNotFound');
    await this.markVerified(c, c.mismatchPhone);
    return { status: 'verified' as const };
  }

  /** Épreuve réussie et encore valable, du bon type : à consommer par la création du compte ou le nouveau code secret. */
  async requireProof(id: string, purpose: ChallengePurpose): Promise<PhoneChallenge> {
    const c = await this.prisma.phoneChallenge.findUnique({ where: { id } });
    if (!c || c.purpose !== purpose || c.consumedAt || !c.verifiedAt || c.verifiedAt.getTime() < Date.now() - FINISH_WINDOW_MS) {
      throw E.badRequest('errors.auth.challengeInvalid');
    }
    return c;
  }

  /** Usage unique, même si deux requêtes arrivent ensemble. */
  async consume(id: string): Promise<void> {
    const res = await this.prisma.phoneChallenge.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (!res.count) throw E.badRequest('errors.auth.challengeInvalid');
  }

  // ---------------------------------------------------------------- messages reçus de WhatsApp
  /** Un code « ARD-… » reçu : appartient-il à une épreuve ? (false = non, l'appelant continue ailleurs) */
  async onCode(sender: Sender, code: string): Promise<boolean> {
    const c = await this.prisma.phoneChallenge.findFirst({ where: { codeHash: hashToken(code, this.pepper), channel: 'user_sends' } });
    if (!c) return false;
    if (c.verifiedAt || c.consumedAt) return true; // message rejoué par WhatsApp
    if (c.expiresAt < new Date()) {
      await this.whatsapp.reply(sender, this.i18n.t('whatsapp.expired', c.locale as Lang));
      return true;
    }
    if (sender.phone) await this.check(c, sender, sender.phone);
    else if (sender.senderId) {
      // compte WhatsApp avec nom d'utilisateur : le numéro n'est pas transmis, on le demande
      await this.prisma.phoneChallenge.update({ where: { id: c.id }, data: { senderId: sender.senderId } });
      await this.whatsapp.askContact(sender.senderId, this.i18n.t('whatsapp.shareContact', c.locale as Lang));
    }
    return true;
  }

  /** Bouton « partager mon numéro » : true si une épreuve l'attendait. */
  async onContact(sender: Sender, shared: string): Promise<boolean> {
    if (!sender.senderId || !shared) return false;
    const c = await this.prisma.phoneChallenge.findFirst({
      where: { senderId: sender.senderId, verifiedAt: null, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!c) return false;
    await this.check(c, sender, shared);
    return true;
  }

  // ---------------------------------------------------------------- interne
  /** Compare le numéro vu par WhatsApp au numéro saisi, puis répond. */
  private async check(c: PhoneChallenge, sender: Sender, seen: string): Promise<void> {
    const lang = c.locale as Lang;
    const support = String(await this.settings.get('platform.supportEmail'));
    if (!sameWhatsappNumber(c.phone, seen)) {
      if (c.mismatchPhone === `+${seen}`) return;
      await this.prisma.phoneChallenge.update({ where: { id: c.id }, data: { mismatchPhone: `+${seen}` } });
      await this.whatsapp.reply(sender, this.i18n.t('whatsapp.wrongNumber', lang, { phone: maskPhone(c.phone) }));
      return;
    }
    if (c.purpose === 'SIGNUP' && (await this.taken(c.phone))) {
      await this.whatsapp.reply(sender, this.i18n.t('whatsapp.taken', lang, { support }));
      return;
    }
    await this.markVerified(c, c.phone);
    await this.whatsapp.reply(sender, this.i18n.t(c.purpose === 'RESET' ? 'whatsapp.resetVerified' : 'whatsapp.signupVerified', lang, { support }));
  }

  private async markVerified(c: PhoneChallenge, phone: string): Promise<void> {
    await this.prisma.phoneChallenge.update({ where: { id: c.id }, data: { phone, verifiedAt: new Date(), mismatchPhone: null } });
    this.logger.log(`Numéro prouvé par WhatsApp (${c.purpose === 'RESET' ? 'nouveau code secret' : 'création de compte'})`);
  }

  /** Numéro déjà confirmé sur un compte vivant. */
  private async taken(phone: string): Promise<boolean> {
    const u = await this.prisma.user.findUnique({ where: { phone }, select: { phoneVerifiedAt: true, status: true } });
    return Boolean(u?.phoneVerifiedAt && u.status !== 'DELETED');
  }

  private async find(id: string): Promise<PhoneChallenge> {
    const c = await this.prisma.phoneChallenge.findUnique({ where: { id } });
    if (!c) throw E.notFound();
    return c;
  }
}
