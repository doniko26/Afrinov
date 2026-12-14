import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AppRequest, AuthUser, Lang } from '../types';
import { resolveCurrency, resolveLang } from '../utils/request-context';
import type { PermissionKey } from '../constants/permissions';

export const IS_PUBLIC_KEY = 'isPublic';
/** Route accessible aux visiteurs (le token est lu s'il est présent). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const PERMISSIONS_KEY = 'permissions';
/** Exige TOUTES les permissions listées. */
export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const ALLOW_UNVERIFIED_KEY = 'allowUnverified';
/** Autorise un compte dont l'e-mail n'est pas encore vérifié. */
export const AllowUnverified = () => SetMetadata(ALLOW_UNVERIFIED_KEY, true);

/** Reste possible sans numéro vérifié : terminer ce qui est commencé, lire ses notifications… */
export const SKIP_PHONE_CHECK_KEY = 'skipPhoneCheck';
export const SkipPhoneCheck = () => SetMetadata(SKIP_PHONE_CHECK_KEY, true);

/** Utilisateur connecté (ou undefined sur une route publique). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    ctx.switchToHttp().getRequest<AppRequest>().user,
);

export const ReqLang = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Lang => resolveLang(ctx.switchToHttp().getRequest()),
);

export const ReqCurrency = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined =>
    resolveCurrency(ctx.switchToHttp().getRequest()),
);
