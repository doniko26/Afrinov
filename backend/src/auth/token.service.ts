import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { E } from '../common/errors';
import { hashToken, randomToken } from '../common/utils/crypto.util';

export interface SessionMeta {
  ip?: string;
  userAgent?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  tokenType: 'Bearer';
}

/**
 * Marge après une rotation : si la réponse de /auth/refresh se perd (réseau 3G instable), le client réessaie avec l'ancien jeton. Pendant
 * cette marge, ce n'est PAS un vol : on délivre un nouveau jeton au lieu de déconnecter toute la famille. Au-delà, c'est une réutilisation.
 */
export const REFRESH_REUSE_GRACE_SECONDS = 60;

/** Au-delà, un administrateur doit ressaisir un code reçu par e-mail. */
export const ADMIN_MFA_MAX_DAYS = 30;

/**
 * Jetons :
 *  - access token JWT court (15 min par défaut)
 *  - refresh token opaque, stocké haché, ROTATION à chaque usage.
 *    Si un refresh token déjà utilisé est présenté → vol présumé → toute la famille est révoquée.
 */
@Injectable()
export class TokenService {
  private readonly pepper: string;
  private readonly refreshDays: number;
  private readonly accessTtl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.pepper = config.get<string>('tokenPepper') ?? '';
    this.refreshDays = config.get<number>('jwt.refreshTtlDays') ?? 30;
    this.accessTtl = config.get<string>('jwt.accessTtl') ?? '15m';
  }

  /** `mfaAt` : date du code e-mail validé (administrateurs), conservée à chaque rotation. */
  async issue(user: { id: string; email: string }, meta: SessionMeta, family: string = randomUUID(), mfaAt: Date | null = null): Promise<TokenPair> {
    const refreshToken = randomToken(48);
    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken, this.pepper),
        family,
        mfaAt,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
        expiresAt: new Date(Date.now() + this.refreshDays * 86_400_000),
      },
    });
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, fam: family, ...(mfaAt ? { mfa: true } : {}) });
    return { accessToken, refreshToken, expiresIn: this.accessTtl, tokenType: 'Bearer' };
  }

  async rotate(refreshToken: string, meta: SessionMeta): Promise<{ tokens: TokenPair; userId: string }> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(refreshToken, this.pepper) },
      include: { user: { select: { id: true, email: true, status: true } } },
    });
    if (!session) throw E.unauthorized('errors.auth.invalidRefresh');

    // Jeton déjà remplacé il y a quelques secondes (réponse perdue) et chaîne toujours vivante : on rejoue la rotation sans punir.
    const withinGrace =
      Boolean(session.replacedAt) &&
      Date.now() - session.replacedAt!.getTime() < REFRESH_REUSE_GRACE_SECONDS * 1000 &&
      (await this.prisma.session.count({ where: { family: session.family, revokedAt: null } })) > 0;
    if ((session.revokedAt || session.replacedAt) && !withinGrace) {
      // réutilisation d'un ancien jeton : on coupe toute la chaîne
      await this.prisma.session.updateMany({
        where: { family: session.family, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw E.unauthorized('errors.auth.invalidRefresh');
    }
    if (session.expiresAt < new Date()) throw E.unauthorized('errors.auth.invalidRefresh');
    if (session.mfaAt && Date.now() - session.mfaAt.getTime() > ADMIN_MFA_MAX_DAYS * 86_400_000) {
      await this.revokeFamily(session.userId, session.family);
      throw E.unauthorized('errors.auth.invalidRefresh');
    }
    if (session.user.status === 'BANNED' || session.user.status === 'DELETED') throw E.unauthorized('errors.auth.invalidRefresh');
    if (session.user.status === 'SUSPENDED') throw E.forbidden('errors.auth.accountSuspended');

    if (!withinGrace) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { replacedAt: new Date(), revokedAt: new Date() },
      });
    }
    const tokens = await this.issue(session.user, meta, session.family, session.mfaAt);
    return { tokens, userId: session.user.id };
  }

  async revoke(refreshToken: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash: hashToken(refreshToken, this.pepper), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeFamily(userId: string, family: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { userId, family, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAll(userId: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  /** Appareils connectés (une ligne par famille active). */
  async activeSessions(userId: string, currentFamily?: string) {
    const rows = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, family: true, ip: true, userAgent: true, createdAt: true, expiresAt: true },
    });
    return rows.map((r) => ({ ...r, current: r.family === currentFamily }));
  }
}
