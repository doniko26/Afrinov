import { Injectable } from '@nestjs/common';
import { ListingStatus, NotificationType, Prisma, UserStatus, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AccessControlService } from '../auth/access-control.service';
import { TokenService } from '../auth/token.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import { UsersService } from '../users/users.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { VerificationService } from '../verification/verification.service';
import { E } from '../common/errors';
import { SYSTEM_ROLES } from '../common/constants/permissions';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser } from '../common/types';
import { AdminUpdateUserDto, AdminUsersDto } from './dto/admin.dto';
import { cancelPendingOf } from '../orders/pending-orders';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessControlService,
    private readonly tokens: TokenService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly users: UsersService,
    private readonly verification: VerificationService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(q: AdminUsersDto) {
    const and: Prisma.UserWhereInput[] = [];
    if (q.q) {
      const t = q.q.trim();
      and.push({
        OR: [
          { email: { contains: t, mode: 'insensitive' } },
          { displayName: { contains: t, mode: 'insensitive' } },
          { phone: { contains: t } },
          { id: t },
        ],
      });
    }
    if (q.status) and.push({ status: q.status });
    if (q.accountType) and.push({ accountType: q.accountType });
    if (q.countryCode) and.push({ countryCode: q.countryCode.toUpperCase() });
    if (q.identityStatus) and.push({ identityStatus: q.identityStatus });
    if (q.role) and.push({ roles: { some: { role: { key: q.role } } } });
    const where: Prisma.UserWhereInput = and.length ? { AND: and } : {};
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true, email: true, phone: true, displayName: true, avatarUrl: true, accountType: true, status: true,
          statusReason: true, suspendedUntil: true, countryCode: true, ratingAvg: true, ratingCount: true,
          identityStatus: true, emailVerifiedAt: true, phoneVerifiedAt: true, lastLoginAt: true, createdAt: true,
          roles: { select: { role: { select: { key: true } } } },
          _count: { select: { listings: true, reportsAgainst: true, buyerOrders: true, sellerOrders: true } },
        },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(rows.map((r) => ({ ...r, roles: r.roles.map((x) => x.role.key) })), total, q.page, q.limit);
  }

  async detail(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        roles: { include: { role: true } },
        shop: true,
        city: { select: { id: true, name: true } },
        courierProfile: true,
        identityDocuments: { orderBy: { createdAt: 'desc' }, take: 5 },
        _count: { select: { listings: true, reportsAgainst: true, reportsMade: true, buyerOrders: true, sellerOrders: true, reviewsReceived: true } },
      },
    });
    if (!user) throw E.notFound('errors.user.notFound');
    const [listingsByStatus, recentAudit, sessions] = await Promise.all([
      this.prisma.listing.groupBy({ by: ['status'], where: { sellerId: id }, _count: { _all: true } }),
      this.prisma.auditLog.findMany({ where: { OR: [{ entityId: id }, { actorId: id }] }, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.prisma.session.count({ where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } } }),
    ]);
    const { passwordHash, pinHash, ...safe } = user;
    return {
      ...safe,
      hasPassword: Boolean(passwordHash),
      roles: user.roles.map((r) => r.role.key),
      listingsByStatus: Object.fromEntries(listingsByStatus.map((l) => [l.status, l._count._all])),
      activeSessions: sessions,
      recentAudit,
    };
  }

  async suspend(actor: AuthUser, id: string, reason: string, until?: string) {
    await this.assertTargetable(actor, id);
    const suspendedUntil = until ? new Date(until) : null;
    await this.prisma.user.update({ where: { id }, data: { status: UserStatus.SUSPENDED, statusReason: reason, suspendedUntil } });
    await this.tokens.revokeAll(id);
    this.access.invalidate(id);
    this.realtime.disconnectUser(id);
    await this.audit.log({ actorId: actor.id, action: 'user.suspend', entityType: 'User', entityId: id, metadata: { reason, until } });
    await this.notifications.notify({ userId: id, type: NotificationType.ACCOUNT, key: 'account.suspended', params: { reason } });
    return { status: UserStatus.SUSPENDED, suspendedUntil };
  }

  async reactivate(actor: AuthUser, id: string) {
    await this.assertTargetable(actor, id);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id } });
    if (user.status === UserStatus.DELETED) throw E.badRequest('errors.common.forbidden');
    await this.prisma.user.update({
      where: { id },
      data: { status: user.emailVerifiedAt ? UserStatus.ACTIVE : UserStatus.PENDING_VERIFICATION, statusReason: null, suspendedUntil: null, lockedUntil: null, failedLoginCount: 0 },
    });
    this.access.invalidate(id);
    await this.audit.log({ actorId: actor.id, action: 'user.reactivate', entityType: 'User', entityId: id });
    await this.notifications.notify({ userId: id, type: NotificationType.ACCOUNT, key: 'account.reactivated' });
    return { status: UserStatus.ACTIVE };
  }

  async ban(actor: AuthUser, id: string, reason: string) {
    await this.assertTargetable(actor, id);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { status: UserStatus.BANNED, statusReason: reason } }),
      this.prisma.listing.updateMany({
        where: { sellerId: id, status: { in: [ListingStatus.ACTIVE, ListingStatus.PENDING_REVIEW] } },
        data: { status: ListingStatus.SUSPENDED, rejectionReason: reason },
      }),
      this.prisma.courierProfile.updateMany({ where: { userId: id }, data: { status: 'SUSPENDED', isAvailable: false } }),
    ]);
    await this.tokens.revokeAll(id);
    this.access.invalidate(id);
    this.realtime.disconnectUser(id);
    await this.audit.log({ actorId: actor.id, action: 'user.ban', entityType: 'User', entityId: id, metadata: { reason } });
    await cancelPendingOf({ prisma: this.prisma, notifications: this.notifications, realtime: this.realtime }, id);
    return { status: UserStatus.BANNED };
  }

  async update(actor: AuthUser, id: string, dto: AdminUpdateUserDto) {
    await this.assertTargetable(actor, id, true);
    const data: Prisma.UserUpdateInput = {};
    if (dto.displayName) data.displayName = dto.displayName;
    if (dto.accountType) data.accountType = dto.accountType;
    if (dto.emailVerified !== undefined) data.emailVerifiedAt = dto.emailVerified ? new Date() : null;
    // le badge public « Numéro vérifié » n'a de sens que s'il y a un numéro
    if (dto.phoneVerified && !(await this.prisma.user.findUnique({ where: { id }, select: { phone: true } }))?.phone) throw E.badRequest('errors.auth.phoneRequired');
    if (dto.phoneVerified !== undefined) data.phoneVerifiedAt = dto.phoneVerified ? new Date() : null;
    const user = await this.prisma.user.update({ where: { id }, data });
    if (dto.emailVerified && user.status === UserStatus.PENDING_VERIFICATION) {
      await this.prisma.user.update({ where: { id }, data: { status: UserStatus.ACTIVE } });
    }
    if (dto.shopVerified !== undefined) await this.prisma.shop.updateMany({ where: { ownerId: id }, data: { isVerified: dto.shopVerified } });
    this.access.invalidate(id);
    await this.audit.log({ actorId: actor.id, action: 'user.update', entityType: 'User', entityId: id, metadata: { ...dto } });
    return this.detail(id);
  }

  async setRoles(actor: AuthUser, id: string, roleKeys: string[]) {
    if (actor.id === id) throw E.badRequest('errors.user.cannotTargetSelf');
    const isSuper = actor.roles.includes(SYSTEM_ROLES.SUPER_ADMIN);
    if (roleKeys.includes(SYSTEM_ROLES.SUPER_ADMIN) && !isSuper) throw E.forbidden();
    const target = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } });
    if (!target) throw E.notFound('errors.user.notFound');
    if (target.roles.some((r) => r.role.key === SYSTEM_ROLES.SUPER_ADMIN) && !isSuper) throw E.forbidden('errors.user.protected');
    const roles = await this.prisma.role.findMany({ where: { key: { in: roleKeys } }, include: { permissions: { include: { permission: true } } } });
    if (roles.length !== new Set(roleKeys).size) throw E.notFound('errors.role.notFound');
    // on ne peut pas donner (ni s'approprier par un complice) plus de droits qu'on n'en a soi-même
    if (!isSuper && roles.some((r) => r.permissions.some((p) => !actor.permissions.includes(p.permission.key)))) throw E.forbidden('errors.user.protected');
    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: id } }),
      this.prisma.userRole.createMany({ data: roles.map((r) => ({ userId: id, roleId: r.id, grantedBy: actor.id })) }),
    ]);
    this.access.invalidate(id);
    await this.audit.log({ actorId: actor.id, action: 'user.roles', entityType: 'User', entityId: id, metadata: { roles: roleKeys } });
    return { roles: roleKeys };
  }

  async remove(actor: AuthUser, id: string) {
    await this.assertTargetable(actor, id);
    await this.users.deleteMe(id);
    await this.audit.log({ actorId: actor.id, action: 'user.delete', entityType: 'User', entityId: id });
    return { success: true };
  }

  async revokeSessions(actor: AuthUser, id: string) {
    await this.assertTargetable(actor, id);
    await this.tokens.revokeAll(id);
    this.realtime.disconnectUser(id);
    await this.audit.log({ actorId: actor.id, action: 'user.sessions.revoke', entityType: 'User', entityId: id });
    return { success: true };
  }

  // ---------------------------------------------------------------- identité
  async identityQueue(page: number, limit: number, status: VerificationStatus = VerificationStatus.PENDING) {
    const where = { status };
    const [rows, total] = await Promise.all([
      this.prisma.identityDocument.findMany({
        where,
        include: { user: { select: { id: true, displayName: true, email: true, firstName: true, lastName: true, countryCode: true } } },
        // en attente : la plus ancienne d'abord ; historique : la dernière traitée d'abord
        orderBy: status === VerificationStatus.PENDING ? { createdAt: 'asc' } : { reviewedAt: 'desc' },
        ...skipTake({ page, limit }),
      }),
      this.prisma.identityDocument.count({ where }),
    ]);
    return paginate(await this.verification.withReviewers(rows), total, page, limit);
  }

  async identityFile(docId: string, side: 'front' | 'back' | 'selfie') {
    const doc = await this.prisma.identityDocument.findUnique({ where: { id: docId } });
    if (!doc) throw E.notFound();
    const key = side === 'front' ? doc.frontKey : side === 'back' ? doc.backKey : doc.selfieKey;
    if (!key) throw E.notFound();
    return this.storage.readPrivate(key);
  }

  async identityDecision(actor: AuthUser, docId: string, status: 'VERIFIED' | 'REJECTED', reason?: string, checklist?: Record<string, boolean>) {
    const doc = await this.prisma.identityDocument.findUnique({ where: { id: docId } });
    if (!doc) throw E.notFound();
    if (status === 'VERIFIED') this.verification.assertChecklist(checklist, Boolean(doc.challengeCode));
    if (status === 'REJECTED' && !reason?.trim()) throw E.badRequest('errors.identity.reasonRequired');
    await this.prisma.$transaction([
      this.prisma.identityDocument.update({
        where: { id: docId },
        data: { status, rejectionReason: reason, checklist: (checklist ?? undefined) as Prisma.InputJsonValue | undefined, reviewedById: actor.id, reviewedAt: new Date() },
      }),
      this.prisma.user.update({ where: { id: doc.userId }, data: { identityStatus: status } }),
    ]);
    await this.verification.onIdentityDecision(doc.userId, status);
    await this.audit.log({ actorId: actor.id, action: `identity.${status.toLowerCase()}`, entityType: 'IdentityDocument', entityId: docId, metadata: { reason } });
    await this.notifications.notify({
      userId: doc.userId,
      type: NotificationType.ACCOUNT,
      key: status === 'VERIFIED' ? 'account.identityVerified' : 'account.identityRejected',
      params: { reason: reason ?? '' },
    });
    return { status };
  }

  /** Règles de protection : pas sur soi-même, pas sur un super-admin (sauf par un super-admin). */
  private async assertTargetable(actor: AuthUser, id: string, allowSelf = false): Promise<void> {
    if (!allowSelf && actor.id === id) throw E.badRequest('errors.user.cannotTargetSelf');
    const target = await this.prisma.user.findUnique({ where: { id }, include: { roles: { include: { role: true } } } });
    if (!target) throw E.notFound('errors.user.notFound');
    const targetIsSuper = target.roles.some((r) => r.role.key === SYSTEM_ROLES.SUPER_ADMIN);
    if (targetIsSuper && !actor.roles.includes(SYSTEM_ROLES.SUPER_ADMIN)) throw E.forbidden('errors.user.protected');
  }
}
