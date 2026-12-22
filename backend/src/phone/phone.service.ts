import { randomInt } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpPurpose, PhoneVerification } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AccessControlService } from '../auth/access-control.service';
import { OtpService } from '../auth/otp.service';
import { E } from '../common/errors';
import type { Lang } from '../common/types';
import { hashToken } from '../common/utils/crypto.util';
import { maskPhone, normalizePhone, phoneMatchesCountry, sameWhatsappNumber } from '../common/utils/text.util';
import { I18nService } from '../i18n/i18n.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import type { StartPhoneVerificationDto } from './dto';
import { PhoneChallengeService, type Sender } from './phone-challenge.service';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I
const CODE_IN_MESSAGE = /\bARD[-\s]?([A-HJ-NP-Z2-9]{6})\b/i;
const HOUR = 3_600_000;
/** Envois payants par compte et par numéro sur 24 h : protège la facture. */
const PAID_PER_DAY = 5;

@Injectable()
export class PhoneService {
  private readonly logger = new Logger(PhoneService.name);
  private readonly pepper: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly otp: OtpService,
    private readonly whatsapp: WhatsappService,
    private readonly settings: SettingsService,
    private readonly access: AccessControlService,
    private readonly audit: AuditService,
    private readonly i18n: I18nService,
    private readonly challenges: PhoneChallengeService,
    config: ConfigService,
  ) {
    this.pepper = config.get<string>('tokenPepper') ?? '';
  }

  // ---------------------------------------------------------------- application
  async start(userId: string, dto: StartPhoneVerificationDto) {
    const mode = await this.whatsapp.mode();
    if (this.whatsapp.missing(mode).length) throw E.unavailable('errors.auth.phoneVerificationUnavailable');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { country: true } });

    let phone: string;
    let countryCode: string | null = null;
    const wanted = dto.countryCode?.toUpperCase();
    if (wanted && user.countryCode && wanted !== user.countryCode) {
      phone = (await this.users.prepareCountryChange(userId, wanted, dto.phone)).phone;
      countryCode = wanted;
    } else {
      if (!user.country) throw E.badRequest('errors.auth.countryRequired');
      phone = normalizePhone(dto.phone, user.country.dialCode);
      if (!phoneMatchesCountry(phone, user.country)) throw E.badRequest('errors.auth.phoneCountry', { dialCode: user.country.dialCode });
      if (await this.verifiedHolder(phone, userId)) throw E.conflict('errors.auth.phoneTaken');
      if (user.phone === phone && user.phoneVerifiedAt) return { status: 'verified' as const, phone, user: await this.users.me(userId) };
    }

    await this.prisma.phoneVerification.deleteMany({ where: { userId, createdAt: { lt: new Date(Date.now() - 24 * HOUR) } } });
    const lastHour = await this.prisma.phoneVerification.count({ where: { userId, createdAt: { gt: new Date(Date.now() - HOUR) } } });
    if (lastHour >= 10) throw E.tooMany();

    const base = { userId, phone, countryCode, channel: mode };
    if (mode === 'business_sends') {
      const sent = await this.prisma.phoneVerification.count({
        where: { channel: mode, createdAt: { gt: new Date(Date.now() - 24 * HOUR) }, OR: [{ userId }, { phone }] },
      });
      if (sent >= PAID_PER_DAY) throw E.tooMany();
      const { code, ttlMinutes } = await this.otp.issue(phone, OtpPurpose.PHONE_VERIFICATION, userId);
      if (!(await this.whatsapp.sendCode(phone, code, user.locale))) {
        await this.otp.cancel(phone, OtpPurpose.PHONE_VERIFICATION);
        throw E.unavailable('errors.auth.whatsappSendFailed');
      }
      const v = await this.prisma.phoneVerification.create({ data: { ...base, codeHash: '', expiresAt: new Date(Date.now() + ttlMinutes * 60_000) } });
      return { status: 'waiting' as const, id: v.id, mode, phone, countryCode, expiresAt: v.expiresAt, resendSeconds: await this.settings.number('auth.otpResendSeconds') };
    }

    const code = `ARD-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
    const minutes = Math.max(15, await this.settings.number('auth.otpTtlMinutes'));
    const v = await this.prisma.phoneVerification.create({
      data: { ...base, codeHash: hashToken(code, this.pepper), expiresAt: new Date(Date.now() + minutes * 60_000) },
    });
    const message = this.i18n.t('whatsapp.prefill', user.locale as Lang, { code });
    return {
      status: 'waiting' as const,
      id: v.id,
      mode,
      phone,
      countryCode,
      expiresAt: v.expiresAt,
      code,
      message,
      businessNumber: `+${this.whatsapp.businessNumber}`,
      link: `https://wa.me/${this.whatsapp.businessNumber}?text=${encodeURIComponent(message)}`,
    };
  }

  /** Suivi par l'application pendant que l'utilisateur est sur WhatsApp. */
  async status(userId: string, id: string) {
    const v = await this.own(userId, id);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { phone: true, phoneVerifiedAt: true, countryCode: true } });
    const done = v.verifiedAt || (user.phoneVerifiedAt && user.phone === v.phone && (!v.countryCode || v.countryCode === user.countryCode));
    if (done) return { status: 'verified' as const, user: await this.users.me(userId) };
    if (v.expiresAt < new Date()) return { status: 'expired' as const };
    if (await this.verifiedHolder(v.phone, userId)) return { status: 'taken' as const };
    return { status: 'waiting' as const, mismatchPhone: v.mismatchPhone, needsContact: Boolean(v.senderId) };
  }

  /** Mode payant : l'utilisateur saisit le code reçu. */
  async confirm(userId: string, id: string, code: string) {
    const v = await this.own(userId, id);
    if (v.channel !== 'business_sends' || v.verifiedAt) throw E.badRequest('errors.auth.invalidCode');
    if (v.expiresAt < new Date()) throw E.badRequest('errors.auth.codeExpired');
    await this.otp.verify(v.phone, OtpPurpose.PHONE_VERIFICATION, code);
    await this.complete(v, v.phone);
    return { status: 'verified' as const, user: await this.users.me(userId) };
  }

  /** « J'ai écrit depuis un autre numéro » : WhatsApp l'a prouvé, on peut le prendre à la place. */
  async useSenderNumber(userId: string, id: string) {
    const v = await this.own(userId, id);
    if (!v.mismatchPhone || v.verifiedAt) throw E.badRequest('errors.auth.invalidCode');
    if (v.expiresAt < new Date()) throw E.badRequest('errors.auth.codeExpired');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { countryCode: true } });
    const country = await this.prisma.country.findUniqueOrThrow({ where: { code: v.countryCode ?? user.countryCode ?? '' } });
    if (!phoneMatchesCountry(v.mismatchPhone, country)) throw E.badRequest('errors.auth.phoneCountry', { dialCode: country.dialCode });
    await this.complete(v, v.mismatchPhone);
    return { status: 'verified' as const, user: await this.users.me(userId) };
  }

  // ---------------------------------------------------------------- messages reçus de WhatsApp
  /** Corps du webhook (signature déjà contrôlée). */
  async receive(body: WebhookBody): Promise<void> {
    for (const change of (body.entry ?? []).flatMap((e) => e.changes ?? [])) {
      const value = change.value;
      if (change.field !== 'messages' || value?.metadata?.phone_number_id !== this.whatsapp.phoneNumberId) continue;
      for (const msg of value.messages ?? []) {
        const contact = value.contacts?.find((c) => (msg.from && c.wa_id === msg.from) || (msg.from_user_id && c.user_id === msg.from_user_id)) ?? value.contacts?.[0];
        const sender: Sender = { phone: (msg.from ?? contact?.wa_id)?.replace(/\D/g, '') || undefined, senderId: msg.from_user_id ?? contact?.user_id };
        if (msg.type === 'text') await this.onText(sender, msg.text?.body ?? '');
        // seul le bouton « partager mon numéro » prouve quelque chose : une fiche contact transférée, non
        else if (msg.type === 'contacts' && msg.origin === 'contact_request') {
          const shared = msg.contacts?.[0]?.phones?.[0];
          await this.onContact(sender, (shared?.wa_id ?? shared?.phone ?? '').replace(/\D/g, ''));
        }
      }
    }
  }

  private async onText(sender: Sender, text: string): Promise<void> {
    const match = CODE_IN_MESSAGE.exec(text);
    if (!match) return; // message ordinaire : on ne répond pas à la place du support
    const v = await this.prisma.phoneVerification.findFirst({
      where: { codeHash: hashToken(`ARD-${match[1].toUpperCase()}`, this.pepper), channel: 'user_sends' },
    });
    if (v?.verifiedAt) return; // message rejoué par WhatsApp
    // pas un compte existant : peut-être quelqu'un qui crée son compte ou refait son code secret avec ce numéro
    if (!v && (await this.challenges.onCode(sender, `ARD-${match[1].toUpperCase()}`))) return;
    if (!v || v.expiresAt < new Date()) {
      await this.whatsapp.reply(sender, this.i18n.t('whatsapp.expired'));
      return;
    }
    if (sender.phone) return this.check(v, sender, sender.phone);
    // compte WhatsApp avec nom d'utilisateur : le numéro n'est pas transmis, on le demande
    if (sender.senderId) {
      await this.prisma.phoneVerification.update({ where: { id: v.id }, data: { senderId: sender.senderId } });
      await this.whatsapp.askContact(sender.senderId, this.i18n.t('whatsapp.shareContact', await this.lang(v.userId)));
    }
  }

  private async onContact(sender: Sender, shared: string): Promise<void> {
    if (!sender.senderId || !shared) return;
    const v = await this.prisma.phoneVerification.findFirst({
      where: { senderId: sender.senderId, verifiedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (v) await this.check(v, sender, shared);
    else await this.challenges.onContact(sender, shared);
  }

  /** Compare le numéro vu par WhatsApp au numéro saisi, puis répond. */
  private async check(v: PhoneVerification, sender: Sender, seen: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: v.userId }, select: { displayName: true, locale: true } });
    const lang = user.locale as Lang;
    const support = String(await this.settings.get('platform.supportEmail'));
    if (!sameWhatsappNumber(v.phone, seen)) {
      if (v.mismatchPhone === `+${seen}`) return;
      await this.prisma.phoneVerification.update({ where: { id: v.id }, data: { mismatchPhone: `+${seen}` } });
      await this.whatsapp.reply(sender, this.i18n.t('whatsapp.wrongNumber', lang, { phone: maskPhone(v.phone) }));
      return;
    }
    if (await this.verifiedHolder(v.phone, v.userId)) {
      await this.whatsapp.reply(sender, this.i18n.t('whatsapp.taken', lang, { support }));
      return;
    }
    await this.complete(v, v.phone);
    await this.whatsapp.reply(sender, this.i18n.t('whatsapp.verified', lang, { name: user.displayName, support }));
  }

  // ---------------------------------------------------------------- commun
  /** Le numéro est prouvé : on l'attribue au compte (et on applique le déménagement en attente). */
  private async complete(v: PhoneVerification, phone: string): Promise<void> {
    const holder = await this.prisma.user.findFirst({ where: { phone, NOT: { id: v.userId } }, select: { id: true, phoneVerifiedAt: true } });
    if (holder?.phoneVerifiedAt) throw E.conflict('errors.auth.phoneTaken');
    // saisi ailleurs sans preuve : le propriétaire réel le récupère
    if (holder) await this.prisma.user.update({ where: { id: holder.id }, data: { phone: null } });
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: v.userId }, select: { countryCode: true } });
    if (v.countryCode && v.countryCode !== user.countryCode) await this.users.applyCountry(v.userId, v.countryCode, phone, true);
    else await this.prisma.user.update({ where: { id: v.userId }, data: { phone, phoneVerifiedAt: new Date() } });
    await this.prisma.phoneVerification.update({ where: { id: v.id }, data: { verifiedAt: new Date() } });
    this.access.invalidate(v.userId);
    await this.audit.log({ actorId: v.userId, action: 'account.phone.verified', entityType: 'User', entityId: v.userId, metadata: { channel: v.channel } });
    this.logger.log(`Numéro vérifié par WhatsApp (compte ${v.userId})`);
  }

  private verifiedHolder(phone: string, userId: string) {
    return this.prisma.user.findFirst({ where: { phone, phoneVerifiedAt: { not: null }, NOT: { id: userId } }, select: { id: true } });
  }

  private async own(userId: string, id: string): Promise<PhoneVerification> {
    const v = await this.prisma.phoneVerification.findFirst({ where: { id, userId } });
    if (!v) throw E.notFound();
    return v;
  }

  private async lang(userId: string): Promise<Lang> {
    return (await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { locale: true } })).locale as Lang;
  }
}

/** Partie utile du webhook « messages » de l'API WhatsApp Cloud. */
export interface WebhookBody {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id?: string; user_id?: string }[];
        messages?: {
          type?: string;
          origin?: string;
          from?: string;
          from_user_id?: string;
          text?: { body?: string };
          contacts?: { phones?: { wa_id?: string; phone?: string }[] }[];
        }[];
      };
    }[];
  }[];
}
