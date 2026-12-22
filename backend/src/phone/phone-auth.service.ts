import { Injectable, Logger } from '@nestjs/common';
import { AccountType, Locale, OtpPurpose, Prisma, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { AccessControlService } from '../auth/access-control.service';
import { AuthService } from '../auth/auth.service';
import { OtpService } from '../auth/otp.service';
import { TokenService, type SessionMeta } from '../auth/token.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import type { Lang } from '../common/types';
import { PIN_REGEX, isPlaceholderEmail, isWeakPin, placeholderEmail, realEmail } from '../common/utils/pin.util';
import { normalizeEmail } from '../common/utils/text.util';
import { MailService } from '../mail/mail.service';
import { PacksService } from '../packs/packs.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { UsersService } from '../users/users.service';
import type { AddEmailDto, ConfirmEmailDto, PhoneCheckDto, PhonePinLoginDto, PhoneRegisterDto, PhoneResetDto, SetPinDto } from './phone-auth.dto';
import { PhoneChallengeService } from './phone-challenge.service';

/** Mêmes paramètres que les mots de passe : un code secret court a surtout besoin du verrouillage, pas de temps de calcul. */
const ARGON_OPTS: argon2.Options = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const EMAIL_CODES_PER_HOUR = 10;

/**
 * Connexion par numéro de téléphone + code secret à 6 chiffres.
 * Le numéro est prouvé par WhatsApp (PhoneChallengeService) ; le code secret se choisit à la création du compte et se
 * redéfinit en prouvant de nouveau le numéro. L'e-mail reste une façon de se connecter, ajoutée si la personne le souhaite.
 */
@Injectable()
export class PhoneAuthService {
  private readonly logger = new Logger(PhoneAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly challenges: PhoneChallengeService,
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly access: AccessControlService,
    private readonly audit: AuditService,
    private readonly packs: PacksService,
    private readonly otp: OtpService,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
    private readonly users: UsersService,
  ) {}

  /** Étape 1 de l'écran : ce numéro a-t-il un compte, et un code secret ? */
  async check(dto: PhoneCheckDto) {
    const { phone } = await this.challenges.resolve(dto.countryCode, dto.phone);
    const user = await this.prisma.user.findUnique({ where: { phone }, select: { status: true, phoneVerifiedAt: true, pinHash: true } });
    const exists = Boolean(user && user.phoneVerifiedAt && user.status !== UserStatus.DELETED);
    return { exists, hasPin: exists && Boolean(user!.pinHash), phone };
  }

  /** Crée le compte : le numéro vient d'être prouvé, la personne choisit son code secret. */
  async register(dto: PhoneRegisterDto, meta: SessionMeta, lang: Lang) {
    this.assertPin(dto.pin);
    const c = await this.challenges.requireProof(dto.challengeId, 'SIGNUP');
    const country = await this.prisma.country.findUnique({ where: { code: c.countryCode } });
    if (!country) throw E.badRequest('errors.geo.countryNotFound');
    if (!this.packs.allows(await this.packs.get(country.code), 'residence')) throw E.badRequest('errors.pack.residenceClosed');

    const holder = await this.prisma.user.findUnique({ where: { phone: c.phone }, select: { id: true, phoneVerifiedAt: true, status: true } });
    if (holder?.phoneVerifiedAt && holder.status !== UserStatus.DELETED) throw E.conflict('errors.auth.phoneTaken');
    await this.challenges.consume(c.id);
    // numéro saisi ailleurs sans preuve : son vrai propriétaire le récupère
    if (holder) await this.prisma.user.update({ where: { id: holder.id }, data: { phone: null } });

    let userId: string;
    try {
      const user = await this.prisma.user.create({
        data: {
          email: placeholderEmail(c.phone),
          phone: c.phone,
          phoneVerifiedAt: new Date(),
          pinHash: await argon2.hash(dto.pin, ARGON_OPTS),
          displayName: dto.displayName.trim(),
          accountType: dto.accountType ?? AccountType.PERSONAL,
          countryCode: country.code,
          preferredCurrencyCode: country.currencyCode,
          locale: (dto.locale ?? c.locale ?? lang) as Locale,
          status: UserStatus.ACTIVE,
        },
      });
      userId = user.id;
    } catch (e) {
      if ((e as Prisma.PrismaClientKnownRequestError).code === 'P2002') throw E.conflict('errors.auth.phoneTaken');
      throw e;
    }
    await this.audit.log({ actorId: userId, action: 'auth.register.phone', entityType: 'User', entityId: userId, ip: meta.ip });
    this.access.invalidate(userId);
    return { ...(await this.auth.openSession(userId, meta, null)), isNew: true };
  }

  /** Connexion : numéro + code secret, avec le même verrouillage que le mot de passe. */
  async login(dto: PhonePinLoginDto, meta: SessionMeta) {
    const { phone } = await this.challenges.resolve(dto.countryCode, dto.phone);
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user || !user.pinHash || !user.phoneVerifiedAt || user.status === UserStatus.DELETED) {
      await argon2.hash(dto.pin || '000000', ARGON_OPTS); // temps constant : ne révèle pas l'existence du compte
      throw E.unauthorized('errors.auth.invalidPin');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw E.forbidden('errors.auth.accountLocked', { minutes: Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000) });
    }
    if (!PIN_REGEX.test(dto.pin) || !(await argon2.verify(user.pinHash, dto.pin))) {
      await this.auth.recordFailedLogin(user.id, user.failedLoginCount);
      throw E.unauthorized('errors.auth.invalidPin');
    }
    this.auth.assertCanSignIn(user.status, user.suspendedUntil);
    return this.auth.openSession(user.id, meta, null);
  }

  /** Nouveau code secret après preuve du numéro par WhatsApp (oubli, ou premier code d'un compte créé avec l'e-mail). */
  async reset(dto: PhoneResetDto, meta: SessionMeta) {
    this.assertPin(dto.pin);
    const c = await this.challenges.requireProof(dto.challengeId, 'RESET');
    const user = await this.prisma.user.findUnique({ where: { phone: c.phone } });
    if (!user || !user.phoneVerifiedAt || user.status === UserStatus.DELETED) throw E.notFound('errors.auth.accountNotFound');
    this.auth.assertCanSignIn(user.status, user.suspendedUntil);
    await this.challenges.consume(c.id);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { pinHash: await argon2.hash(dto.pin, ARGON_OPTS), failedLoginCount: 0, lockedUntil: null },
    });
    await this.tokens.revokeAll(user.id); // l'ancien code est peut-être connu de quelqu'un : tous les appareils sont déconnectés
    this.access.invalidate(user.id);
    await this.audit.log({ actorId: user.id, action: 'auth.pin.reset', entityType: 'User', entityId: user.id, ip: meta.ip });
    return this.auth.openSession(user.id, meta, null);
  }

  /** Depuis le profil : définir ou changer son code secret (numéro déjà vérifié). */
  async setPin(userId: string, dto: SetPinDto, currentFamily?: string) {
    this.assertPin(dto.pin);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.phone || !user.phoneVerifiedAt) throw E.badRequest('errors.auth.phoneNotVerified');
    if (user.pinHash) {
      if (user.lockedUntil && user.lockedUntil > new Date()) {
        throw E.forbidden('errors.auth.accountLocked', { minutes: Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000) });
      }
      if (!dto.currentPin || !PIN_REGEX.test(dto.currentPin) || !(await argon2.verify(user.pinHash, dto.currentPin))) {
        await this.auth.recordFailedLogin(user.id, user.failedLoginCount);
        throw E.badRequest('errors.auth.wrongPin');
      }
    }
    await this.prisma.user.update({ where: { id: userId }, data: { pinHash: await argon2.hash(dto.pin, ARGON_OPTS), failedLoginCount: 0, lockedUntil: null } });
    // déconnecte les autres appareils, garde la session courante
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(currentFamily ? { NOT: { family: currentFamily } } : {}) },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({ actorId: userId, action: user.pinHash ? 'auth.pin.change' : 'auth.pin.set', entityType: 'User', entityId: userId });
    return { success: true, user: await this.users.me(userId) };
  }

  // ---------------------------------------------------------------- e-mail facultatif
  /** Un compte créé avec le seul numéro ajoute une adresse : un code est envoyé pour la confirmer. */
  async addEmail(userId: string, dto: AddEmailDto, lang: Lang) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (realEmail(user.email)) throw E.badRequest('errors.auth.emailAlready');
    const email = normalizeEmail(dto.email);
    if (isPlaceholderEmail(email) || email.endsWith('.invalid')) throw E.badRequest('errors.auth.emailInvalid');
    const other = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (other && other.id !== userId) throw E.conflict('errors.auth.emailTaken');
    if (!(await this.mail.status()).ready) throw E.unavailable('errors.mail.unavailable');

    const sent = await this.prisma.otpCode.count({ where: { target: email, purpose: OtpPurpose.EMAIL_VERIFICATION, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
    if (sent >= EMAIL_CODES_PER_HOUR) throw E.tooMany('errors.auth.loginCodeLimit');
    const { code, ttlMinutes } = await this.otp.issue(email, OtpPurpose.EMAIL_VERIFICATION, userId);
    const result = await this.mail.sendTemplate(email, (user.locale ?? lang) as Lang, 'verifyEmail', { code, minutes: ttlMinutes });
    if (!result.ok) {
      await this.otp.cancel(email, OtpPurpose.EMAIL_VERIFICATION);
      throw E.unavailable('errors.mail.unavailable');
    }
    return { sent: true, resendSeconds: await this.settings.number('auth.otpResendSeconds'), ttlMinutes };
  }

  async confirmEmail(userId: string, dto: ConfirmEmailDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (realEmail(user.email)) throw E.badRequest('errors.auth.emailAlready');
    const email = normalizeEmail(dto.email);
    await this.otp.verify(email, OtpPurpose.EMAIL_VERIFICATION, dto.code);
    try {
      await this.prisma.user.update({ where: { id: userId }, data: { email, emailVerifiedAt: new Date() } });
    } catch (e) {
      if ((e as Prisma.PrismaClientKnownRequestError).code === 'P2002') throw E.conflict('errors.auth.emailTaken');
      throw e;
    }
    this.access.invalidate(userId);
    await this.audit.log({ actorId: userId, action: 'auth.email.added', entityType: 'User', entityId: userId });
    this.logger.log(`Adresse e-mail ajoutée à un compte créé avec le numéro (${userId})`);
    return { verified: true, user: await this.users.me(userId) };
  }

  // ---------------------------------------------------------------- interne
  private assertPin(pin: string): void {
    if (!PIN_REGEX.test(pin)) throw E.badRequest('errors.auth.pinInvalid');
    if (isWeakPin(pin)) throw E.badRequest('errors.auth.pinWeak');
  }
}
