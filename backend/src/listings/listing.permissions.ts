import { PERMISSIONS, SYSTEM_ROLES } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';

/** Droit d'agir sur le contenu d'une annonce d'autrui (même règle que PermissionsGuard). */
export function canModerateListings(user: Pick<AuthUser, 'roles' | 'permissions'>): boolean {
  return user.roles.includes(SYSTEM_ROLES.SUPER_ADMIN) || user.permissions.includes(PERMISSIONS.LISTINGS_MODERATE);
}
