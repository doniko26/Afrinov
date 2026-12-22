import { Injectable } from '@nestjs/common';
import { AccountType, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SYSTEM_ROLES } from '../common/constants/permissions';
import { isPlaceholderEmail } from '../common/utils/pin.util';

export interface AuthState {
  id: string;
  email: string;
  status: UserStatus;
  suspendedUntil: Date | null;
  accountType: AccountType;
  emailVerified: boolean;
  phoneVerified: boolean;
  roles: string[];
  permissions: string[];
}

/**
 * État d'autorisation (statut + rôles + permissions) mis en cache 30 s.
 * Toute suspension / changement de rôle appelle invalidate() : l'effet est immédiat.
 */
@Injectable()
export class AccessControlService {
  private cache = new Map<string, { state: AuthState; at: number }>();
  private readonly ttlMs = 30_000;

  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<AuthState | null> {
    const hit = this.cache.get(userId);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.state;

    let user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!user) return null;

    // fin automatique d'une suspension temporaire
    if (user.status === UserStatus.SUSPENDED && user.suspendedUntil && user.suspendedUntil < new Date()) {
      user = await this.prisma.user.update({
        where: { id: userId },
        data: { status: UserStatus.ACTIVE, suspendedUntil: null, statusReason: null },
        include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
      });
    }

    const roles = user.roles.map((r) => r.role.key);
    const permissions = [...new Set(user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key)))];
    const state: AuthState = {
      id: user.id,
      email: user.email,
      status: user.status,
      suspendedUntil: user.suspendedUntil,
      accountType: user.accountType,
      // compte créé avec le seul numéro : son numéro vérifié par WhatsApp tient lieu d'adresse confirmée
      emailVerified: Boolean(user.emailVerifiedAt) || (isPlaceholderEmail(user.email) && Boolean(user.phoneVerifiedAt)),
      phoneVerified: Boolean(user.phoneVerifiedAt),
      roles,
      permissions,
    };
    this.cache.set(userId, { state, at: Date.now() });
    return state;
  }

  invalidate(userId: string): void {
    this.cache.delete(userId);
  }

  invalidateAll(): void {
    this.cache.clear();
  }

  hasPermissions(state: { roles: string[]; permissions: string[] }, required: string[]): boolean {
    if (state.roles.includes(SYSTEM_ROLES.SUPER_ADMIN)) return true;
    return required.every((p) => state.permissions.includes(p));
  }

  isStaff(state: { roles: string[]; permissions: string[] }): boolean {
    return state.roles.length > 0 && state.permissions.length > 0;
  }
}
