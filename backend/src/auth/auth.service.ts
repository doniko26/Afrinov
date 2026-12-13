import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountType, Locale, OtpPurpose, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { OAuth2Client } from 'google-auth-library';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { MailService } from '../mail/mail.service';
import { SmsService } from '../sms/sms.service';
import { I18nService } from '../i18n/i18n.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { normalizeEmail, normalizePhone } from '../common/utils/text.util';
import type { Lang } from '../common/types';
import { toPrivateUser } from '../users/user.mapper';
import { PacksService } from '../packs/packs.service';
import { AccessControlService } from './access-control.service';
import { OtpService } from './otp.service';
import { SessionMeta, TokenService } from './token.service';
import { ChangePasswordDto, GoogleLoginDto, LoginDto, RegisterDto, ResetPasswordDto } from './dto/auth.dto';

const ARGON_OPTS: argon2.Options = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly google: OAuth2Client;
  private readonly googleClientIds: string[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly otp: OtpService,
    private readonly settings: SettingsService,
    private readonly mail: MailService,
    private readonly sms: SmsService,
    private readonly i18n: I18nService,
    private readonly audit: AuditService,
    private readonly access: AccessControlService,
    private readonly packs: PacksService,
    config: ConfigService,
  ) {
    this.googleClientIds = config.get<string[]>('google.clientIds') ?? [];
    this.google = new OAuth2Client();
  }

  /** Étape 1 (comme Leboncoin) : l'e-mail existe-t-il ? → écran connexion ou inscription. */
  async checkEmail(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(email) },
      select: { passwordHash: true, googleId: true, status: true },
    });
    return {
      exists: Boolean(user && user.status !== UserStatus.DELETED),
      methods: user ? [...(user.passwordHash ? ['password'] : []), ...(user.googleId ? ['google'] : [])] : [],
    };
  }

  async register(dto: RegisterDto, meta: SessionMeta, lang: Lang) {
    const email = normalizeEmail(dto.email);
    if (await this.prisma.user.findUnique({ where: { email } })) throw E.conflict('errors.auth.emailTaken');

    let countryCode: string | undefined;
    let phone: string | undefined;
    let currency: string | undefined;
    if (dto.countryCode) {
      const country = await this.prisma.country.findUnique({ where: { code: dto.countryCode.toUpperCase() } });
      if (!country) throw E.badRequest('errors.geo.countryNotFound');
      if (!this.packs.allows(await this.packs.get(country.code), 'residence')) throw E.badRequest('errors.pack.residenceClosed');
      countryCode = country.code;
      currency = country.currencyCode;
      if (dto.phone) phone = normalizePhone(dto.phone, country.dialCode);
    } else if (dto.phone) {
      phone = normalizePhone(dto.phone);
    }
    if (phone && (await this.prisma.user.findUnique({ where: { phone } }))) throw E.conflict('errors.auth.phoneTaken');

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash: await argon2.hash(dto.password, ARGON_OPTS),
        displayName: dto.displayName.trim(),
        accountType: dto.accountType ?? AccountType.PERSONAL,
        countryCode,
        phone,
        preferredCurrencyCode: currency,
        locale: dto.locale ?? (lang as Locale),
        status: UserStatus.PENDING_VERIFICATION,
      },
      include: { roles: { include: { role: true } }, shop: true },
    });
    // le compte est créé même si l'envoi échoue ; l'appli le dit et propose de renvoyer
    const emailSent = await this.sendEmailCode(user.id, user.email, OtpPurpose.EMAIL_VERIFICATION, user.locale as Lang)
      .then(() => true)
      .catch((e: Error) => {
        this.logger.warn(`Code non envoyé à l'inscription : ${e.message}`);
        return false;
      });
    await this.audit.log({ actorId: user.id, action: 'auth.register', entityType: 'User', entityId: user.id, ip: meta.ip });
    const tokens = await this.tokens.issue(user, meta);
    return { user: toPrivateUser(user), tokens, emailSent };
  }

  async login(dto: LoginDto, meta: SessionMeta) {
    const email = normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { roles: { include: { role: true } }, shop: true },
    });
    if (!user || !user.passwordHash || user.status === UserStatus.DELETED) {
      await argon2.hash(dto.password, ARGON_OPTS); // temps constant : ne révèle pas l'existence du compte
      throw E.unauthorized('errors.auth.invalidCredentials');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw E.forbidden('errors.auth.accountLocked', {
        minutes: Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000),
      });
    }
    const ok = await argon2.verify(user.passwordHash, dto.password);
    if (!ok) {
      const max = await this.settings.number('auth.maxFailedLogins');
      const lockMinutes = await this.settings.number('auth.lockMinutes');
      const failed = user.failedLoginCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data:
          failed >= max
            ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + lockMinutes * 60_000) }
            : { failedLoginCount: failed },
      });
      throw E.unauthorized('errors.auth.invalidCredentials');
    }
    this.assertCanSignIn(user.status, user.suspendedUntil);
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
      include: { roles: { include: { role: true } }, shop: true },
    });
    await this.audit.log({ actorId: user.id, action: 'auth.login', entityType: 'User', entityId: user.id, ip: meta.ip, userAgent: meta.userAgent });
    return { user: toPrivateUser(updated), tokens: await this.tokens.issue(updated, meta) };
  }

  async loginWithGoogle(dto: GoogleLoginDto, meta: SessionMeta, lang: Lang) {
    if (!this.googleClientIds.length) throw E.badRequest('errors.auth.googleNotConfigured');
    let payload;
    try {
      const ticket = await this.google.verifyIdToken({ idToken: dto.idToken, audience: this.googleClientIds });
      payload = ticket.getPayload();
    } catch {
      throw E.unauthorized('errors.auth.googleInvalid');
    }
    if (!payload?.email || !payload.sub || !payload.email_verified) throw E.unauthorized('errors.auth.googleInvalid');

    const email = normalizeEmail(payload.email);
    let user = await this.prisma.user.findFirst({
      where: { OR: [{ googleId: payload.sub }, { email }] },
      include: { roles: { include: { role: true } }, shop: true },
    });
    if (user) {
      if (user.status === UserStatus.DELETED) throw E.unauthorized('errors.auth.invalidCredentials');
      this.assertCanSignIn(user.status, user.suspendedUntil);
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: user.googleId ?? payload.sub,
          emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
          status: user.status === UserStatus.PENDING_VERIFICATION ? UserStatus.ACTIVE : user.status,
          avatarUrl: user.avatarUrl ?? payload.picture,
          lastLoginAt: new Date(),
        },
        include: { roles: { include: { role: true } }, shop: true },
      });
    } else {
      const country = dto.countryCode
        ? await this.prisma.country.findUnique({ where: { code: dto.countryCode.toUpperCase() } })
        : null;
      if (country && !this.packs.allows(await this.packs.get(country.code), 'residence')) throw E.badRequest('errors.pack.residenceClosed');
      user = await this.prisma.user.create({
        data: {
          email,
          googleId: payload.sub,
          emailVerifiedAt: new Date(),
          status: UserStatus.ACTIVE,
          displayName: (payload.given_name ?? payload.name ?? email.split('@')[0]).slice(0, 40),
          firstName: payload.given_name,
          lastName: payload.family_name,
          avatarUrl: payload.picture,
          locale: dto.locale ?? (lang as Locale),
          countryCode: country?.code,
          preferredCurrencyCode: country?.currencyCode,
          lastLoginAt: new Date(),
        },
        include: { roles: { include: { role: true } }, shop: true },
      });
      await this.audit.log({ actorId: user.id, action: 'auth.register.google', entityType: 'User', entityId: user.id, ip: meta.ip });
    }
    this.access.invalidate(user.id);
    return { user: toPrivateUser(user), tokens: await this.tokens.issue(user, meta) };
  }

  async refresh(refreshToken: string, meta: SessionMeta) {
    const { tokens } = await this.tokens.rotate(refreshToken, meta);
    return tokens;
  }

  async logout(refreshToken: string | undefined, userId: string, family?: string) {
    if (refreshToken) await this.tokens.revoke(refreshToken);
    else if (family) await this.tokens.revokeFamily(userId, family);
    return { success: true };
  }

  async logoutAll(userId: string) {
    await this.tokens.revokeAll(userId);
    return { success: true };
  }

  // ---------------------------------------------------------------- e-mail
  async resendEmailVerification(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) return { alreadyVerified: true };
    await this.sendEmailCode(user.id, user.email, OtpPurpose.EMAIL_VERIFICATION, user.locale as Lang);
    return { sent: true };
  }

  async verifyEmail(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) return { verified: true };
    await this.otp.verify(user.email, OtpPurpose.EMAIL_VERIFICATION, code);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        emailVerifiedAt: new Date(),
        status: user.status === UserStatus.PENDING_VERIFICATION ? UserStatus.ACTIVE : user.status,
      },
    });
    this.access.invalidate(userId);
    return { verified: true };
  }

  /** Réponse identique que le compte existe ou non (pas d'énumération des e-mails). */
  async forgotPassword(email: string) {
    // vérifié avant de chercher le compte : la réponse ne révèle pas si l'adresse existe
    if (!(await this.mail.status()).ready) throw E.unavailable('errors.mail.unavailable');
    const user = await this.prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
    if (user && user.status !== UserStatus.DELETED && user.status !== UserStatus.BANNED) {
      await this.sendEmailCode(user.id, user.email, OtpPurpose.PASSWORD_RESET, user.locale as Lang).catch(() => undefined);
    }
    return { sent: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const email = normalizeEmail(dto.email);
    await this.otp.verify(email, OtpPurpose.PASSWORD_RESET, dto.code);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw E.badRequest('errors.auth.invalidCode');
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await argon2.hash(dto.password, ARGON_OPTS),
        failedLoginCount: 0,
        lockedUntil: null,
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(), // le code reçu par e-mail prouve la possession
        status: user.status === UserStatus.PENDING_VERIFICATION ? UserStatus.ACTIVE : user.status,
      },
    });
    await this.tokens.revokeAll(user.id);
    this.access.invalidate(user.id);
    await this.audit.log({ actorId: user.id, action: 'auth.password.reset', entityType: 'User', entityId: user.id });
    return { success: true };
  }

  async changePassword(userId: string, dto: ChangePasswordDto, currentFamily?: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash) {
      if (!dto.currentPassword || !(await argon2.verify(user.passwordHash, dto.currentPassword))) {
        throw E.badRequest('errors.auth.wrongPassword');
      }
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await argon2.hash(dto.newPassword, ARGON_OPTS) },
    });
    // déconnecte les autres appareils, garde la session courante
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(currentFamily ? { NOT: { family: currentFamily } } : {}) },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({ actorId: userId, action: 'auth.password.change', entityType: 'User', entityId: userId });
    return { success: true };
  }

  // ---------------------------------------------------------------- téléphone
  async sendPhoneCode(userId: string, rawPhone: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { country: true } });
    const phone = normalizePhone(rawPhone, user.country?.dialCode);
    const taken = await this.prisma.user.findFirst({ where: { phone, NOT: { id: userId } } });
    if (taken) throw E.conflict('errors.auth.phoneTaken');
    const { code } = await this.otp.issue(phone, OtpPurpose.PHONE_VERIFICATION, userId);
    await this.sms.send(phone, this.i18n.t('sms.verifyPhone', user.locale as Lang, { code }));
    return { sent: true, phone };
  }

  async verifyPhone(userId: string, rawPhone: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { country: true } });
    const phone = normalizePhone(rawPhone, user.country?.dialCode);
    await this.otp.verify(phone, OtpPurpose.PHONE_VERIFICATION, code);
    await this.prisma.user.update({ where: { id: userId }, data: { phone, phoneVerifiedAt: new Date() } });
    return { verified: true, phone };
  }

  sessions(userId: string, family?: string) {
    return this.tokens.activeSessions(userId, family);
  }

  /** Déconnecte tous les autres appareils, garde la session courante. */
  async revokeOtherSessions(userId: string, currentFamily?: string) {
    const res = await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(currentFamily ? { NOT: { family: currentFamily } } : {}) },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({ actorId: userId, action: 'auth.sessions.revoke_others', entityType: 'User', entityId: userId, metadata: { count: res.count } });
    return { success: true, revoked: res.count };
  }

  async revokeSession(userId: string, sessionId: string) {
    const s = await this.prisma.session.findFirst({ where: { id: sessionId, userId } });
    if (!s) throw E.notFound();
    await this.tokens.revokeFamily(userId, s.family);
    return { success: true };
  }

  // ---------------------------------------------------------------- helpers
  private assertCanSignIn(status: UserStatus, suspendedUntil: Date | null): void {
    if (status === UserStatus.BANNED) throw E.forbidden('errors.auth.accountBanned');
    if (status === UserStatus.SUSPENDED && (!suspendedUntil || suspendedUntil > new Date())) {
      throw E.forbidden('errors.auth.accountSuspended');
    }
  }

  private async sendEmailCode(userId: string, email: string, purpose: OtpPurpose, lang: Lang): Promise<void> {
    const { code, ttlMinutes } = await this.otp.issue(email, purpose, userId);
    const template = purpose === OtpPurpose.PASSWORD_RESET ? 'resetPassword' : 'verifyEmail';
    const result = await this.mail.sendTemplate(email, lang, template, { code, minutes: ttlMinutes });
    if (!result.ok) {
      await this.otp.cancel(email, purpose);
      throw E.unavailable('errors.mail.unavailable');
    }
  }
}
