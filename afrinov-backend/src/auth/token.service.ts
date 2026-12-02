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

  async issue(user: { id: string; email: string }, meta: SessionMeta, family: string = randomUUID()): Promise<TokenPair> {
    const refreshToken = randomToken(48);
    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken, this.pepper),
        family,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
        expiresAt: new Date(Date.now() + this.refreshDays * 86_400_000),
      },
    });
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, fam: family });
    return { accessToken, refreshToken, expiresIn: this.accessTtl, tokenType: 'Bearer' };
  }

  async rotate(refreshToken: string, meta: SessionMeta): Promise<{ tokens: TokenPair; userId: string }> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(refreshToken, this.pepper) },
      include: { user: { select: { id: true, email: true, status: true } } },
    });
    if (!session) throw E.unauthorized('errors.auth.invalidRefresh');

    if (session.revokedAt || session.replacedAt) {
      // réutilisation d'un ancien jeton : on coupe toute la chaîne
      await this.prisma.session.updateMany({
        where: { family: session.family, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw E.unauthorized('errors.auth.invalidRefresh');
    }
    if (session.expiresAt < new Date()) throw E.unauthorized('errors.auth.invalidRefresh');
    if (session.user.status === 'BANNED' || session.user.status === 'DELETED') throw E.unauthorized('errors.auth.invalidRefresh');
    if (session.user.status === 'SUSPENDED') throw E.forbidden('errors.auth.accountSuspended');

    await this.prisma.session.update({
      where: { id: session.id },
      data: { replacedAt: new Date(), revokedAt: new Date() },
    });
    const tokens = await this.issue(session.user, meta, session.family);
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
