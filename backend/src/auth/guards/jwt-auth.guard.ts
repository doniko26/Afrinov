import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserStatus } from '@prisma/client';
import { ALLOW_UNVERIFIED_KEY, IS_PUBLIC_KEY } from '../../common/decorators';
import { E } from '../../common/errors';
import type { AppRequest } from '../../common/types';
import { SettingsService } from '../../settings/settings.service';
import { AccessControlService } from '../access-control.service';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  fam?: string;
}

/**
 * Garde globale :
 *  - routes @Public() : accessibles aux visiteurs, l'utilisateur est attaché si un token valide est fourni
 *  - autres routes : token obligatoire, compte actif, e-mail confirmé (sauf @AllowUnverified())
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly access: AccessControlService,
    private readonly settings: SettingsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const targets = [ctx.getHandler(), ctx.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) ?? false;
    const allowUnverified = this.reflector.getAllAndOverride<boolean>(ALLOW_UNVERIFIED_KEY, targets) ?? false;
    const req = ctx.switchToHttp().getRequest<AppRequest>();

    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      if (isPublic) return true;
      throw E.unauthorized();
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      if (isPublic) return true;
      throw E.unauthorized();
    }

    const state = await this.access.get(payload.sub);
    const blocked =
      !state ||
      state.status === UserStatus.DELETED ||
      state.status === UserStatus.BANNED ||
      state.status === UserStatus.SUSPENDED;
    if (blocked) {
      if (isPublic) return true;
      if (!state || state.status === UserStatus.DELETED) throw E.unauthorized();
      throw E.forbidden(state.status === UserStatus.BANNED ? 'errors.auth.accountBanned' : 'errors.auth.accountSuspended');
    }

    req.user = {
      id: state.id,
      email: state.email,
      sessionFamily: payload.fam,
      accountType: state.accountType,
      status: state.status,
      emailVerified: state.emailVerified,
      roles: state.roles,
      permissions: state.permissions,
    };

    if (!isPublic && !allowUnverified && !state.emailVerified && !this.access.isStaff(state)) {
      const required = await this.settings.bool('auth.requireVerifiedEmail');
      if (required) throw E.forbidden('errors.auth.emailNotVerified');
    }
    return true;
  }
}
