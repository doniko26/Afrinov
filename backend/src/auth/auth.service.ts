import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountType, Locale, OtpPurpose, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { OAuth2Client } from 'google-auth-library';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { MailService } from '../mail/mail.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { I18nService } from '../i18n/i18n.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { normalizeEmail, normalizePhone, phoneMatchesCountry } from '../common/utils/text.util';
import type { Lang } from '../common/types';
import { toPrivateUser } from '../users/user.mapper';
import { PacksService } from '../packs/packs.service';
import { AccessControlService } from './access-control.service';
import { OtpService } from './otp.service';
import { SessionMeta, TokenService } from './token.service';
import { AdminLoginDto, ChangePasswordDto, GoogleLoginDto, LoginCodeRequestDto, LoginCodeVerifyDto, LoginDto, RegisterDto, ResetPasswordDto } from './dto/auth.dto';

const ARGON_OPTS: argon2.Options = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
/** Plafonds horaires du code administrateur : un mot de passe volé ne permet ni de le deviner ni d'inonder la boîte. */
const ADMIN_CODES_PER_HOUR = 10;
const ADMIN_TRIES_PER_HOUR = 15;
/** Mêmes plafonds pour la connexion par code e-mail (ouverte à tous : sans eux, on pourrait inonder une boîte ou deviner un code). */
const LOGIN_CODES_PER_HOUR = 10;
const LOGIN_TRIES_PER_HOUR = 15;

const maskEmail = (email: string) => email.replace(/^(.{1,2})[^@]*/, '$1•••');

/** « Chrome · Windows » : suffisant pour reconnaître une connexion qui n'est pas la sienne. */
function deviceLabel(userAgent = ''): string {
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Firefox\//.test(userAgent) ? 'Firefox' : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : '?';
  const os = /Android/.test(userAgent) ? 'Android' : /iPhone|iPad/.test(userAgent) ? 'iOS' : /Windows/.test(userAgent) ? 'Windows' : /Mac OS/.test(userAgent) ? 'macOS' : /Linux/.test(userAgent) ? 'Linux' : '?';
  return `${browser} · ${os}`;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly google: OAuth2Client;
  private readonly googleClientIds: string[];
  private readonly admin2fa: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly otp: OtpService,
    private readonly settings: SettingsService,
    private readonly mail: MailService,
    private readonly whatsapp: WhatsappService,
    private readonly i18n: I18nService,
    private readonly audit: AuditService,
    private readonly access: AccessControlService,
    private readonly packs: PacksService,
    config: ConfigService,
  ) {
    this.googleClientIds = config.get<string[]>('google.clientIds') ?? [];
    this.google = new OAuth2Client();
    this.admin2fa = config.get<boolean>('admin2fa') !== false;
    if (!this.admin2fa) this.logger.warn('ADMIN_2FA=false : les administrateurs se connectent avec leur seul mot de passe.');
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

    // chaque compte est rattaché à un pays et à un numéro de ce pays
    if (!dto.countryCode) throw E.badRequest('errors.auth.countryRequired');
    if (!dto.phone) throw E.badRequest('errors.auth.phoneRequired');
    const country = await this.prisma.country.findUnique({ where: { code: dto.countryCode.toUpperCase() } });
    if (!country) throw E.badRequest('errors.geo.countryNotFound');
    if (!this.packs.allows(await this.packs.get(country.code), 'residence')) throw E.badRequest('errors.pack.residenceClosed');
    const countryCode = country.code;
    const currency = country.currencyCode;
    const phone = normalizePhone(dto.phone, country.dialCode);
    if (!phoneMatchesCountry(phone, country)) throw E.badRequest('errors.auth.phoneCountry', { dialCode: country.dialCode });
    // un numéro saisi ailleurs sans être vérifié ne bloque pas son propriétaire : il le prouvera par WhatsApp
    const holder = await this.prisma.user.findUnique({ where: { phone }, select: { phoneVerifiedAt: true } });
    if (holder && (holder.phoneVerifiedAt || !(await this.whatsapp.required()))) throw E.conflict('errors.auth.phoneTaken');

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash: await argon2.hash(dto.password, ARGON_OPTS),
        displayName: dto.displayName.trim(),
        accountType: dto.accountType ?? AccountType.PERSONAL,
        countryCode,
        phone: holder ? null : phone,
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
    return { user: await this.privateUser(user), tokens, emailSent };
  }

  async login(dto: LoginDto, meta: SessionMeta) {
    const user = await this.checkPassword(dto.email, dto.password);
    return this.openSession(user.id, meta, null);
  }

  /**
   * Connexion à l'administration en deux temps : mot de passe → code envoyé par e-mail → mot de passe + code.
   * Seule la session ouverte ici porte les droits d'administration (voir JwtAuthGuard).
   */
  async adminLogin(dto: AdminLoginDto, meta: SessionMeta) {
    const user = await this.checkPassword(dto.email, dto.password);
    this.access.invalidate(user.id);
    const state = await this.access.get(user.id);
    if (!state || !this.access.isStaff(state)) throw E.forbidden('errors.auth.adminOnly');
    if (!this.admin2fa) return this.openSession(user.id, meta, null);
    if (!dto.code) return this.sendAdminCode(user, meta);

    const tries = await this.prisma.otpCode.aggregate({
      where: { target: user.email, purpose: OtpPurpose.ADMIN_LOGIN, createdAt: { gt: new Date(Date.now() - 3_600_000) } },
      _sum: { attempts: true },
    });
    if ((tries._sum.attempts ?? 0) >= ADMIN_TRIES_PER_HOUR) throw E.tooMany('errors.auth.adminCodeLimit');
    try {
      await this.otp.verify(user.email, OtpPurpose.ADMIN_LOGIN, dto.code);
    } catch (e) {
      await this.audit.log({ actorId: user.id, action: 'auth.admin.code_failed', entityType: 'User', entityId: user.id, ip: meta.ip, userAgent: meta.userAgent });
      throw e;
    }
    // le code reçu prouve aussi la possession de l'adresse
    if (!user.emailVerifiedAt) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: new Date(), status: user.status === UserStatus.PENDING_VERIFICATION ? UserStatus.ACTIVE : user.status },
      });
      this.access.invalidate(user.id);
    }
    return this.openSession(user.id, meta, new Date());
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
    const include = { roles: { include: { role: true } }, shop: true } as const;
    let isNew = false;
    let user =
      (await this.prisma.user.findUnique({ where: { googleId: payload.sub }, include })) ??
      (await this.prisma.user.findUnique({ where: { email }, include }));
    if (user) {
      if (user.status === UserStatus.DELETED) throw E.unauthorized('errors.auth.invalidCredentials');
      this.assertCanSignIn(user.status, user.suspendedUntil);
      // Compte créé avec cet e-mail mais jamais vérifié : rien ne prouve que son créateur en est le propriétaire.
      // Google le prouve maintenant → on retire l'ancien mot de passe, les numéros non vérifiés et les sessions ouvertes.
      const takeover = !user.googleId && !user.emailVerifiedAt;
      if (takeover) await this.tokens.revokeAll(user.id);
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          ...(takeover ? { passwordHash: null, pinHash: null, whatsappNumber: null, ...(user.phoneVerifiedAt ? {} : { phone: null }) } : {}),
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
      isNew = true;
      await this.audit.log({ actorId: user.id, action: 'auth.register.google', entityType: 'User', entityId: user.id, ip: meta.ip });
    }
    this.access.invalidate(user.id);
    return { user: await this.privateUser(user), tokens: await this.tokens.issue(user, meta), isNew };
  }

  /**
   * Connexion sans mot de passe : envoie un code à 6 chiffres à l'adresse. La réponse est la même que le compte
   * existe ou non (pas d'énumération des e-mails) ; un compte banni ou supprimé ne reçoit simplement rien.
   */
  async requestLoginCode(dto: LoginCodeRequestDto, lang: Lang) {
    if (!(await this.mail.status()).ready) throw E.unavailable('errors.mail.unavailable');
    const email = normalizeEmail(dto.email);
    const challenge = {
      sent: true as const,
      resendSeconds: await this.settings.number('auth.otpResendSeconds'),
      ttlMinutes: await this.settings.number('auth.otpTtlMinutes'),
    };
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, status: true, locale: true } });
    if (user && (user.status === UserStatus.DELETED || user.status === UserStatus.BANNED)) return challenge;

    const sent = await this.prisma.otpCode.count({
      where: { target: email, purpose: OtpPurpose.LOGIN, createdAt: { gt: new Date(Date.now() - 3_600_000) } },
    });
    if (sent >= LOGIN_CODES_PER_HOUR) throw E.tooMany('errors.auth.loginCodeLimit');

    let code: string;
    try {
      ({ code } = await this.otp.issue(email, OtpPurpose.LOGIN, user?.id));
    } catch (e) {
      // un code vient de partir : on passe à la saisie avec le temps d'attente restant
      const err = e as { key?: string; params?: { seconds?: number } };
      if (err.key === 'errors.auth.resendTooSoon') return { ...challenge, resendSeconds: Number(err.params?.seconds ?? challenge.resendSeconds) };
      throw e;
    }
    const mailLang = (user?.locale ?? dto.locale ?? lang) as Lang;
    const result = await this.mail.sendTemplate(email, mailLang, 'loginCode', { code, minutes: challenge.ttlMinutes });
    if (!result.ok) {
      await this.otp.cancel(email, OtpPurpose.LOGIN);
      throw E.unavailable('errors.mail.unavailable');
    }
    return challenge;
  }

  /**
   * Vérifie le code : ouvre la session, ou crée le compte si l'adresse est nouvelle (comme avec Google : le pays et le
   * numéro sont demandés juste après). Recevoir le code prouve la possession de l'adresse. Cette session n'ouvre
   * jamais les droits d'administration (réservés à adminLogin).
   */
  async verifyLoginCode(dto: LoginCodeVerifyDto, meta: SessionMeta, lang: Lang) {
    const email = normalizeEmail(dto.email);
    const tries = await this.prisma.otpCode.aggregate({
      where: { target: email, purpose: OtpPurpose.LOGIN, createdAt: { gt: new Date(Date.now() - 3_600_000) } },
      _sum: { attempts: true },
    });
    if ((tries._sum.attempts ?? 0) >= LOGIN_TRIES_PER_HOUR) throw E.tooMany('errors.auth.loginCodeLimit');
    await this.otp.verify(email, OtpPurpose.LOGIN, dto.code);

    const include = { roles: { include: { role: true } }, shop: true } as const;
    const existing = await this.prisma.user.findUnique({ where: { email }, include });
    let isNew = false;
    let userId: string;
    if (existing) {
      if (existing.status === UserStatus.DELETED) throw E.unauthorized('errors.auth.invalidCredentials');
      this.assertCanSignIn(existing.status, existing.suspendedUntil);
      // Compte créé avec cette adresse mais jamais vérifié : rien ne prouvait que son créateur en était le propriétaire.
      // Le code le prouve maintenant → on retire l'ancien mot de passe, les numéros non vérifiés et les sessions ouvertes.
      const takeover = !existing.emailVerifiedAt;
      if (takeover) await this.tokens.revokeAll(existing.id);
      await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          ...(takeover ? { passwordHash: null, pinHash: null, whatsappNumber: null, ...(existing.phoneVerifiedAt ? {} : { phone: null }) } : {}),
          emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
          status: existing.status === UserStatus.PENDING_VERIFICATION ? UserStatus.ACTIVE : existing.status,
        },
      });
      userId = existing.id;
    } else {
      const country = dto.countryCode ? await this.prisma.country.findUnique({ where: { code: dto.countryCode.toUpperCase() } }) : null;
      if (country && !this.packs.allows(await this.packs.get(country.code), 'residence')) throw E.badRequest('errors.pack.residenceClosed');
      const created = await this.prisma.user.create({
        data: {
          email,
          emailVerifiedAt: new Date(),
          status: UserStatus.ACTIVE,
          displayName: (email.split('@')[0] || 'Membre').slice(0, 40),
          locale: dto.locale ?? (lang as Locale),
          countryCode: country?.code,
          preferredCurrencyCode: country?.currencyCode,
        },
      });
      userId = created.id;
      isNew = true;
      await this.audit.log({ actorId: created.id, action: 'auth.register.email_code', entityType: 'User', entityId: created.id, ip: meta.ip });
    }
    this.access.invalidate(userId);
    return { ...(await this.openSession(userId, meta, null)), isNew };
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
  /** Profil renvoyé à la connexion, avec le pays auquel le compte est limité. */
  private async privateUser(user: Parameters<typeof toPrivateUser>[0]) {
    // seuls les comptes ayant un rôle peuvent être du personnel : inutile de charger (et mettre en cache) les droits des autres
    const state = user.roles?.length ? await this.access.get(user.id) : null;
    return {
      ...toPrivateUser(user),
      lockedCountryCode: await this.packs.lockedCountry(user.countryCode),
      ...(await this.whatsapp.userFlags(Boolean(user.phoneVerifiedAt), Boolean(state && this.access.isStaff(state)))),
    };
  }

  assertCanSignIn(status: UserStatus, suspendedUntil: Date | null): void {
    if (status === UserStatus.BANNED) throw E.forbidden('errors.auth.accountBanned');
    if (status === UserStatus.SUSPENDED && (!suspendedUntil || suspendedUntil > new Date())) {
      throw E.forbidden('errors.auth.accountSuspended');
    }
  }

  /** Vérifie e-mail + mot de passe, avec verrouillage du compte après trop d'échecs. */
  private async checkPassword(rawEmail: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email: normalizeEmail(rawEmail) } });
    if (!user || !user.passwordHash || user.status === UserStatus.DELETED) {
      await argon2.hash(password, ARGON_OPTS); // temps constant : ne révèle pas l'existence du compte
      throw E.unauthorized('errors.auth.invalidCredentials');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw E.forbidden('errors.auth.accountLocked', {
        minutes: Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000),
      });
    }
    const ok = await argon2.verify(user.passwordHash, password);
    if (!ok) {
      await this.recordFailedLogin(user.id, user.failedLoginCount);
      throw E.unauthorized('errors.auth.invalidCredentials');
    }
    this.assertCanSignIn(user.status, user.suspendedUntil);
    return user;
  }

  /** Un échec de mot de passe ou de code secret : on compte, et on verrouille le compte au-delà du seuil réglé. */
  async recordFailedLogin(userId: string, failedBefore: number): Promise<void> {
    const max = await this.settings.number('auth.maxFailedLogins');
    const lockMinutes = await this.settings.number('auth.lockMinutes');
    const failed = failedBefore + 1;
    await this.prisma.user.update({
      where: { id: userId },
      data: failed >= max ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + lockMinutes * 60_000) } : { failedLoginCount: failed },
    });
  }

  async openSession(userId: string, meta: SessionMeta, mfaAt: Date | null) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
      include: { roles: { include: { role: true } }, shop: true },
    });
    await this.audit.log({ actorId: user.id, action: mfaAt ? 'auth.admin.login' : 'auth.login', entityType: 'User', entityId: user.id, ip: meta.ip, userAgent: meta.userAgent });
    return { user: await this.privateUser(user), tokens: await this.tokens.issue(user, meta, undefined, mfaAt) };
  }

  private async sendAdminCode(user: { id: string; email: string; locale: string }, meta: SessionMeta) {
    const sent = await this.prisma.otpCode.count({
      where: { target: user.email, purpose: OtpPurpose.ADMIN_LOGIN, createdAt: { gt: new Date(Date.now() - 3_600_000) } },
    });
    if (sent >= ADMIN_CODES_PER_HOUR) throw E.tooMany('errors.auth.adminCodeLimit');

    const challenge = {
      codeRequired: true as const,
      email: maskEmail(user.email),
      resendSeconds: await this.settings.number('auth.otpResendSeconds'),
      ttlMinutes: await this.settings.number('auth.otpTtlMinutes'),
    };
    let code: string;
    try {
      ({ code } = await this.otp.issue(user.email, OtpPurpose.ADMIN_LOGIN, user.id));
    } catch (e) {
      // un code vient de partir : on passe à la saisie avec le temps d'attente restant
      const err = e as { key?: string; params?: { seconds?: number } };
      if (err.key === 'errors.auth.resendTooSoon') return { ...challenge, resendSeconds: Number(err.params?.seconds ?? challenge.resendSeconds) };
      throw e;
    }
    const result = await this.mail.sendTemplate(user.email, user.locale as Lang, 'adminLogin', {
      code,
      minutes: challenge.ttlMinutes,
      device: deviceLabel(meta.userAgent),
      ip: meta.ip ?? '?',
    });
    if (!result.ok) {
      await this.otp.cancel(user.email, OtpPurpose.ADMIN_LOGIN);
      throw E.unavailable('errors.mail.unavailable');
    }
    await this.audit.log({ actorId: user.id, action: 'auth.admin.code_sent', entityType: 'User', entityId: user.id, ip: meta.ip, userAgent: meta.userAgent });
    return challenge;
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
